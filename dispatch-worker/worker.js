/**
 * 昕悅／創峰 派車 Worker（Cloudflare Workers）v3
 *
 * 設計原則：能預設的都預設好，你只要登入 Cloudflare 按部署、把金鑰貼進來就能用。
 *          沒有金鑰時不會壞，會回傳明確的「還缺什麼」。
 *
 * 支援
 *   Lalamove   詢價 → 派車 → 查貨態
 *   Uber Direct 詢價 → 派車 → 查貨態
 *   地址定位    有 GOOGLE_MAPS_KEY 用 Google，沒有自動用免費 Nominatim
 *   貨態回寫    平台推播 → 更新 Firestore 訂單的 courierStatus
 *
 * 端點
 *   GET  /health                     健康檢查＋金鑰狀態
 *   POST /quote                      只詢價（不派車）
 *   POST /dispatch                   派車（lalamove / uberdirect）
 *   GET  /track?provider=&ref=       查貨態
 *   POST /webhook/lalamove           貨態推播（驗簽後回寫訂單）
 *   POST /admin/keys                 設定某店專屬金鑰（需 x-admin-token）
 *   GET  /admin/keys?storeId=        查詢某店金鑰狀態（需 x-admin-token）
 */

const LALA_BASE = 'https://rest.lalamove.com';
const UBER_AUTH = 'https://auth.uber.com/oauth/v2/token';
const UBER_API = 'https://api.uber.com/v1';
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const UA = 'XinYue-Dispatch/3.0 (brunch ordering system)';

const CORS = (env) => ({
  'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,x-admin-token',
  'Access-Control-Max-Age': '86400'
});

const json = (obj, status = 200, env) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS(env || {}) }
  });

const text = (s, status = 200, env) =>
  new Response(s, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...CORS(env || {}) } });

/* ---------------- 小工具 ---------------- */

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a, b) {
  const x = String(a || ''), y = String(b || '');
  if (x.length !== y.length) return false;
  let out = 0;
  for (let i = 0; i < x.length; i++) out |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return out === 0;
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/* ---------------- Firestore 回寫（匿名登入，不需 service account） ---------------- */

let tokenCache = { token: '', exp: 0 };

async function getIdToken(env) {
  const now = Date.now();
  if (tokenCache.token && tokenCache.exp > now + 60_000) return tokenCache.token;
  if (!env.FIREBASE_API_KEY) throw new Error('FIREBASE_API_KEY 未設定');
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${env.FIREBASE_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true })
  });
  const data = await res.json();
  if (!res.ok || !data.idToken) throw new Error(`匿名登入失敗：${data.error?.message || res.status}`);
  tokenCache = { token: data.idToken, exp: now + Number(data.expiresIn || 3600) * 1000 };
  return tokenCache.token;
}

function fsValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fsValue) } };
  if (typeof v === 'object') {
    const fields = {};
    Object.keys(v).forEach(k => { fields[k] = fsValue(v[k]); });
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

async function fsPatchOrder(env, orderId, fields) {
  const token = await getIdToken(env);
  const project = env.PROJECT_ID || 'xinyue-brunch';
  const appId = env.APP_ID || 'xinyue-brunch-prod';
  const mask = Object.keys(fields).map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
  const body = { fields: {} };
  Object.keys(fields).forEach(k => { body.fields[k] = fsValue(fields[k]); });
  const url = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/artifacts/${appId}/public/data/orders/${orderId}?${mask}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`Firestore 回寫失敗：${res.status}`);
  return true;
}

/* ---------------- 取金鑰 ---------------- */

async function getStoreCreds(env, storeId) {
  if (env.STORE_KEYS && storeId) {
    const raw = await env.STORE_KEYS.get(`key:${storeId}`).catch(() => null);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        return {
          lalamove: parsed.lalamove || (parsed.apiKey ? { apiKey: parsed.apiKey, apiSecret: parsed.apiSecret, market: parsed.market || 'TW' } : null),
          uberDirect: parsed.uberDirect || null,
          source: 'store'
        };
      } catch (e) {}
    }
  }
  const out = { lalamove: null, uberDirect: null, source: 'global' };
  if (env.LALAMOVE_KEY && env.LALAMOVE_SECRET) {
    out.lalamove = { apiKey: env.LALAMOVE_KEY, apiSecret: env.LALAMOVE_SECRET, market: env.LALAMOVE_MARKET || 'TW' };
  }
  if (env.UBER_CUSTOMER_ID && env.UBER_CLIENT_ID && env.UBER_CLIENT_SECRET) {
    out.uberDirect = { customerId: env.UBER_CUSTOMER_ID, clientId: env.UBER_CLIENT_ID, clientSecret: env.UBER_CLIENT_SECRET };
  }
  return (out.lalamove || out.uberDirect) ? out : null;
}

/* ---------------- 地址 → 座標 ---------------- */

async function geocodeGoogle(address, key) {
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&language=zh-TW&region=TW&key=${key}`;
  const data = await (await fetch(url)).json();
  if (data.status !== 'OK' || !data.results?.length) return null;
  const loc = data.results[0].geometry.location;
  return { lat: loc.lat, lng: loc.lng, formatted: data.results[0].formatted_address, provider: 'google' };
}

async function geocodeNominatim(address) {
  const url = `${NOMINATIM}?q=${encodeURIComponent(address)}&format=json&limit=1&countrycodes=tw&accept-language=zh-TW`;
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) return null;
  const arr = await res.json();
  if (!Array.isArray(arr) || !arr.length) return null;
  return { lat: parseFloat(arr[0].lat), lng: parseFloat(arr[0].lon), formatted: arr[0].display_name, provider: 'nominatim' };
}

async function geocode(address, googleKey) {
  if (!address) throw new Error('缺少地址');
  if (googleKey) {
    const g = await geocodeGoogle(address, googleKey).catch(() => null);
    if (g) return g;
  }
  const n = await geocodeNominatim(address).catch(() => null);
  if (n) return n;
  throw new Error(`地址定位失敗：${address}（可填更完整地址，或設定 GOOGLE_MAPS_KEY）`);
}

/* ---------------- Lalamove ---------------- */

async function lalamoveFetch(creds, method, path, bodyObj) {
  const timestamp = Date.now().toString();
  const body = bodyObj ? JSON.stringify(bodyObj) : '';
  const signature = await hmacHex(creds.apiSecret, `${timestamp}\r\n${method}\r\n${path}\r\n\r\n${body}`);
  const res = await fetch(`${LALA_BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `hmac ${creds.apiKey}:${timestamp}:${signature}`,
      Market: creds.market || 'TW',
      'Request-ID': crypto.randomUUID()
    },
    body: bodyObj ? body : undefined
  });
  const raw = await res.text();
  let data;
  try { data = JSON.parse(raw); } catch (e) { data = { raw }; }
  if (!res.ok) {
    const msg = (data && (data.message || data.error || data.raw)) || `HTTP ${res.status}`;
    throw new Error(`Lalamove ${res.status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
  }
  return data;
}

async function lalamoveQuote(env, creds, body) {
  const pickup = body.pickup || {};
  const dropoff = body.dropoff || {};
  if (!pickup.address || !dropoff.address) throw new Error('缺少取件或送件地址');

  const [p, d] = await Promise.all([
    geocode(pickup.address, env.GOOGLE_MAPS_KEY),
    geocode(dropoff.address, env.GOOGLE_MAPS_KEY)
  ]);

  const quote = await lalamoveFetch(creds, 'POST', '/v3/quotations', {
    data: {
      serviceType: body.serviceType || env.SERVICE_TYPE || 'MOTORCYCLE',
      specialRequests: [],
      language: 'zh_TW',
      stops: [
        { coordinates: { lat: String(p.lat), lng: String(p.lng) }, address: p.formatted || pickup.address },
        { coordinates: { lat: String(d.lat), lng: String(d.lng) }, address: d.formatted || dropoff.address }
      ],
      deliveries: [{
        toStop: 1,
        toContact: { name: dropoff.name || '顧客', phone: dropoff.phone || '' },
        remarks: body.note || '餐點請小心運送，謝謝'
      }]
    }
  });
  const q = (quote.data && quote.data[0]) || null;
  if (!q) throw new Error('Lalamove 沒有回傳報價');
  return { quote: q, pickupGeo: p, dropoffGeo: d };
}

async function handleLalamove(env, action, body, creds) {
  if (action === 'quote') {
    const { quote: q, pickupGeo, dropoffGeo } = await lalamoveQuote(env, creds, body);
    return {
      ok: true, provider: 'lalamove', action: 'quote',
      quotationId: q.id,
      price: q.priceBreakdown ? q.priceBreakdown.total : null,
      currency: (q.priceBreakdown && q.priceBreakdown.currency) || 'TWD',
      distance: q.distance ? q.distance.value : null,
      geocoder: pickupGeo.provider,
      dropoffGeo: dropoffGeo
    };
  }

  const { quote: q, pickupGeo } = await lalamoveQuote(env, creds, body);
  const order = await lalamoveFetch(creds, 'POST', '/v3/orders', {
    data: {
      quotationId: q.id,
      senderStopId: q.stops[0].stopId,
      recipientStopId: q.stops[1].stopId,
      remarks: body.note || ''
    }
  });
  return {
    ok: true, provider: 'lalamove', action: 'dispatch',
    orderRef: (order.data && (order.data.orderId || order.data.id)) || '',
    quotationId: q.id,
    price: q.priceBreakdown ? q.priceBreakdown.total : null,
    currency: (q.priceBreakdown && q.priceBreakdown.currency) || 'TWD',
    geocoder: pickupGeo.provider
  };
}

/* ---------------- Uber Direct ---------------- */

async function uberToken(env, creds) {
  const params = new URLSearchParams({
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    grant_type: 'client_credentials',
    scope: 'eats.deliveries'
  });
  const res = await fetch(UBER_AUTH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString()
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`Uber Direct 授權失敗：${data.error_description || data.error || res.status}`);
  return data.access_token;
}

async function uberFetch(env, creds, method, path, bodyObj, token) {
  const tk = token || await uberToken(env, creds);
  const res = await fetch(`${UBER_API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tk}`,
      'X-Uber-Client-Id': creds.customerId || creds.clientId
    },
    body: bodyObj ? JSON.stringify(bodyObj) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.message || data.error || `HTTP ${res.status}`;
    throw new Error(`Uber Direct ${res.status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
  }
  return data;
}

async function handleUberDirect(env, action, body, creds) {
  const pickup = body.pickup || {};
  const dropoff = body.dropoff || {};
  if (!pickup.address || !dropoff.address) throw new Error('缺少取件或送件地址');
  const token = await uberToken(env, creds);

  if (action === 'quote') {
    const q = await uberFetch(env, creds, 'POST', '/eats/delivery_quotes', {
      pickup_address: pickup.address,
      dropoff_address: dropoff.address
    }, token);
    return {
      ok: true, provider: 'uberdirect', action: 'quote',
      quotationId: q.id,
      price: q.fee != null ? q.fee / 100 : null,
      currency: q.currency || 'TWD',
      duration: q.duration || null,
      dropoffEta: q.dropoff_eta || null
    };
  }

  const q = await uberFetch(env, creds, 'POST', '/eats/delivery_quotes', {
    pickup_address: pickup.address,
    dropoff_address: dropoff.address
  }, token);

  const delivery = await uberFetch(env, creds, 'POST', '/eats/deliveries', {
    quote_id: q.id,
    pickup_name: pickup.name || '店家',
    pickup_address: pickup.address,
    pickup_phone_number: pickup.phone || '',
    dropoff_name: dropoff.name || '顧客',
    dropoff_address: dropoff.address,
    dropoff_phone_number: dropoff.phone || '',
    manifest: {
      reference: body.orderId || '',
      description: body.note || '餐點',
      total_value: Math.round(Number(body.total || 0) * 100)
    }
  }, token);

  return {
    ok: true, provider: 'uberdirect', action: 'dispatch',
    orderRef: delivery.id || '',
    price: q.fee != null ? q.fee / 100 : null,
    currency: q.currency || 'TWD',
    status: delivery.status || '',
    trackingUrl: delivery.tracking_url || ''
  };
}

/* ---------------- 貨態查詢 ---------------- */

async function handleTrack(env, provider, ref, storeId) {
  const credsAll = await getStoreCreds(env, storeId);
  if (!credsAll) return json({ ok: false, code: 'NO_KEY', error: '尚未設定派車金鑰' }, 400, env);

  if (provider === 'lalamove') {
    if (!credsAll.lalamove) return json({ ok: false, code: 'NO_KEY', error: '缺少 Lalamove 金鑰' }, 400, env);
    const data = await lalamoveFetch(credsAll.lalamove, 'GET', `/v3/orders/${encodeURIComponent(ref)}`);
    const d = data.data || {};
    return json({
      ok: true, provider, ref,
      status: d.status || '',
      driver: d.driver ? { name: d.driver.name, phone: d.driver.phone } : null,
      shareLink: d.shareLink || '',
      raw: undefined
    }, 200, env);
  }

  if (provider === 'uberdirect') {
    if (!credsAll.uberDirect) return json({ ok: false, code: 'NO_KEY', error: '缺少 Uber Direct 金鑰' }, 400, env);
    const d = await uberFetch(env, credsAll.uberDirect, 'GET', `/eats/deliveries/${encodeURIComponent(ref)}`);
    return json({
      ok: true, provider, ref,
      status: d.status || '',
      courier: d.courier || null,
      trackingUrl: d.tracking_url || ''
    }, 200, env);
  }

  return json({ ok: false, error: 'provider 只支援 lalamove / uberdirect' }, 400, env);
}

/* ---------------- 路由 ---------------- */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS(env) });

    try {
      if (path === '/' || path === '/health') {
        const lalaGlobal = !!(env.LALAMOVE_KEY && env.LALAMOVE_SECRET);
        const uberGlobal = !!(env.UBER_CUSTOMER_ID && env.UBER_CLIENT_ID && env.UBER_CLIENT_SECRET);
        return json({
          ok: true,
          service: 'xinyue-dispatch-worker',
          version: 3,
          time: new Date().toISOString(),
          providers: { lalamove: lalaGlobal, uberDirect: uberGlobal },
          geocoder: env.GOOGLE_MAPS_KEY ? 'google' : 'nominatim（免費備援）',
          kvBound: !!env.STORE_KEYS,
          adminTokenSet: !!env.ADMIN_TOKEN,
          firestoreBridge: !!env.FIREBASE_API_KEY,
          hint: (lalaGlobal || uberGlobal)
            ? '已設定派車金鑰，可直接派車'
            : '尚未設定派車金鑰：請貼上 LALAMOVE_KEY / LALAMOVE_SECRET，或 Uber Direct 三項'
        }, 200, env);
      }

      if (path === '/admin/keys' && request.method === 'POST') {
        if (!env.ADMIN_TOKEN || request.headers.get('x-admin-token') !== env.ADMIN_TOKEN) {
          return json({ ok: false, error: '管理密鑰錯誤' }, 401, env);
        }
        const body = await request.json().catch(() => ({}));
        const storeId = (body.storeId || '').trim();
        if (!storeId) return json({ ok: false, error: 'storeId 必填' }, 400, env);
        if (!env.STORE_KEYS) return json({ ok: false, error: '未綁定 KV（STORE_KEYS）' }, 500, env);

        const payload = { updatedAt: Date.now() };
        if (body.apiKey && body.apiSecret) {
          payload.lalamove = {
            apiKey: String(body.apiKey).trim(),
            apiSecret: String(body.apiSecret).trim(),
            market: (body.market || 'TW').trim().toUpperCase()
          };
        }
        if (body.uberCustomerId && body.uberClientId && body.uberClientSecret) {
          payload.uberDirect = {
            customerId: String(body.uberCustomerId).trim(),
            clientId: String(body.uberClientId).trim(),
            clientSecret: String(body.uberClientSecret).trim()
          };
        }
        if (!payload.lalamove && !payload.uberDirect) {
          return json({ ok: false, error: '請至少提供 Lalamove（apiKey/apiSecret）或 Uber Direct 三項' }, 400, env);
        }
        await env.STORE_KEYS.put(`key:${storeId}`, JSON.stringify(payload));
        return json({
          ok: true, storeId,
          lalamove: payload.lalamove ? payload.lalamove.apiKey.slice(0, 4) + '****' : null,
          uberDirect: payload.uberDirect ? payload.uberDirect.customerId.slice(0, 4) + '****' : null
        }, 200, env);
      }

      if (path === '/admin/keys' && request.method === 'GET') {
        if (!env.ADMIN_TOKEN || request.headers.get('x-admin-token') !== env.ADMIN_TOKEN) {
          return json({ ok: false, error: '管理密鑰錯誤' }, 401, env);
        }
        const storeId = (url.searchParams.get('storeId') || '').trim();
        const raw = (env.STORE_KEYS && storeId) ? await env.STORE_KEYS.get(`key:${storeId}`).catch(() => null) : null;
        let creds = null;
        try { creds = raw ? JSON.parse(raw) : null; } catch (e) {}
        const lala = creds?.lalamove || (creds?.apiKey ? { apiKey: creds.apiKey, market: creds.market || 'TW' } : null);
        const uber = creds?.uberDirect || null;
        return json({
          ok: true, storeId,
          configured: !!(lala || uber),
          lalamove: {
            configured: !!lala,
            masked: lala ? String(lala.apiKey).slice(0, 4) + '****' : '',
            market: lala ? (lala.market || 'TW') : ''
          },
          uberDirect: { configured: !!uber, masked: uber ? String(uber.customerId).slice(0, 4) + '****' : '' },
          global: {
            lalamove: !!(env.LALAMOVE_KEY && env.LALAMOVE_SECRET),
            uberDirect: !!(env.UBER_CUSTOMER_ID && env.UBER_CLIENT_ID && env.UBER_CLIENT_SECRET)
          }
        }, 200, env);
      }

      if ((path === '/dispatch' || path === '/quote') && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const storeId = (body.storeId || env.STORE_ID || 'xinyue-brunch').trim();
        const action = path === '/quote' ? 'quote' : 'dispatch';
        const provider = String(body.provider || 'lalamove').toLowerCase();

        const credsAll = await getStoreCreds(env, storeId);
        if (!credsAll) {
          return json({
            ok: false, code: 'NO_KEY',
            error: '尚未設定派車金鑰：總部後台填入，或設定環境變數 LALAMOVE_KEY / LALAMOVE_SECRET'
          }, 400, env);
        }

        let result;
        if (provider === 'uberdirect' || provider === 'uber_direct' || provider === 'uber') {
          if (!credsAll.uberDirect) {
            return json({ ok: false, code: 'NO_KEY', error: '缺少 Uber Direct 金鑰（UBER_CUSTOMER_ID / UBER_CLIENT_ID / UBER_CLIENT_SECRET）' }, 400, env);
          }
          result = await handleUberDirect(env, action, body, credsAll.uberDirect);
        } else {
          if (!credsAll.lalamove) {
            return json({ ok: false, code: 'NO_KEY', error: '缺少 Lalamove 金鑰（LALAMOVE_KEY / LALAMOVE_SECRET）' }, 400, env);
          }
          result = await handleLalamove(env, action, body, credsAll.lalamove);
        }

        return json({ ...result, storeId, keySource: credsAll.source }, 200, env);
      }

      if (path === '/track' && request.method === 'GET') {
        const provider = (url.searchParams.get('provider') || 'lalamove').toLowerCase();
        const ref = url.searchParams.get('ref') || '';
        const storeId = url.searchParams.get('storeId') || env.STORE_ID || 'xinyue-brunch';
        if (!ref) return json({ ok: false, error: '缺少 ref（派車單號）' }, 400, env);
        return handleTrack(env, provider, ref, storeId);
      }

      if (path === '/webhook/lalamove' && request.method === 'POST') {
        const secret = env.LALAMOVE_WEBHOOK_SECRET;
        const raw = await request.text();
        if (secret) {
          const sig = request.headers.get('x-signature') || request.headers.get('x-lalamove-signature') || '';
          const expected = await hmacHex(secret, raw);
          const token = request.headers.get('x-webhook-token') || '';
          const okSig = sig && timingSafeEqual(sig.toLowerCase(), expected);
          const okToken = token && timingSafeEqual(token, secret);
          if (!okSig && !okToken) return json({ ok: false, error: 'INVALID_SIGNATURE' }, 401, env);
        }
        let body;
        try { body = JSON.parse(raw || '{}'); } catch (e) { return json({ ok: false, error: 'INVALID_JSON' }, 400, env); }

        const ref = body.orderId || body.data?.orderId || '';
        const status = body.status || body.data?.status || '';
        const driver = body.driver || body.data?.driver || null;
        const orderDocId = body.clientOrderId || body.data?.clientOrderId || body.metadata?.orderId || '';
        const info = `Lalamove ${status}${driver && driver.name ? `（${driver.name} ${driver.phone || ''}）` : ''}`;

        if (orderDocId && env.FIREBASE_API_KEY) {
          try {
            await fsPatchOrder(env, orderDocId, {
              courierStatus: status === 'COMPLETED' ? 'delivered' : (status === 'ON_GOING' || status === 'PICKED_UP' ? 'in_transit' : 'dispatched'),
              courierInfo: info,
              courierRef: ref
            });
          } catch (e) {
            return json({ ok: false, error: 'FIRESTORE_WRITE_FAILED', message: e.message }, 500, env);
          }
        }
        return json({ ok: true, ref, status, updatedOrder: orderDocId || null }, 200, env);
      }

      return json({ ok: false, error: 'Not Found', path }, 404, env);
    } catch (err) {
      return json({ ok: false, error: String(err && err.message ? err.message : err) }, 500, env);
    }
  }
};
