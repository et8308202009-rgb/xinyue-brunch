/**
 * 昕悅／創峰 整合 Worker（Cloudflare Workers）v1
 *
 * 目標：前端全部預設好，商家只要把金鑰貼進 Cloudflare 環境變數，功能就自動亮起來。
 *
 * 支援：
 *   金流  ECPay 綠界（AioCheckOut）、NewebPay 藍新（MPG）、LINE Pay（Online v3）
 *   外送  UberEats Marketplace API / foodpanda Partner API（訂單推播 + 取單 + 自動接單）
 *   開關  暫停／恢復外送平台接單
 *
 * 端點：
 *   GET  /health                     健康檢查：回報「哪些金鑰已設定」（不會回傳金鑰內容）
 *   POST /payment/create             建立付款（回傳 form 欄位或導轉網址）
 *   POST /payment/callback/ecpay     綠界付款完成通知（ReturnURL）
 *   POST /payment/callback/newebpay  藍新付款完成通知（NotifyURL）
 *   GET  /payment/linepay/confirm    LINE Pay 付款完成導回（confirmUrl）
 *   POST /webhook/ubereats           UberEats 訂單推播（X-Uber-Signature 驗簽）
 *   POST /webhook/foodpanda          foodpanda 訂單推播（X-DH-Signature 驗簽）
 *   POST /store/status               暫停／恢復外送平台接單
 *   POST /admin/keys                 總部寫入某店專屬金鑰（需 x-admin-token）
 *
 * 外送平台規格（2026-12 對照官方文件）：
 *   Uber     OAuth2 client_credentials → access token 30 天；webhook 只給 order id，
 *            要再 GET order 取明細，並在 11.5 分鐘內 POST accept_pos_order 否則自動取消。
 *   foodpanda OAuth2 client_credentials → access token 2 小時；webhook 帶 RECEIVED 訂單，
 *            HMAC 簽章為 X-DH-Signature（64 碼小寫 hex）。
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
  'Access-Control-Allow-Headers': 'Content-Type,x-admin-token,x-webhook-token,x-store-key,x-line-signature,x-signature,x-uber-signature,x-dh-signature',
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

/* ---------- 訂單文件編號：用平台單號當 Firestore 文件 ID，重複推播不會重複建單 ---------- */

function platformDocId(platform, orderId) {
  const prefix = platform === 'ubereats' ? 'ue_' : 'fp_';
  const safe = String(orderId || '').replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 180);
  return `${prefix}${safe || Date.now()}`;
}

function taipeiTimeString(ts) {
  return new Date(Number(ts) || Date.now()).toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hour12: false
  });
}

/* ---------- OAuth 2.0 權杖：自動換發 + 快取（Uber 30 天 / foodpanda 2 小時） ---------- */

const UBER_AUTH_URL_DEFAULT = 'https://login.uber.com/oauth/v2/token';
const UBER_API_BASE_DEFAULT = 'https://api.uber.com';
const FP_TOKEN_URL_DEFAULT = 'https://foodpanda.partner.deliveryhero.io/v2/oauth/token';
const FP_API_BASE_DEFAULT = 'https://foodpanda.partner.deliveryhero.io';

const memoryTokens = new Map();

async function tokenCacheGet(env, key) {
  try {
    if (env.INTEGRATION_KV) {
      const v = await env.INTEGRATION_KV.get(key);
      if (v) return v;
    }
  } catch (e) { /* KV 沒綁定或讀取失敗：退回單一 isolate 記憶體快取 */ }
  const hit = memoryTokens.get(key);
  if (hit && hit.exp > Date.now()) return hit.value;
  return '';
}

async function tokenCachePut(env, key, value, ttlSeconds) {
  const ttl = Math.max(60, Math.floor(Number(ttlSeconds) || 60));
  memoryTokens.set(key, { value, exp: Date.now() + ttl * 1000 });
  try {
    if (env.INTEGRATION_KV) await env.INTEGRATION_KV.put(key, value, { expirationTtl: ttl });
  } catch (e) { /* 快取失敗不影響流程 */ }
}

async function fetchOAuthToken(url, clientId, clientSecret, scope) {
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret
  });
  if (scope) body.set('scope', scope);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`HTTP ${res.status} ${data.error_description || data.error || 'access_token 取得失敗'}`);
  }
  return data;
}

async function getUberToken(env) {
  if (env.UBEREATS_CLIENT_ID && env.UBEREATS_CLIENT_SECRET) {
    const cached = await tokenCacheGet(env, 'uber:access_token');
    if (cached) return cached;
    const data = await fetchOAuthToken(
      env.UBEREATS_AUTH_URL || UBER_AUTH_URL_DEFAULT,
      env.UBEREATS_CLIENT_ID,
      env.UBEREATS_CLIENT_SECRET,
      env.UBEREATS_SCOPES || 'eats.store eats.order eats.menu'
    );
    const ttl = Number(data.expires_in || 2592000) - 120;
    await tokenCachePut(env, 'uber:access_token', data.access_token, ttl);
    return data.access_token;
  }
  // 手動貼上的短期 token（測試用；正式請用 client_id / client_secret）
  return env.UBEREATS_ACCESS_TOKEN || '';
}

async function getFoodpandaToken(env) {
  if (env.FOODPANDA_CLIENT_ID && env.FOODPANDA_CLIENT_SECRET) {
    const cached = await tokenCacheGet(env, 'fp:access_token');
    if (cached) return cached;
    const data = await fetchOAuthToken(
      env.FOODPANDA_AUTH_URL || FP_TOKEN_URL_DEFAULT,
      env.FOODPANDA_CLIENT_ID,
      env.FOODPANDA_CLIENT_SECRET,
      env.FOODPANDA_SCOPES || ''
    );
    const ttl = Number(data.expires_in || 7200) - 120;
    await tokenCachePut(env, 'fp:access_token', data.access_token, ttl);
    return data.access_token;
  }
  return env.FOODPANDA_ACCESS_TOKEN || '';
}

/* ---------- 平台 API 呼叫 ---------- */

async function uberApi(env, method, path, payload) {
  const base = String(env.UBEREATS_API_BASE || UBER_API_BASE_DEFAULT).replace(/\/+$/, '');
  const token = await getUberToken(env);
  if (!token) return { ok: false, status: 0, data: { error: 'UBEREATS_TOKEN_NOT_CONFIGURED' } };
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: payload === undefined ? undefined : JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function foodpandaApi(env, method, path, payload) {
  const base = String(env.FOODPANDA_API_BASE || FP_API_BASE_DEFAULT).replace(/\/+$/, '');
  const token = await getFoodpandaToken(env);
  if (!token) return { ok: false, status: 0, data: { error: 'FOODPANDA_TOKEN_NOT_CONFIGURED' } };
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}` },
    body: payload === undefined ? undefined : JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

/* ---------- Webhook 驗簽 ---------- */

async function verifyUberWebhook(env, request, raw) {
  const secret = env.UBEREATS_CLIENT_SECRET || env.UBEREATS_WEBHOOK_SECRET || '';
  const header = String(request.headers.get('x-uber-signature') || '').trim().toLowerCase().replace(/^sha256=/, '');
  if (secret && header) {
    // 官方規格：client_secret 對原始 body 做 HMAC-SHA256，輸出小寫 hex
    const expected = await hmacHex(secret, raw);
    if (timingSafeEqual(header, expected)) return true;
  }
  // 相容自訂靜態 token（測試、或尚未取得 client_secret 時）
  const token = request.headers.get('x-webhook-token') || '';
  if (env.UBEREATS_WEBHOOK_SECRET && token && timingSafeEqual(token, env.UBEREATS_WEBHOOK_SECRET)) return true;
  return false;
}

async function verifyFoodpandaWebhook(env, request, raw) {
  const secret = env.FOODPANDA_WEBHOOK_SECRET || env.FOODPANDA_CLIENT_SECRET || '';
  const header = String(request.headers.get('x-dh-signature') || '').trim().toLowerCase();
  if (secret && /^[0-9a-f]{64}$/.test(header)) {
    // 官方規格：簽章 secret 對原始 body bytes 做 HMAC-SHA256，64 碼小寫 hex
    const expected = await hmacHex(secret, raw);
    if (timingSafeEqual(header, expected)) return true;
  }
  const token = request.headers.get('x-webhook-token') || '';
  if (env.FOODPANDA_WEBHOOK_SECRET && token && timingSafeEqual(token, env.FOODPANDA_WEBHOOK_SECRET)) return true;
  return false;
}

/* ---------- 金額與品項正規化 ---------- */

// Uber 的金額可能是 {amount} 最小貨幣單位，或新版 {amount_e5}（1/100000）。
// 台幣沒有小數，amount 直接當元使用；其他幣別若為 2 位小數則需 /100。
function uberMoney(v) {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Number(v) || 0;
  if (typeof v === 'object') {
    if (v.amount_e5 !== undefined) return Number(v.amount_e5) / 100000;
    if (v.amount !== undefined) return Number(v.amount) || 0;
    if (v.total !== undefined) return Number(v.total) || 0;
    if (v.value !== undefined) return Number(v.value) || 0;
  }
  return 0;
}

function uberItems(order) {
  const list = (order && (order.cart?.items || order.carts?.[0]?.items || order.items)) || [];
  return (Array.isArray(list) ? list : []).map(it => {
    const mods = [];
    const groups = it.selected_modifier_groups || it.modifier_groups || [];
    for (const g of groups) {
      for (const s of (g.selected_items || g.items || [])) {
        const title = s.title || s.name;
        if (title) mods.push(String(title));
      }
    }
    const unit = uberMoney(it.price?.unit_price ?? it.unit_price ?? it.price);
    return {
      name: `${it.title || it.name || '外送餐點'}${mods.length ? `（${mods.join('、')}）` : ''}`,
      price: Math.round(unit),
      qty: Number(it.quantity || it.qty || 1)
    };
  });
}

function normalizeUberOrder(raw, fallbackId) {
  const order = (raw && (raw.order || raw)) || {};
  const items = uberItems(order);
  const total = uberMoney(order.payment?.charges?.total)
    || uberMoney(order.payment?.total)
    || uberMoney(order.total)
    || items.reduce((s, i) => s + i.price * i.qty, 0);
  const isPickup = String(order.type || order.delivery?.type || '').toUpperCase().includes('PICKUP');
  const externalId = String(order.id || order.order_id || fallbackId || '');
  const eater = order.eater || order.customer || {};
  const note = order.cart?.special_instructions || order.special_instructions
    || order.delivery?.special_instructions || '';
  return {
    source: 'ubereats',
    platform: 'ubereats',
    externalOrderId: externalId,
    orderNumber: String(order.display_id || order.displayId || externalId),
    customerName: String([eater.first_name, eater.last_name].filter(Boolean).join(' ') || 'UberEats 顧客'),
    customerPhone: String(eater.phone || '平台隱碼轉接'),
    diningType: isPickup ? 'UberEats 自取' : 'UberEats 外送',
    tableNumber: '',
    deliveryAddress: String(order.delivery?.location?.address || order.delivery?.location?.formatted_address || ''),
    pickupTime: String(order.delivery?.estimated_pickup_time || '外送員預計 15 分鐘後取餐'),
    note: String(note),
    paymentMethod: 'platform_paid',
    transferLast5: '',
    paymentStatus: 'paid',
    needUtensils: false,
    invoiceType: 'paper',
    invoiceCarrier: '',
    invoiceBuyerTaxId: '',
    items,
    totalPrice: Math.round(total),
    status: 'pending',
    cancelReason: '',
    createdAt: Date.now(),
    timeString: taipeiTimeString()
  };
}

function foodpandaItems(order) {
  const list = (order && (order.items || order.products || order.cart?.items)) || [];
  return (Array.isArray(list) ? list : []).map(it => {
    const qty = Number(it.quantity || it.pricing?.quantity || 1);
    const unit = Number(it.pricing?.unit_price ?? it.unit_price ?? it.price ?? it.total_price ?? 0) || 0;
    return {
      name: String(it.name || it.title || it.product_name || it.sku || '外送餐點'),
      price: Math.round(unit),
      qty
    };
  });
}

function normalizeFoodpandaOrder(raw, fallbackId) {
  const order = (raw && (raw.order || raw)) || {};
  const items = foodpandaItems(order);
  const declaredTotal = Number(order.total?.amount ?? order.total ?? order.payment?.total ?? 0) || 0;
  const customer = order.customer || order.eater || {};
  const externalId = String(order.order_id || order.id || fallbackId || '');
  return {
    source: 'foodpanda',
    platform: 'foodpanda',
    externalOrderId: externalId,
    orderNumber: String(order.display_id || order.displayId || externalId),
    customerName: String(customer.name || [customer.first_name, customer.last_name].filter(Boolean).join(' ') || 'foodpanda 顧客'),
    customerPhone: String(customer.phone || order.customer_phone || '平台隱碼轉接'),
    diningType: String(order.delivery_type || '').toUpperCase() === 'PICKUP' ? 'Foodpanda 自取' : 'Foodpanda 外送',
    tableNumber: '',
    deliveryAddress: String(order.delivery?.address || order.delivery_address || order.address || ''),
    pickupTime: String(order.pickup_time || '外送員預計 15 分鐘後取餐'),
    note: String(order.special_instructions || order.note || ''),
    paymentMethod: 'platform_paid',
    transferLast5: '',
    paymentStatus: 'paid',
    needUtensils: false,
    invoiceType: 'paper',
    invoiceCarrier: '',
    invoiceBuyerTaxId: '',
    items,
    totalPrice: Math.round(declaredTotal || items.reduce((s, i) => s + i.price * i.qty, 0)),
    status: 'pending',
    cancelReason: '',
    createdAt: Date.now(),
    timeString: taipeiTimeString()
  };
}

/* ---------- Firestore：平台訂單讀寫（固定文件 ID 以支援冪等） ---------- */

async function fsGetOrder(env, docId) {
  const appId = env.APP_ID || APP_ID_DEFAULT;
  const project = env.PROJECT_ID || 'xinyue-brunch';
  try {
    const token = await getIdToken(env);
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/artifacts/${appId}/public/data/orders/${encodeURIComponent(docId)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.status === 404) return null;
    const data = await res.json().catch(() => ({}));
    return res.ok ? data : null;
  } catch (e) {
    return null;
  }
}

async function fsCreateOrderWithId(env, appId, docId, fields) {
  const body = { fields: {} };
  Object.keys(fields).forEach(k => { body.fields[k] = toFirestoreValue(fields[k]); });
  return fsRequest(env, 'POST', `artifacts/${appId}/public/data/orders?documentId=${encodeURIComponent(docId)}`, body);
}

/* ---------- Uber Eats 取單 / 接單 ---------- */

async function fetchUberOrder(env, orderId, resourceHref) {
  const candidates = [];
  // webhook 提供的 resource_href 最準，但只接受 Uber 網域，避免被導到別的地方
  if (resourceHref && /^https:\/\/([a-z0-9-]+\.)?uber\.com\//i.test(String(resourceHref))) {
    try {
      const u = new URL(resourceHref);
      candidates.push(`${u.pathname}${u.search}`);
    } catch (e) { /* 忽略格式錯誤的 href */ }
  }
  candidates.push(`/v2/eats/order/${encodeURIComponent(orderId)}`);
  candidates.push(`/v1/eats/order/${encodeURIComponent(orderId)}`);

  for (const path of candidates) {
    const res = await uberApi(env, 'GET', path);
    if (res.ok && res.data) return res.data.order || res.data;
    if (res.status === 401 || res.status === 403) break; // 權限問題，換路徑也沒用
  }
  return null;
}

async function acceptUberOrder(env, orderId) {
  const id = encodeURIComponent(orderId);
  const v2 = await uberApi(env, 'POST', `/v2/eats/orders/${id}/accept_pos_order`, {});
  if (v2.ok) return v2;
  if (v2.status === 404 || v2.status === 405) {
    return uberApi(env, 'POST', `/v1/eats/orders/${id}/accept_pos_order`, {});
  }
  return v2;
}

async function fetchFoodpandaOrder(env, orderId) {
  const chainId = env.FOODPANDA_CHAIN_ID;
  if (!chainId) return null;
  const res = await foodpandaApi(env, 'GET', `/v2/chains/${encodeURIComponent(chainId)}/orders/${encodeURIComponent(orderId)}`);
  return res.ok && res.data ? (res.data.order || res.data) : null;
}

/* ---------- Webhook 主流程 ---------- */

async function handlePlatformWebhook(env, request, platform) {
  const secretConfigured = platform === 'ubereats'
    ? !!(env.UBEREATS_CLIENT_SECRET || env.UBEREATS_WEBHOOK_SECRET)
    : !!(env.FOODPANDA_WEBHOOK_SECRET || env.FOODPANDA_CLIENT_SECRET);
  if (!secretConfigured) {
    return json({ ok: false, error: 'WEBHOOK_NOT_CONFIGURED', platform }, 503, env);
  }

  const raw = await request.text();
  const verified = platform === 'ubereats'
    ? await verifyUberWebhook(env, request, raw)
    : await verifyFoodpandaWebhook(env, request, raw);
  if (!verified) {
    return json({ ok: false, error: 'INVALID_SIGNATURE', platform }, 401, env);
  }

  let body;
  try { body = JSON.parse(raw || '{}'); } catch (e) {
    return json({ ok: false, error: 'INVALID_JSON' }, 400, env);
  }

  try {
    return platform === 'ubereats'
      ? await handleUberEvent(env, body)
      : await handleFoodpandaEvent(env, body);
  } catch (e) {
    return json({ ok: false, error: 'PROCESSING_FAILED', message: e.message }, 500, env);
  }
}

async function handleUberEvent(env, body) {
  const eventType = String(body.event_type || body.meta?.event_type || '');
  if (eventType && !eventType.startsWith('orders.')) {
    // store.status.changed、store.provisioned 等事件：不需建單，回 200 讓 Uber 停止重送
    return json({ ok: true, platform: 'ubereats', ignored: eventType }, 200, env);
  }

  const storeId = String(body.meta?.user_id || body.store_id || '');
  if (env.UBEREATS_STORE_ID && storeId && storeId !== env.UBEREATS_STORE_ID) {
    return json({ ok: true, platform: 'ubereats', ignored: 'OTHER_STORE', storeId }, 200, env);
  }

  const orderId = String(body.resource_id || body.meta?.resource_id || body.order_id || '');
  if (!orderId) return json({ ok: false, error: 'MISSING_ORDER_ID' }, 400, env);

  const appId = env.APP_ID || APP_ID_DEFAULT;
  const docId = platformDocId('ubereats', orderId);
  const existing = await fsGetOrder(env, docId);

  if (/cancel|failure/i.test(eventType)) {
    if (existing) {
      await fsPatchOrder(env, appId, docId, {
        status: 'cancelled',
        cancelReason: '平台取消（UberEats）'
      });
    }
    return json({ ok: true, platform: 'ubereats', cancelled: orderId }, 200, env);
  }

  if (existing) {
    return json({ ok: true, platform: 'ubereats', duplicate: true, orderId, documentId: docId }, 200, env);
  }

  const details = await fetchUberOrder(env, orderId, body.resource_href);
  if (!details) {
    // 取不到明細（憑證過期／權限不足）→ 回 502 讓 Uber 重送，避免寫入 0 元的假單
    return json({
      ok: false,
      error: 'ORDER_FETCH_FAILED',
      orderId,
      hint: '請確認 UBEREATS_CLIENT_ID / UBEREATS_CLIENT_SECRET 有效，且 App 已被門市授權'
    }, 502, env);
  }

  const order = normalizeUberOrder(details, orderId);
  await fsCreateOrderWithId(env, appId, docId, order);

  let accepted = null;
  if ((env.UBEREATS_AUTO_ACCEPT || 'true') !== 'false') {
    const res = await acceptUberOrder(env, orderId);
    accepted = res.ok;
    if (!res.ok) {
      try {
        await fsPatchOrder(env, appId, docId, {
          platformAcceptError: `HTTP ${res.status} ${String(res.data?.message || res.data?.error || '').slice(0, 160)}`.trim()
        });
      } catch (e) { /* 記錄失敗不影響回覆 */ }
    }
  }

  return json({
    ok: true,
    platform: 'ubereats',
    orderNumber: order.orderNumber,
    externalOrderId: order.externalOrderId,
    documentId: docId,
    itemCount: order.items.length,
    accepted
  }, 200, env);
}

async function handleFoodpandaEvent(env, body) {
  const payload = body.order || body.data || body;
  const status = String(payload.status || body.status || body.event_type || '').toUpperCase();
  const orderId = String(payload.order_id || payload.id || body.order_id || '');
  if (!orderId) return json({ ok: false, error: 'MISSING_ORDER_ID' }, 400, env);

  const appId = env.APP_ID || APP_ID_DEFAULT;
  const docId = platformDocId('foodpanda', orderId);
  const existing = await fsGetOrder(env, docId);

  if (status === 'CANCELLED') {
    if (existing) {
      await fsPatchOrder(env, appId, docId, {
        status: 'cancelled',
        cancelReason: '平台取消（foodpanda）'
      });
    }
    return json({ ok: true, platform: 'foodpanda', cancelled: orderId }, 200, env);
  }

  if (existing) {
    return json({ ok: true, platform: 'foodpanda', duplicate: true, orderId, documentId: docId }, 200, env);
  }

  // 只在新單（RECEIVED / 未帶狀態）時建單；READY_FOR_PICKUP、DISPATCHED 等狀態更新不重複建單
  if (status && status !== 'RECEIVED' && status !== 'UPDATE_CART') {
    return json({ ok: true, platform: 'foodpanda', ignored: status }, 200, env);
  }

  let order = normalizeFoodpandaOrder(payload, orderId);
  if (!order.items.length) {
    const details = await fetchFoodpandaOrder(env, orderId).catch(() => null);
    if (details) order = normalizeFoodpandaOrder(details, orderId);
  }

  await fsCreateOrderWithId(env, appId, docId, order);
  return json({
    ok: true,
    platform: 'foodpanda',
    orderNumber: order.orderNumber,
    externalOrderId: order.externalOrderId,
    documentId: docId,
    itemCount: order.items.length,
    totalPrice: order.totalPrice
  }, 200, env);
}

/* ============================ 外送平台開關 ============================ */

async function setPlatformStatus(env, platform, open) {
  if (platform === 'ubereats') {
    if (!env.UBEREATS_STORE_ID) {
      return { platform, ok: false, error: 'UBEREATS_NOT_CONFIGURED', message: 'UberEats Store ID 尚未設定' };
    }
    const id = encodeURIComponent(env.UBEREATS_STORE_ID);
    const status = open ? 'ONLINE' : 'PAUSED';
    try {
      const v2 = await uberApi(env, 'PUT', `/v2/eats/stores/${id}/status`, { status });
      if (v2.ok) return { platform, ok: true, status, api: 'v2' };
      if (v2.status === 404 || v2.status === 405) {
        const v1 = await uberApi(env, 'POST', `/v1/eats/stores/${id}/status`, { status });
        if (v1.ok) return { platform, ok: true, status, api: 'v1' };
        return {
          platform, ok: false, error: 'UBEREATS_API_ERROR',
          message: `HTTP ${v1.status} ${String(v1.data?.message || v1.data?.error || '').slice(0, 120)}`
        };
      }
      return {
        platform, ok: false, error: 'UBEREATS_API_ERROR',
        message: `HTTP ${v2.status} ${String(v2.data?.message || v2.data?.error || '').slice(0, 120)}`
      };
    } catch (e) {
      return { platform, ok: false, error: 'UBEREATS_NETWORK', message: e.message };
    }
  }

  if (platform === 'foodpanda') {
    // 訂單 API 沒有「開關店」端點；開關店要從 Partner Portal 操作（本 Worker 尚未接 Outlet API）
    return {
      platform, ok: false, error: 'FOODPANDA_STATUS_NOT_SUPPORTED',
      message: 'foodpanda 的開關店請用 Partner Portal；本 Worker 只處理訂單，不代送開關店'
    };
  }

  return { platform, ok: false, error: 'UNKNOWN_PLATFORM' };
}

/* ============================ 健康檢查 ============================ */

function integrationStatus(env) {
  const has = (...keys) => keys.every(k => !!env[k]);
  const uberAuth = (env.UBEREATS_CLIENT_ID && env.UBEREATS_CLIENT_SECRET)
    ? 'oauth'
    : (env.UBEREATS_ACCESS_TOKEN ? 'static_token' : 'none');
  const fpAuth = (env.FOODPANDA_CLIENT_ID && env.FOODPANDA_CLIENT_SECRET)
    ? 'oauth'
    : (env.FOODPANDA_ACCESS_TOKEN ? 'static_token' : 'none');
  return {
    ecpay: has('ECPAY_MERCHANT_ID', 'ECPAY_HASH_KEY', 'ECPAY_HASH_IV'),
    newebpay: has('NEWEBPAY_MERCHANT_ID', 'NEWEBPAY_HASH_KEY', 'NEWEBPAY_HASH_IV'),
    linepay: has('LINEPAY_CHANNEL_ID', 'LINEPAY_CHANNEL_SECRET'),
    ubereats: !!env.UBEREATS_STORE_ID && uberAuth !== 'none',
    ubereatsAuth: uberAuth,
    ubereatsWebhook: !!(env.UBEREATS_CLIENT_SECRET || env.UBEREATS_WEBHOOK_SECRET),
    foodpanda: !!env.FOODPANDA_VENDOR_ID && fpAuth !== 'none',
    foodpandaAuth: fpAuth,
    foodpandaWebhook: !!(env.FOODPANDA_WEBHOOK_SECRET || env.FOODPANDA_CLIENT_SECRET),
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
        const ready = Object.values(s).filter(v => v === true).length;
        return json({
          ok: true,
          service: 'xinyue-integration-worker',
          version: 2,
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
