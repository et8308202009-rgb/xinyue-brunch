/**
 * 創峰 LINE 取餐通知 Worker
 *
 * 功能：
 *   POST /line/webhook?store=<storeId>   LINE Messaging API Webhook（客人傳訂單編號 → 綁定）
 *   POST /notify                         店家後台按「通知取餐」→ 推播給已綁定的客人
 *   POST /admin/keys                     設定某店的 Channel Token / Secret / 通知金鑰
 *   GET  /health                         健康檢查
 *
 * 環境變數：
 *   ADMIN_TOKEN   設定金鑰用的管理員 token（wrangler secret put ADMIN_TOKEN）
 *   LINE_KV       KV namespace（wrangler.toml 綁定）
 *
 * 設計原則：每間店用自己的 LINE 官方帳號，推播費由店家負擔。
 */

const KV = (env) => env.LINE_KV;

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, x-store-key, x-admin-token',
  'access-control-max-age': '86400'
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...CORS_HEADERS }
  });
}

async function hmacBase64(secret, body) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// 客人可以只輸入「123」，也接受 #123、訂單123、取餐號 123、全形數字
function extractOrderNumber(text) {
  const normalized = String(text || '')
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/\s+/g, ' ')
    .trim();
  const m = normalized.match(/^(?:#|訂單|取餐|取餐號|編號|號碼)?[\s:：#]*([Ww]?\d{1,6})$/);
  if (!m) return null;
  const raw = m[1].toUpperCase();
  return raw.startsWith('W') ? raw : String(parseInt(raw, 10));
}

async function lineApi(token, path, payload) {
  const res = await fetch('https://api.line.me' + path, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method === 'GET' && path === '/health') {
      return json({ ok: true, service: 'line-pickup-notify' });
    }

    // ---- 店家設定 ----
    if (request.method === 'POST' && path === '/admin/keys') {
      const admin = request.headers.get('x-admin-token') || '';
      if (!env.ADMIN_TOKEN || !constantTimeEqual(admin, env.ADMIN_TOKEN)) {
        return json({ ok: false, error: 'UNAUTHORIZED' }, 401);
      }
      const body = await request.json().catch(() => null);
      if (!body || !body.storeId || !body.channelToken || !body.channelSecret || !body.storeKey) {
        return json({ ok: false, error: 'storeId / channelToken / channelSecret / storeKey 皆必填' }, 400);
      }
      await KV(env).put(`cfg:${body.storeId}`, JSON.stringify({
        channelToken: body.channelToken,
        channelSecret: body.channelSecret,
        storeKey: body.storeKey
      }));
      return json({ ok: true });
    }

    // ---- LINE Webhook（客人傳訂單編號完成綁定）----
    if (request.method === 'POST' && path === '/line/webhook') {
      const storeId = url.searchParams.get('store') || '';
      const rawCfg = await KV(env).get(`cfg:${storeId}`);
      if (!rawCfg) return json({ ok: false, error: 'STORE_NOT_CONFIGURED' }, 404);
      const cfg = JSON.parse(rawCfg);

      const body = await request.text();
      const signature = request.headers.get('x-line-signature') || '';
      const expected = await hmacBase64(cfg.channelSecret, body);
      if (!constantTimeEqual(signature, expected)) return json({ ok: false, error: 'BAD_SIGNATURE' }, 401);

      const data = JSON.parse(body || '{}');

      // 可選：把原始 webhook 轉發給既有服務（例如 Make.com），新舊並存
      if (env.FORWARD_WEBHOOK_URL) {
        ctx.waitUntil(fetch(env.FORWARD_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-line-signature': signature },
          body
        }).catch(() => {}));
      }

      for (const event of data.events || []) {
        if (event.type !== 'message' || event.message?.type !== 'text') continue;
        const orderNumber = extractOrderNumber(event.message.text);
        if (!orderNumber) continue;
        await KV(env).put(`bind:${storeId}:${orderNumber}`, event.source.userId, { expirationTtl: 60 * 60 * 24 * 7 });
        await lineApi(cfg.channelToken, '/v2/bot/message/reply', {
          replyToken: event.replyToken,
          messages: [{
            type: 'text',
            text: `✅ 已綁定取餐編號 ${orderNumber}\n餐點做好時，店家會用 LINE 通知你取餐。`
          }]
        });
      }
      return json({ ok: true });
    }

    // ---- 店家後台按「通知取餐」----
    if (request.method === 'POST' && path === '/notify') {
      const body = await request.json().catch(() => null);
      if (!body || !body.storeId || !body.orderNumber || !body.message) {
        return json({ ok: false, error: 'storeId / orderNumber / message 皆必填' }, 400);
      }
      const rawCfg = await KV(env).get(`cfg:${body.storeId}`);
      if (!rawCfg) return json({ ok: false, error: 'STORE_NOT_CONFIGURED' }, 404);
      const cfg = JSON.parse(rawCfg);

      const key = request.headers.get('x-store-key') || '';
      if (!constantTimeEqual(key, cfg.storeKey)) return json({ ok: false, error: 'UNAUTHORIZED' }, 401);

      const userId = await KV(env).get(`bind:${body.storeId}:${body.orderNumber}`);
      if (!userId) return json({ ok: false, error: '客人尚未綁定 LINE（請客人加好友並回傳訂單編號）' }, 409);

      const result = await lineApi(cfg.channelToken, '/v2/bot/message/push', {
        to: userId,
        messages: [{ type: 'text', text: String(body.message).slice(0, 4900) }]
      });
      if (!result.ok) {
        return json({ ok: false, error: `LINE 推播失敗（${result.status}）`, detail: result.text.slice(0, 300) }, 502);
      }
      return json({ ok: true });
    }

    return json({ ok: false, error: 'NOT_FOUND' }, 404);
  }
};
