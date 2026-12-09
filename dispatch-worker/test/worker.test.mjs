/**
 * 派車 Worker 測試（不連外網）
 *
 * 跑法：cd dispatch-worker; node test/worker.test.mjs
 *
 * 驗證重點：
 *   1. Uber Direct 走現行 /v1/customers/{customer_id}/... 端點
 *   2. 台幣金額不再被除以 100（fee 7500 = NT$75，不是 NT$0.75）
 *   3. manifest.total_value 以台幣最小單位送出（NT$250 → 250，不是 25000）
 *   4. /webhook/uberdirect 的 x-uber-signature 驗簽與貨態回寫
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../worker.js', import.meta.url), 'utf8');
const worker = (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).default;

const jsonRes = (status, obj) => new Response(JSON.stringify(obj), {
  status,
  headers: { 'Content-Type': 'application/json' }
});

const hmacHex = (secret, msg) => createHmac('sha256', secret).update(msg, 'utf8').digest('hex');

const ENV = {
  FIREBASE_API_KEY: 'fake-key',
  APP_ID: 'app',
  PROJECT_ID: 'proj',
  UBER_CUSTOMER_ID: 'cus_123',
  UBER_CLIENT_ID: 'uber-client',
  UBER_CLIENT_SECRET: 'uber-secret',
  UBER_WEBHOOK_SIGNING_KEY: 'whsec_test',
  CURRENCY: 'TWD'
};

function newState() {
  return { calls: [], patched: [] };
}

function makeFetch(state) {
  return async (input, init = {}) => {
    const u = new URL(String(input));
    const method = String(init.method || 'GET').toUpperCase();
    const body = String(init.body || '');
    state.calls.push({ host: u.hostname, path: u.pathname, method, body });

    if (u.hostname === 'nominatim.openstreetmap.org') {
      return jsonRes(200, [{ lat: '25.0330', lon: '121.5654', display_name: '台北市信義區' }]);
    }
    if (u.hostname === 'auth.uber.com') {
      assert.match(body, /scope=eats\.deliveries/);
      return jsonRes(200, { access_token: 'uber-token', expires_in: 2592000 });
    }
    if (u.hostname === 'api.uber.com') {
      if (u.pathname.endsWith('/delivery_quotes')) {
        return jsonRes(200, {
          kind: 'delivery_quote', id: 'dqt_1', fee: 75, currency: 'twd',
          pickup_duration: 12, duration: 35, expires: '2026-12-09T07:30:00Z'
        });
      }
      if (u.pathname.endsWith('/deliveries')) {
        return jsonRes(200, {
          id: 'del_1', status: 'pending', fee: 75, currency: 'twd',
          tracking_url: 'https://track.example/del_1', live_mode: false
        });
      }
      if (method === 'GET' && u.pathname.includes('/deliveries/')) {
        return jsonRes(200, {
          id: 'del_1', status: 'dropoff',
          courier: { name: '王小明', public_phone_info: { phone_number: '+886900000000', pin_code: '1234' } },
          fee: 75, currency: 'twd', tracking_url: 'https://track.example/del_1'
        });
      }
    }
    if (u.hostname === 'identitytoolkit.googleapis.com') {
      return jsonRes(200, { idToken: 'fake-id-token', expiresIn: '3600' });
    }
    if (u.hostname === 'firestore.googleapis.com') {
      if (method === 'PATCH') {
        state.patched.push({ path: u.pathname, body: JSON.parse(body) });
        return jsonRes(200, {});
      }
      return jsonRes(200, {});
    }
    return jsonRes(404, { error: { message: `unexpected ${u.hostname}${u.pathname}` } });
  };
}

async function withFetch(state, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = makeFetch(state);
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

const dispatchBody = {
  storeId: 'xinyue-brunch',
  orderId: 'ORDER123',
  provider: 'uberdirect',
  pickup: { name: '昕悅', phone: '0223456789', address: '台北市信義區松仁路 100 號' },
  dropoff: { name: '張小姐', phone: '0912345678', address: '台北市大安區復興南路 1 段 2 號' },
  note: '餐點',
  total: 250
};

test('/health 回報 3.1 與 Uber Direct webhook 狀態', async () => {
  const state = newState();
  await withFetch(state, async () => {
    const res = await worker.fetch(new Request('https://w.example.com/health'), ENV);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.version, 3.1);
    assert.equal(data.providers.uberDirect, true);
    assert.equal(data.uberDirectWebhook, true);
    assert.equal(data.currency, 'TWD');
  });
});

test('Uber Direct 派車：現行端點＋台幣金額正確', async () => {
  const state = newState();
  await withFetch(state, async () => {
    const res = await worker.fetch(new Request('https://w.example.com/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dispatchBody)
    }), ENV);
    const data = await res.json();

    assert.equal(res.status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.orderRef, 'del_1');
    assert.equal(data.price, 75, 'fee 7500（twd 最小單位＝1 元）應為 75，不是 0.75');
    assert.equal(data.currency, 'TWD');
  });

  const quoteCall = state.calls.find(c => c.path === '/v1/customers/cus_123/delivery_quotes');
  assert.ok(quoteCall, '必須打 /v1/customers/{customer_id}/delivery_quotes');
  const quoteBody = JSON.parse(quoteCall.body);
  assert.equal(quoteBody.pickup_address, dispatchBody.pickup.address);
  assert.ok(typeof quoteBody.pickup_latitude === 'number', '應帶經緯度提高定位準確度');

  const deliveryCall = state.calls.find(c => c.path === '/v1/customers/cus_123/deliveries');
  assert.ok(deliveryCall, '必須打 /v1/customers/{customer_id}/deliveries');
  const deliveryBody = JSON.parse(deliveryCall.body);
  assert.equal(deliveryBody.quote_id, 'dqt_1');
  assert.equal(deliveryBody.manifest.total_value, 250, 'NT$250 應送 250（台幣沒有小數）');
  assert.equal(deliveryBody.manifest.reference, 'ORDER123');
  assert.equal(state.calls.some(c => c.path.includes('/eats/')), false, '不可再打舊的 /eats/ 路徑');
});

test('Uber Direct 詢價：只回報價、不建單', async () => {
  const state = newState();
  await withFetch(state, async () => {
    const res = await worker.fetch(new Request('https://w.example.com/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dispatchBody)
    }), ENV);
    const data = await res.json();
    assert.equal(data.action, 'quote');
    assert.equal(data.price, 75);
    assert.equal(data.quotationId, 'dqt_1');
  });
  assert.equal(state.calls.some(c => c.path.endsWith('/deliveries')), false);
});

test('台幣單位可用 UBER_CURRENCY_SCALE=100 覆寫（若 Uber 實際回傳分）', async () => {
  const state = newState();
  const original = globalThis.fetch;
  globalThis.fetch = makeFetch(state);
  try {
    const env = { ...ENV, UBER_CURRENCY_SCALE: '100' };
    // 把回傳改成「分」：75 元 → 7500
    const inner = globalThis.fetch;
    globalThis.fetch = async (input, init = {}) => {
      const u = new URL(String(input));
      if (u.hostname === 'api.uber.com' && u.pathname.endsWith('/delivery_quotes')) {
        return jsonRes(200, {
          kind: 'delivery_quote', id: 'dqt_1', fee: 7500, currency: 'twd',
          pickup_duration: 12, duration: 35, expires: '2026-12-09T07:30:00Z'
        });
      }
      if (u.hostname === 'api.uber.com' && u.pathname.endsWith('/deliveries')) {
        state.calls.push({ host: u.hostname, path: u.pathname, method: 'POST', body: String(init.body || '') });
        return jsonRes(200, {
          id: 'del_1', status: 'pending', fee: 7500, currency: 'twd',
          tracking_url: 'https://track.example/del_1', live_mode: false
        });
      }
      return inner(input, init);
    };
    const res = await worker.fetch(new Request('https://w.example.com/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dispatchBody)
    }), env);
    const data = await res.json();
    assert.equal(data.price, 75);
    assert.equal(data.feeRaw, 7500);
    assert.equal(data.feeScale, 100);
    const deliveryCall = state.calls.find(c => c.path === '/v1/customers/cus_123/deliveries');
    assert.equal(JSON.parse(deliveryCall.body).manifest.total_value, 25000, 'scale=100 時總價也要同步換算');
  } finally {
    globalThis.fetch = original;
  }
});

test('查貨態：走 customers 路徑並回傳司機資訊', async () => {
  const state = newState();
  await withFetch(state, async () => {
    const res = await worker.fetch(new Request('https://w.example.com/track?provider=uberdirect&ref=del_1'), ENV);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.status, 'dropoff');
    assert.equal(data.courierPhone, '+886900000000');
    assert.equal(data.courierPin, '1234');
    assert.equal(data.fee, 75);
  });
  assert.ok(state.calls.some(c => c.path === '/v1/customers/cus_123/deliveries/del_1'));
});

test('Uber Direct webhook：簽章錯誤 401、正確則回寫貨態', async () => {
  const state = newState();
  const payload = JSON.stringify({
    kind: 'event.delivery_status',
    delivery_id: 'del_1',
    status: 'pickup_complete',
    courier: { name: '王小明', phone: '+886900000000' }
  });

  await withFetch(state, async () => {
    const bad = await worker.fetch(new Request('https://w.example.com/webhook/uberdirect', {
      method: 'POST',
      headers: { 'x-uber-signature': 'deadbeef' },
      body: payload
    }), ENV);
    assert.equal(bad.status, 401);

    const good = await worker.fetch(new Request('https://w.example.com/webhook/uberdirect', {
      method: 'POST',
      headers: { 'x-uber-signature': hmacHex(ENV.UBER_WEBHOOK_SIGNING_KEY, payload) },
      body: payload
    }), ENV);
    const data = await good.json();
    assert.equal(good.status, 200);
    assert.equal(data.updatedOrder, null, '來源沒帶訂單 ID 時，沒有 KV 對照就只回 200');
  });
});

test('Uber Direct webhook：manifest.reference 對得回訂單就更新 Firebase', async () => {
  const state = newState();
  const payload = JSON.stringify({
    kind: 'event.delivery_status',
    delivery_id: 'del_1',
    status: 'delivered',
    manifest: { reference: 'ORDER123' },
    courier: { name: '王小明' }
  });

  await withFetch(state, async () => {
    const res = await worker.fetch(new Request('https://w.example.com/webhook/uberdirect', {
      method: 'POST',
      headers: { 'x-uber-signature': hmacHex(ENV.UBER_WEBHOOK_SIGNING_KEY, payload) },
      body: payload
    }), ENV);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.updatedOrder, 'ORDER123');
  });

  assert.equal(state.patched.length, 1);
  const fields = state.patched[0].body.fields;
  assert.equal(fields.courierStatus.stringValue, 'delivered');
  assert.equal(fields.courierRef.stringValue, 'del_1');
  assert.match(fields.courierInfo.stringValue, /Uber Direct delivered/);
});

test('沒設 webhook signing key → 503 並提示去哪裡拿', async () => {
  const state = newState();
  await withFetch(state, async () => {
    const res = await worker.fetch(new Request('https://w.example.com/webhook/uberdirect', {
      method: 'POST',
      headers: { 'x-uber-signature': 'x' },
      body: '{}'
    }), { ...ENV, UBER_WEBHOOK_SIGNING_KEY: '' });
    const data = await res.json();
    assert.equal(res.status, 503);
    assert.equal(data.error, 'WEBHOOK_NOT_CONFIGURED');
  });
});
