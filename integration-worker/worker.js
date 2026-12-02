/**
 * 昕悅／創峰 整合 Worker（Cloudflare Workers）v1
 *
 * 目標：前端全部預設好，商家只要把金鑰貼進 Cloudflare 環境變數，功能就自動亮起來。
 *
 * 支援：
 *   金流  ECPay 綠界（AioCheckOut）、NewebPay 藍新（MPG）、LINE Pay（Online v3）
 *   外送  UberEats / foodpanda 訂單推播接收（webhook）
 *   開關  一鍵暫停／恢復外送平台接單
 *
 * 端點：
 *   GET  /health                     健康檢查：回報「哪些金鑰已設定」（不會回傳金鑰內容）
 *   POST /payment/create             建立付款（回傳 form 欄位或導轉網址）
 *   POST /payment/callback/ecpay     綠界付款完成通知（ReturnURL）
 *   POST /payment/callback/newebpay  藍新付款完成通知（NotifyURL）
 *   GET  /payment/linepay/confirm    LINE Pay 付款完成導回（confirmUrl）
 *   POST /webhook/ubereats           UberEats 訂單推播
 *   POST /webhook/foodpanda          foodpanda 訂單推播
 *   POST /store/status               暫停／恢復外送平台接單
 *   POST /admin/keys                 總部寫入某店專屬金鑰（需 x-admin-token）
 *
 * 所有寫入資料庫的動作都走 Firebase REST（匿名登入取得 ID token），
 * 不需要 service account，符合現有 Firestore 規則。
 */

const APP_ID_DEFAULT = 'xinyue-brunch-prod';
const STORE_ID_DEFAULT = 'xinyue-brunch';

/* ============================ 共用工具 ============================ */

const CORS = (env) => ({
  'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,x-admin-token,x-webhook-token,x-line-signature',
  'Access-Control-Max-Age': '86400'
});

const json = (obj, status, env) =>
  new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS(env || {}) }
  });

const text = (s, status, env, extraHeaders) =>
  new Response(s, {
    status: status || 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', ...CORS(env || {}), ...(extraHeaders || {}) }
  });

const html = (s, status, env) =>
  new Response(s, {
    status: status || 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', ...CORS(env || {}) }
  });

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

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

function formToObject(body) {
  const out = {};
  new URLSearchParams(body).forEach((v, k) => { out[k] = v; });
  return out;
}

function baseUrlOf(request) {
  const u = new URL(request.url);
  return `${u.protocol}//${u.host}`;
}

/* ============================ Firestore（REST） ============================ */

let tokenCache = { token: '', exp: 0 };

async function getIdToken(env) {
  const now = Date.now();
  if (tokenCache.token && tokenCache.exp > now + 60_000) return tokenCache.token;

  const apiKey = env.FIREBASE_API_KEY;
  if (!apiKey) throw new Error('FIREBASE_API_KEY 未設定');

  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true })
  });
  const data = await res.json();
  if (!res.ok || !data.idToken) throw new Error(`匿名登入失敗：${data.error?.message || res.status}`);

  tokenCache = { token: data.idToken, exp: now + (Number(data.expiresIn || 3600) * 1000) };
  return tokenCache.token;
}

function toFirestoreValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFirestoreValue) } };
  if (typeof v === 'object') {
    const fields = {};
    Object.keys(v).forEach(k => { fields[k] = toFirestoreValue(v[k]); });
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

async function fsRequest(env, method, path, payload) {
  const token = await getIdToken(env);
  const project = env.PROJECT_ID || 'xinyue-brunch';
  const url = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: payload ? JSON.stringify(payload) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Firestore ${method} 失敗：${data.error?.message || res.status}`);
  return data;
}

async function fsPatchOrder(env, appId, orderId, fields) {
  const mask = Object.keys(fields).map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
  const body = { fields: {} };
  Object.keys(fields).forEach(k => { body.fields[k] = toFirestoreValue(fields[k]); });
  return fsRequest(env, 'PATCH', `artifacts/${appId}/public/data/orders/${orderId}?${mask}`, body);
}

async function fsCreateOrder(env, appId, fields) {
  const body = { fields: {} };
  Object.keys(fields).forEach(k => { body.fields[k] = toFirestoreValue(fields[k]); });
  return fsRequest(env, 'POST', `artifacts/${appId}/public/data/orders`, body);
}

/* ============================ ECPay 綠界 ============================ */

// 綠界使用 PHP urlencode 規則：空白轉 +、~ 不編碼
function ecpayUrlEncode(str) {
  return encodeURIComponent(str)
    .replace(/%20/g, '+')
    .replace(/~/g, '%7E')
    .replace(/'/g, '%27')
    .replace(/!/g, '%21')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/\*/g, '%2A');
}

function ecpayCheckMacValue(params, hashKey, hashIv) {
  const keys = Object.keys(params)
    .filter(k => k !== 'CheckMacValue')
    .sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1));
  const raw = keys.map(k => `${k}=${params[k]}`).join('&');
  return null; // 佔位（實際計算為非同步，見 ecpaySignature）
}

async function ecpaySignature(params, hashKey, hashIv) {
  const keys = Object.keys(params)
    .filter(k => k !== 'CheckMacValue')
    .sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1));
  const raw = `${hashKey}${keys.map(k => `${k}=${params[k]}`).join('&')}${hashIv}`;
  return (await sha256Hex(ecpayUrlEncode(raw))).toUpperCase();
}

function ecpayMerchantTradeNo(orderId) {
  // 綠界限制 20 碼英數字，取時間戳 + 末段
  const stamp = Date.now().toString().slice(-9);
  const tail = String(orderId || '').replace(/[^A-Za-z0-9]/g, '').slice(-8) || 'ORDER';
  return `XY${stamp}${tail}`.slice(0, 20);
}

function ecpayTradeDate() {
  const d = new Date(Date.now() + 8 * 3600 * 1000); // 台灣時間
  const p = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

async function ecpayCreate(env, req, order) {
  const merchantId = env.ECPAY_MERCHANT_ID;
  const hashKey = env.ECPAY_HASH_KEY;
  const hashIv = env.ECPAY_HASH_IV;
  if (!merchantId || !hashKey || !hashIv) {
    return { ok: false, error: 'ECPAY_NOT_CONFIGURED', message: '綠界金鑰尚未設定' };
  }

  const base = baseUrlOf(req);
  const isStage = (env.ECPAY_ENV || 'production') !== 'production';
  const action = isStage
    ? 'https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5'
    : 'https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5';

  const items = (order.items || []).map(i => `${i.name} x${i.qty}`).join('#') || '餐點';
  const params = {
    MerchantID: merchantId,
    MerchantTradeNo: ecpayMerchantTradeNo(order.orderId),
    MerchantTradeDate: ecpayTradeDate(),
    PaymentType: 'aio',
    TotalAmount: String(Math.round(Number(order.amount) || 0)),
    TradeDesc: '餐點費用',
    ItemName: items.slice(0, 200),
    ReturnURL: `${base}/payment/callback/ecpay`,
    OrderResultURL: `${base}/payment/result?gateway=ecpay&orderId=${encodeURIComponent(order.orderId)}`,
    ClientBackURL: order.backUrl || `${base}/payment/result?gateway=ecpay&orderId=${encodeURIComponent(order.orderId)}`,
    ChoosePayment: 'ALL',
    EncryptType: '1',
    CustomField1: String(order.orderId || ''),
    CustomField2: String(order.storeId || STORE_ID_DEFAULT)
  };
  params.CheckMacValue = await ecpaySignature(params, hashKey, hashIv);

  return { ok: true, mode: 'form', action, fields: params, gateway: 'ecpay' };
}

async function ecpayHandleCallback(env, request) {
  const body = await request.text();
  const params = formToObject(body);
  const hashKey = env.ECPAY_HASH_KEY, hashIv = env.ECPAY_HASH_IV;
  if (!hashKey || !hashIv) return text('0|ECPAY_NOT_CONFIGURED', 200, env);

  const expected = await ecpaySignature(params, hashKey, hashIv);
  if (!timingSafeEqual(expected, params.CheckMacValue || '')) {
    return text('0|CheckMacValue_ERROR', 200, env);
  }

  const orderId = params.CustomField1 || '';
  const storeId = params.CustomField2 || STORE_ID_DEFAULT;
  const appId = env.APP_ID || APP_ID_DEFAULT;
  const paidOk = params.RtnCode === '1';

  if (orderId) {
    try {
      await fsPatchOrder(env, appId, orderId, paidOk ? {
        paymentStatus: 'paid',
        paymentMethod: 'ecpay',
        paidAt: Date.now(),
        paymentInfo: {
          gateway: 'ecpay',
          tradeNo: params.MerchantTradeNo || '',
          amount: Number(params.TradeAmt || 0),
          paidDate: params.PaymentDate || '',
          raw: `${params.PaymentType || ''}/${params.RtnCode || ''}`
        }
      } : {
        paymentStatus: 'unpaid',
        paymentInfo: { gateway: 'ecpay', failed: true, rtnCode: params.RtnCode || '', rtnMsg: params.RtnMsg || '' }
      });
    } catch (e) {
      return text(`0|FIRESTORE_${e.message}`, 200, env);
    }
  }
  // 綠界要求回應 1|OK
  return text('1|OK', 200, env);
}

/* ============================ NewebPay 藍新 ============================ */

async function aesCbcEncryptHex(plain, key, iv) {
  const enc = new TextEncoder();
  const padLen = 16 - (enc.encode(plain).length % 16);
  const padded = new Uint8Array([...enc.encode(plain), ...new Array(padLen).fill(padLen)]);
  const cryptoKey = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'AES-CBC' }, false, ['encrypt']);
  const out = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: enc.encode(iv) }, cryptoKey, padded);
  return [...new Uint8Array(out)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function aesCbcDecryptHex(hex, key, iv) {
  const enc = new TextEncoder();
  const bytes = new Uint8Array(hex.match(/.{1,2}/g).map(h => parseInt(h, 16)));
  const cryptoKey = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'AES-CBC' }, false, ['decrypt']);
  const out = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: enc.encode(iv) }, cryptoKey, bytes);
  const arr = new Uint8Array(out);
  const padLen = arr[arr.length - 1];
  return new TextDecoder().decode(arr.slice(0, arr.length - padLen));
}

async function newebpayTradeSha(tradeInfo, key, iv) {
  return (await sha256Hex(`HashKey=${key}&${tradeInfo}&HashIV=${iv}`)).toUpperCase();
}

async function newebpayCreate(env, req, order) {
  const merchantId = env.NEWEBPAY_MERCHANT_ID;
  const key = env.NEWEBPAY_HASH_KEY;
  const iv = env.NEWEBPAY_HASH_IV;
  if (!merchantId || !key || !iv) {
    return { ok: false, error: 'NEWEBPAY_NOT_CONFIGURED', message: '藍新金鑰尚未設定' };
  }

  const base = baseUrlOf(req);
  const isStage = (env.NEWEBPAY_ENV || 'production') !== 'production';
  const action = isStage
    ? 'https://ccore.newebpay.com/MPG/mpg_gateway'
    : 'https://core.newebpay.com/MPG/mpg_gateway';

  const items = (order.items || []).map(i => `${i.name} x${i.qty}`).join('、') || '餐點';
  const inner = new URLSearchParams({
    MerchantID: merchantId,
    RespondType: 'JSON',
    TimeStamp: String(Math.floor(Date.now() / 1000)),
    Version: '2.0',
    MerchantOrderNo: String(order.orderId || '').slice(0, 30),
    Amt: String(Math.round(Number(order.amount) || 0)),
    ItemDesc: items.slice(0, 50),
    Email: order.email || '',
    LoginType: '0',
    WEBATM: '0', VACC: '0', CVS: '0', BARCODE: '0',
    Credit: '1',
    ReturnURL: `${base}/payment/callback/newebpay`,
    NotifyURL: `${base}/payment/callback/newebpay`,
    ClientBackURL: order.backUrl || `${base}/payment/result?gateway=newebpay&orderId=${encodeURIComponent(order.orderId)}`
  }).toString();

  const tradeInfo = await aesCbcEncryptHex(inner, key, iv);
  const fields = {
    MerchantID: merchantId,
    TradeInfo: tradeInfo,
    TradeSha: await newebpayTradeSha(tradeInfo, key, iv),
    Version: '2.0',
    EncryptType: '0'
  };
  return { ok: true, mode: 'form', action, fields, gateway: 'newebpay' };
}

async function newebpayHandleCallback(env, request) {
  const body = await request.text();
  const params = formToObject(body);
  const key = env.NEWEBPAY_HASH_KEY, iv = env.NEWEBPAY_HASH_IV;
  if (!key || !iv) return text('NEWEBPAY_NOT_CONFIGURED', 200, env);

  const expected = await newebpayTradeSha(params.TradeInfo || '', key, iv);
  if (!timingSafeEqual(expected, params.TradeSha || '')) {
    return text('TRADESHA_ERROR', 200, env);
  }

  // 藍新回拋的 TradeInfo 解密後是「querystring」，Result 欄位才是 JSON
  let qs = null, result = {};
  try {
    const plain = await aesCbcDecryptHex(params.TradeInfo, key, iv);
    qs = new URLSearchParams(plain);
    if (qs.get('Result')) result = JSON.parse(qs.get('Result'));
  } catch (e) {
    return text('DECRYPT_ERROR', 200, env);
  }
  const orderId = qs.get('MerchantOrderNo') || qs.get('MerOrderNo') || result.MerchantOrderNo || result.MerOrderNo || '';
  const appId = env.APP_ID || APP_ID_DEFAULT;
  const paidOk = (qs.get('Status') || '') === 'SUCCESS';

  if (orderId) {
    try {
      await fsPatchOrder(env, appId, orderId, paidOk ? {
        paymentStatus: 'paid',
        paymentMethod: 'newebpay',
        paidAt: Date.now(),
        paymentInfo: {
          gateway: 'newebpay',
          tradeNo: result.TradeNo || '',
          amount: Number(result.Amt || 0),
          payType: result.PaymentType || ''
        }
      } : {
        paymentStatus: 'unpaid',
        paymentInfo: { gateway: 'newebpay', failed: true, status: qs.get('Status') || '', message: qs.get('Message') || '' }
      });
    } catch (e) {
      return text(`FIRESTORE_${e.message}`, 200, env);
    }
  }
  return text('OK', 200, env);
}

/* ============================ LINE Pay ============================ */

function linePayBase(env) {
  return (env.LINEPAY_ENV || 'production') === 'production'
    ? 'https://api-pay.line.me'
    : 'https://sandbox-api-pay.line.me';
}

async function linePayCreate(env, req, order) {
  const channelId = env.LINEPAY_CHANNEL_ID;
  const secret = env.LINEPAY_CHANNEL_SECRET;
  if (!channelId || !secret) {
    return { ok: false, error: 'LINEPAY_NOT_CONFIGURED', message: 'LINE Pay 金鑰尚未設定' };
  }
  const base = baseUrlOf(req);
  const amount = Math.round(Number(order.amount) || 0);
  const products = (order.items || []).map((i, idx) => ({
    id: String(idx + 1),
    name: String(i.name).slice(0, 100),
    quantity: Number(i.qty) || 1,
    price: Math.round(Number(i.price) || 0)
  }));
  if (!products.length) products.push({ id: '1', name: '餐點', quantity: 1, price: amount });

  const payload = {
    amount,
    currency: 'TWD',
    orderId: String(order.orderId || Date.now()).slice(0, 100),
    packages: [{ id: 'pkg1', amount, products }],
    redirectUrls: {
      confirmUrl: `${base}/payment/linepay/confirm?orderId=${encodeURIComponent(order.orderId || '')}`,
      cancelUrl: order.backUrl || `${base}/payment/result?gateway=linepay&cancelled=1&orderId=${encodeURIComponent(order.orderId || '')}`
    },
    options: { display: { locale: 'zh_TW' } }
  };

  const res = await fetch(`${linePayBase(env)}/v3/payments/request`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-LINE-ChannelId': channelId,
      'X-LINE-ChannelSecret': secret
    },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (data.returnCode !== '0000') {
    return { ok: false, error: 'LINEPAY_REQUEST_FAILED', message: data.returnMessage || `HTTP ${res.status}` };
  }
  return {
    ok: true,
    mode: 'redirect',
    redirectUrl: data.info.paymentUrl.web,
    transactionId: String(data.info.transactionId || ''),
    gateway: 'linepay'
  };
}

async function linePayConfirm(env, request) {
  const url = new URL(request.url);
  const orderId = url.searchParams.get('orderId') || '';
  const transactionId = url.searchParams.get('transactionId') || '';
  const channelId = env.LINEPAY_CHANNEL_ID;
  const secret = env.LINEPAY_CHANNEL_SECRET;
  const appId = env.APP_ID || APP_ID_DEFAULT;
  const back = env.SHOP_URL || env.ALLOWED_ORIGIN || '';

  if (!channelId || !secret || !transactionId) {
    return html(`<h3>LINE Pay 尚未設定完成</h3><p>請聯繫店家確認付款狀態。</p>`, 200, env);
  }

  // 需要金額：向 Firestore 取得該訂單金額
  let amount = 0;
  try {
    const token = await getIdToken(env);
    const project = env.PROJECT_ID || 'xinyue-brunch';
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/artifacts/${appId}/public/data/orders/${orderId}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const doc = await res.json();
    amount = Number(doc?.fields?.totalPrice?.integerValue ?? doc?.fields?.totalPrice?.doubleValue ?? 0);
  } catch (e) {}

  const res = await fetch(`${linePayBase(env)}/v3/payments/${transactionId}/confirm`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-LINE-ChannelId': channelId,
      'X-LINE-ChannelSecret': secret
    },
    body: JSON.stringify({ amount, currency: 'TWD' })
  });
  const data = await res.json().catch(() => ({}));
  const ok = data.returnCode === '0000';

  if (orderId) {
    try {
      await fsPatchOrder(env, appId, orderId, ok ? {
        paymentStatus: 'paid', paymentMethod: 'linepay', paidAt: Date.now(),
        paymentInfo: { gateway: 'linepay', transactionId, amount }
      } : { paymentInfo: { gateway: 'linepay', failed: true, returnCode: data.returnCode || '' } });
    } catch (e) {}
  }

  if (back) return Response.redirect(`${back}/?paid=${ok ? 1 : 0}`, 303);
  return html(`<h3>${ok ? '✅ 付款完成' : '❌ 付款未完成'}</h3><p>可以關閉此頁回到點餐頁。</p>`, 200, env);
}

/* ============================ 外送平台 webhook ============================ */

function normalizeExternalOrder(platform, body) {
  const items = Array.isArray(body.items) ? body.items.map(i => ({
    name: String(i.name || i.title || '外送餐點'),
    price: Number(i.price || 0),
    qty: Number(i.quantity || i.qty || 1)
  })) : [];
  const total = Number(body.total || body.totalPrice || body.amount ||
    items.reduce((s, i) => s + i.price * i.qty, 0));
  return {
    source: platform,
    orderNumber: String(body.order_id || body.orderId || body.id || `${platform.toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`),
    customerName: String(body.customer_name || body.customerName || `${platform} 顧客`),
    customerPhone: String(body.customer_phone || body.customerPhone || '平台隱碼轉接'),
    diningType: platform === 'ubereats' ? 'UberEats 外送' : 'Foodpanda 外送',
    tableNumber: '',
    deliveryAddress: String(body.delivery_address || body.address || ''),
    pickupTime: String(body.pickup_time || '外送員預計 15 分鐘後取餐'),
    note: String(body.note || ''),
    paymentMethod: 'platform_paid',
    transferLast5: '',
    paymentStatus: 'paid',
    needUtensils: body.need_utensils === true,
    invoiceType: 'paper',
    invoiceCarrier: '',
    invoiceBuyerTaxId: '',
    items,
    totalPrice: total,
    status: 'pending',
    cancelReason: '',
    createdAt: Date.now(),
    timeString: new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(11, 16)
  };
}

async function handlePlatformWebhook(env, request, platform) {
  const secret = platform === 'ubereats' ? env.UBEREATS_WEBHOOK_SECRET : env.FOODPANDA_WEBHOOK_SECRET;
  if (!secret) {
    return json({ ok: false, error: 'WEBHOOK_NOT_CONFIGURED', platform }, 503, env);
  }

  const raw = await request.text();
  const headerToken = request.headers.get('x-webhook-token') || '';
  const headerSig = request.headers.get('x-line-signature') || request.headers.get('x-signature') || '';
  const expectedSig = await hmacHex(secret, raw);

  const tokenOk = headerToken && timingSafeEqual(headerToken, secret);
  const sigOk = headerSig && timingSafeEqual(headerSig.toLowerCase(), expectedSig);
  if (!tokenOk && !sigOk) {
    return json({ ok: false, error: 'INVALID_SIGNATURE' }, 401, env);
  }

  let body;
  try { body = JSON.parse(raw || '{}'); } catch (e) {
    return json({ ok: false, error: 'INVALID_JSON' }, 400, env);
  }

  const storeId = body.store_id || body.storeId || STORE_ID_DEFAULT;
  const enabledField = platform === 'ubereats' ? 'ueEnabled' : 'fpEnabled';
  const autoField = platform === 'ubereats' ? 'ueAutoAccept' : 'fpAutoAccept';

  const order = normalizeExternalOrder(platform, body);
  if (body.auto_accept === true) order.status = 'preparing';

  try {
    const created = await fsCreateOrder(env, env.APP_ID || APP_ID_DEFAULT, order);
    return json({
      ok: true,
      platform,
      storeId,
      orderNumber: order.orderNumber,
      documentId: (created.name || '').split('/').pop(),
      note: `已寫入接單看板（平台設定 ${enabledField} / ${autoField} 由店家端控制）`
    }, 200, env);
  } catch (e) {
    return json({ ok: false, error: 'FIRESTORE_WRITE_FAILED', message: e.message }, 500, env);
  }
}

/* ============================ 外送平台開關 ============================ */

async function setPlatformStatus(env, platform, open) {
  if (platform === 'ubereats') {
    const storeId = env.UBEREATS_STORE_ID;
    const token = env.UBEREATS_ACCESS_TOKEN;
    if (!storeId || !token) {
      return { platform, ok: false, error: 'UBEREATS_NOT_CONFIGURED', message: 'UberEats 商家權限尚未設定' };
    }
    try {
      const res = await fetch(`https://api.uber.com/v1/eats/stores/${storeId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: open ? 'ONLINE' : 'PAUSED' })
      });
      if (!res.ok) {
        const t = await res.text();
        return { platform, ok: false, error: 'UBEREATS_API_ERROR', message: `HTTP ${res.status} ${t.slice(0, 120)}` };
      }
      return { platform, ok: true, status: open ? 'ONLINE' : 'PAUSED' };
    } catch (e) {
      return { platform, ok: false, error: 'UBEREATS_NETWORK', message: e.message };
    }
  }

  if (platform === 'foodpanda') {
    const vendorId = env.FOODPANDA_VENDOR_ID;
    const token = env.FOODPANDA_ACCESS_TOKEN;
    if (!vendorId || !token) {
      return { platform, ok: false, error: 'FOODPANDA_NOT_CONFIGURED', message: 'foodpanda 商家權限尚未設定' };
    }
    try {
      const res = await fetch(`https://api.foodpanda.com/v1/vendors/${vendorId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ is_accepting_orders: !!open })
      });
      if (!res.ok) {
        const t = await res.text();
        return { platform, ok: false, error: 'FOODPANDA_API_ERROR', message: `HTTP ${res.status} ${t.slice(0, 120)}` };
      }
      return { platform, ok: true, status: open ? 'open' : 'paused' };
    } catch (e) {
      return { platform, ok: false, error: 'FOODPANDA_NETWORK', message: e.message };
    }
  }

  return { platform, ok: false, error: 'UNKNOWN_PLATFORM' };
}

/* ============================ 健康檢查 ============================ */

function integrationStatus(env) {
  const has = (...keys) => keys.every(k => !!env[k]);
  return {
    ecpay: has('ECPAY_MERCHANT_ID', 'ECPAY_HASH_KEY', 'ECPAY_HASH_IV'),
    newebpay: has('NEWEBPAY_MERCHANT_ID', 'NEWEBPAY_HASH_KEY', 'NEWEBPAY_HASH_IV'),
    linepay: has('LINEPAY_CHANNEL_ID', 'LINEPAY_CHANNEL_SECRET'),
    ubereats: has('UBEREATS_STORE_ID', 'UBEREATS_ACCESS_TOKEN'),
    ubereatsWebhook: has('UBEREATS_WEBHOOK_SECRET'),
    foodpanda: has('FOODPANDA_VENDOR_ID', 'FOODPANDA_ACCESS_TOKEN'),
    foodpandaWebhook: has('FOODPANDA_WEBHOOK_SECRET'),
    firestore: has('FIREBASE_API_KEY')
  };
}

/* ============================ 路由 ============================ */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS(env) });

    try {
      if (path === '/' || path === '/health') {
        const s = integrationStatus(env);
        const ready = Object.values(s).filter(Boolean).length;
        return json({
          ok: true,
          service: 'xinyue-integration-worker',
          version: 1,
          storeId: env.STORE_ID || STORE_ID_DEFAULT,
          integrations: s,
          readyCount: ready,
          hint: ready === 0 ? '尚未設定任何金鑰：請在 Cloudflare 環境變數貼上商家金鑰後重新部署' : '已設定部分整合，詳見 integrations',
          endpoints: ['/payment/create', '/payment/callback/ecpay', '/payment/callback/newebpay', '/payment/linepay/confirm', '/webhook/ubereats', '/webhook/foodpanda', '/store/status']
        }, 200, env);
      }

      if (path === '/payment/create' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const gateway = String(body.gateway || '').toLowerCase();
        const order = {
          orderId: String(body.orderId || ''),
          storeId: String(body.storeId || env.STORE_ID || STORE_ID_DEFAULT),
          amount: Number(body.amount || 0),
          items: Array.isArray(body.items) ? body.items : [],
          email: body.email || '',
          backUrl: body.backUrl || env.SHOP_URL || ''
        };
        if (!order.orderId || !order.amount) {
          return json({ ok: false, error: 'MISSING_ORDER' }, 400, env);
        }
        let result;
        if (gateway === 'ecpay') result = await ecpayCreate(env, request, order);
        else if (gateway === 'newebpay') result = await newebpayCreate(env, request, order);
        else if (gateway === 'linepay') result = await linePayCreate(env, request, order);
        else result = { ok: false, error: 'UNSUPPORTED_GATEWAY', message: `尚未支援 ${gateway}，目前支援 ecpay / newebpay / linepay` };
        return json(result, result.ok ? 200 : 400, env);
      }

      if (path === '/payment/callback/ecpay') return ecpayHandleCallback(env, request);
      if (path === '/payment/callback/newebpay') return newebpayHandleCallback(env, request);
      if (path === '/payment/linepay/confirm') return linePayConfirm(env, request);

      if (path === '/webhook/ubereats' && request.method === 'POST') return handlePlatformWebhook(env, request, 'ubereats');
      if (path === '/webhook/foodpanda' && request.method === 'POST') return handlePlatformWebhook(env, request, 'foodpanda');

      if (path === '/store/status' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        if (env.ADMIN_TOKEN && request.headers.get('x-admin-token') !== env.ADMIN_TOKEN) {
          // 允許店家端以 storeKey 呼叫（storeKey 由總部發放）
          const storeKey = body.storeKey || request.headers.get('x-store-key') || '';
          if (!env.STORE_KEY || !timingSafeEqual(storeKey, env.STORE_KEY)) {
            return json({ ok: false, error: 'UNAUTHORIZED' }, 401, env);
          }
        }
        const open = body.open === true || body.open === 'true';
        const targets = Array.isArray(body.platforms) && body.platforms.length
          ? body.platforms
          : ['ubereats', 'foodpanda'];
        const results = [];
        for (const p of targets) results.push(await setPlatformStatus(env, p, open));
        return json({ ok: results.every(r => r.ok), open, results }, 200, env);
      }

      if (path === '/admin/keys' && request.method === 'POST') {
        if (!env.ADMIN_TOKEN || request.headers.get('x-admin-token') !== env.ADMIN_TOKEN) {
          return json({ ok: false, error: 'UNAUTHORIZED' }, 401, env);
        }
        return json({ ok: false, error: 'NOT_IMPLEMENTED', message: '金鑰請直接設定 Cloudflare 環境變數（Secrets）' }, 501, env);
      }

      if (path === '/payment/result') {
        const gateway = url.searchParams.get('gateway') || '';
        const paid = url.searchParams.get('paid');
        return html(`<!DOCTYPE html><html lang="zh-TW"><head><meta charset="utf-8"><title>付款結果</title>
          <meta name="viewport" content="width=device-width,initial-scale=1"></head>
          <body style="font-family:sans-serif;background:#fbf7f2;color:#33060a;display:flex;align-items:center;justify-content:center;min-height:90vh;margin:0">
          <div style="max-width:360px;text-align:center;background:#fffcf7;border:2px solid #d4af37;border-radius:20px;padding:28px">
            <div style="font-size:40px">${paid === '0' ? '⚠️' : '✅'}</div>
            <h2 style="margin:8px 0">${paid === '0' ? '付款未完成' : '付款手續已送出'}</h2>
            <p style="color:#57534e;font-size:14px">${gateway ? `付款方式：${gateway}` : ''}<br>店家確認入帳後，訂單會自動標記為已收款。</p>
            <a href="${env.SHOP_URL || '/'}" style="display:inline-block;margin-top:14px;padding:10px 20px;background:#540e15;color:#fcfaf7;border-radius:12px;text-decoration:none">回到點餐頁</a>
          </div></body></html>`, 200, env);
      }

      return json({ ok: false, error: 'NOT_FOUND', path }, 404, env);
    } catch (e) {
      return json({ ok: false, error: 'INTERNAL_ERROR', message: e.message }, 500, env);
    }
  }
};
