/**
 * 整合 Worker 測試（不需部署、不連外網）
 *
 * 跑法：cd integration-worker; node --test
 *
 * 用假的 fetch 攔截所有對外請求，驗證：
 *   1. /health 版本與狀態
 *   2. Uber webhook：X-Uber-Signature 驗簽、取單、自動接單、重複推播不重複建單
 *   3. foodpanda webhook：官方 HMAC 測試向量、RECEIVED 建單、重複推播
 *   4. 驗簽失敗一律 401
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const sourceUrl = new URL('../worker.js', import.meta.url);
const source = await readFile(sourceUrl, 'utf8');
const worker = (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).default;

/* ------------------------------ 測試工具 ------------------------------ */

const jsonRes = (status, obj) => new Response(JSON.stringify(obj), {
  status,
  headers: { 'Content-Type': 'application/json' }
});

const hmacHex = (secret, msg) => createHmac('sha256', secret).update(msg, 'utf8').digest('hex');

const docIdFromUrl = (u) => decodeURIComponent(u.pathname.split('/').pop());

const UBER_ORDER = {
  id: 'order-abc-123',
  display_id: '8899',
  type: 'DELIVERY',
  store: { id: 'store-1', name: '昕悅早午餐' },
  eater: { first_name: '小明', last_name: '王', phone: '+886900000000' },
  cart: {
    items: [
      {
        title: '豬肉堡',
        quantity: 2,
        price: { unit_price: { amount: 65, currency_code: 'TWD' } },
        selected_modifier_groups: [
          { title: '加料', selected_items: [{ title: '加蛋' }, { title: '起司' }] }
        ]
      },
      { title: '大冰奶', quantity: 1, price: { unit_price: { amount: 30, currency_code: 'TWD' } } }
    ],
    special_instructions: '不要番茄醬'
  },
  payment: { charges: { total: { amount: 160, currency_code: 'TWD' } } },
  delivery: { location: { address: '台北市信義區某路 1 號' } }
};

function makeFetch(state) {
  return async (input, init = {}) => {
    const u = new URL(String(input));
    const method = String(init.method || 'GET').toUpperCase();
    state.calls.push({ url: u.toString(), path: u.pathname, method, body: String(init.body || '') });

    if (u.hostname === 'identitytoolkit.googleapis.com') {
      return jsonRes(200, { idToken: 'fake-id-token', expiresIn: '3600' });
    }

    if (u.hostname === 'login.uber.com') {
      if (u.pathname === '/oauth/v2/token') {
        state.uberTokenRequests += 1;
        assert.match(String(init.body || ''), /grant_type=client_credentials/);
        return jsonRes(200, { access_token: 'uber-access-token', expires_in: 2592000 });
      }
    }

    if (u.hostname === 'api.uber.com') {
      if (method === 'GET' && /\/v[12]\/eats\/order\//.test(u.pathname)) {
        if (state.uberOrderFails) return jsonRes(500, { error: { message: 'boom' } });
        return jsonRes(200, { order: state.uberOrder });
      }
      if (u.pathname.includes('accept_pos_order')) {
        state.accepted.push(u.pathname);
        return jsonRes(200, { status: 'ok' });
      }
      if (u.pathname.includes('/status')) {
        state.storeStatusCalls.push({ method, path: u.pathname, body: String(init.body || '') });
        return jsonRes(200, { status: 'ONLINE' });
      }
    }

    if (u.hostname === 'foodpanda.partner.deliveryhero.io') {
      if (u.pathname === '/v2/oauth/token') {
        state.fpTokenRequests += 1;
        return jsonRes(200, { access_token: 'fp-access-token', expires_in: 7200 });
      }
      if (method === 'GET' && u.pathname.includes('/orders/')) {
        return jsonRes(200, { order: state.fpOrder });
      }
    }

    if (u.hostname === 'firestore.googleapis.com') {
      if (method === 'GET') {
        const id = docIdFromUrl(u);
        return state.docs.has(id) ? jsonRes(200, { name: id }) : jsonRes(404, { error: { message: 'not found' } });
      }
      if (method === 'POST') {
        const id = u.searchParams.get('documentId') || docIdFromUrl(u);
        state.docs.add(id);
        state.created.push({ id, body: JSON.parse(String(init.body || '{}')) });
        return jsonRes(200, { name: `projects/p/databases/(default)/documents/artifacts/app/public/data/orders/${id}` });
      }
      if (method === 'PATCH') {
        state.patched.push({ id: docIdFromUrl(u), body: JSON.parse(String(init.body || '{}')) });
        return jsonRes(200, {});
      }
    }

    return jsonRes(404, { error: { message: `unexpected ${u.hostname}${u.pathname}` } });
  };
}

function newState() {
  return {
    calls: [], created: [], patched: [], accepted: [], storeStatusCalls: [],
    docs: new Set(), uberTokenRequests: 0, fpTokenRequests: 0,
    uberOrder: UBER_ORDER,
    fpOrder: {
      order_id: 'fp-order-1',
      display_id: '5544',
      status: 'RECEIVED',
      customer: { name: '阿華', phone: '0912345678' },
      delivery: { address: '新北市板橋區某街 2 號' },
      items: [
        { name: '蛋餅', quantity: 2, pricing: { unit_price: 35 } },
        { name: '豆漿', quantity: 1, pricing: { unit_price: 20 } }
      ],
      total: 90
    }
  };
}

const ENV = {
  FIREBASE_API_KEY: 'fake-firebase-key',
  APP_ID: 'app',
  PROJECT_ID: 'proj',
  UBEREATS_STORE_ID: 'store-1',
  UBEREATS_CLIENT_ID: 'uber-client-id',
  UBEREATS_CLIENT_SECRET: 'uber-client-secret',
  UBEREATS_AUTO_ACCEPT: 'true',
  FOODPANDA_VENDOR_ID: 'vendor-1',
  FOODPANDA_CLIENT_ID: 'fp-client-id',
  FOODPANDA_CLIENT_SECRET: 'fp-client-secret',
  FOODPANDA_WEBHOOK_SECRET: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY'
};

async function withFetch(state, fn) {
  const original = globalThis.fetch;
  globalThis.fetch = makeFetch(state);
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

const webhookRequest = (path, body, headers = {}) => new Request(`https://worker.example.com${path}`, {
  method: 'POST',
  headers,
  body
});

/* ------------------------------ 測試 ------------------------------ */

test('/health 回報 version 2 與各平台認證方式', async () => {
  const state = newState();
  await withFetch(state, async () => {
    const res = await worker.fetch(new Request('https://worker.example.com/health'), ENV);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.version, 2);
    assert.equal(data.integrations.ubereats, true);
    assert.equal(data.integrations.ubereatsAuth, 'oauth');
    assert.equal(data.integrations.foodpandaAuth, 'oauth');
    assert.equal(data.integrations.firestore, true);
  });
});

test('Uber 訂單：驗簽通過 → 取單 → 建單 → 自動接單', async () => {
  const state = newState();
  const body = JSON.stringify({
    event_type: 'orders.notification',
    resource_id: 'order-abc-123',
    resource_href: 'https://api.uber.com/v2/eats/order/order-abc-123',
    meta: { user_id: 'store-1', resource_id: 'order-abc-123' }
  });
  const signature = hmacHex(ENV.UBEREATS_CLIENT_SECRET, body);

  await withFetch(state, async () => {
    const res = await worker.fetch(
      webhookRequest('/webhook/ubereats', body, { 'X-Uber-Signature': signature }),
      ENV
    );
    const data = await res.json();

    assert.equal(res.status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.orderNumber, '8899');
    assert.equal(data.itemCount, 2);
    assert.equal(data.accepted, true);
    assert.equal(data.documentId, 'ue_order-abc-123');
  });

  assert.equal(state.uberTokenRequests, 1, '應該用 client_id/secret 換一次 token');
  assert.deepEqual(state.accepted, ['/v2/eats/orders/order-abc-123/accept_pos_order']);
  assert.equal(
    state.calls.filter(c => c.url.includes('login.uber.com')).length,
    1,
    '取單與接單共用同一個 token（不可每次呼叫都重換）'
  );

  const doc = state.created[0];
  assert.equal(doc.id, 'ue_order-abc-123');
  const fields = doc.body.fields;
  assert.equal(fields.orderNumber.stringValue, '8899');
  assert.equal(fields.totalPrice.integerValue, '160');
  assert.equal(fields.items.arrayValue.values.length, 2);
  assert.equal(fields.items.arrayValue.values[0].mapValue.fields.name.stringValue, '豬肉堡（加蛋、起司）');
  assert.equal(fields.items.arrayValue.values[0].mapValue.fields.qty.integerValue, '2');
  assert.equal(fields.note.stringValue, '不要番茄醬');
  assert.equal(fields.deliveryAddress.stringValue, '台北市信義區某路 1 號');
  assert.equal(fields.source.stringValue, 'ubereats');
  assert.equal(fields.paymentStatus.stringValue, 'paid');
});

test('Uber 重複推播：同一張單不重複建單、不重複接單', async () => {
  const state = newState();
  const body = JSON.stringify({
    event_type: 'orders.notification',
    resource_id: 'order-abc-123',
    meta: { user_id: 'store-1' }
  });
  const signature = hmacHex(ENV.UBEREATS_CLIENT_SECRET, body);

  await withFetch(state, async () => {
    const first = await worker.fetch(webhookRequest('/webhook/ubereats', body, { 'X-Uber-Signature': signature }), ENV);
    assert.equal(first.status, 200);
    const second = await worker.fetch(webhookRequest('/webhook/ubereats', body, { 'X-Uber-Signature': signature }), ENV);
    const data = await second.json();
    assert.equal(second.status, 200);
    assert.equal(data.duplicate, true);
  });

  assert.equal(state.created.length, 1, '只建一次單');
  assert.equal(state.accepted.length, 1, '只接一次單');
});

test('Uber 簽章錯誤 → 401，且完全不碰 Firestore', async () => {
  const state = newState();
  const body = JSON.stringify({ event_type: 'orders.notification', resource_id: 'x' });

  await withFetch(state, async () => {
    const res = await worker.fetch(
      webhookRequest('/webhook/ubereats', body, { 'X-Uber-Signature': 'deadbeef' }),
      ENV
    );
    const data = await res.json();
    assert.equal(res.status, 401);
    assert.equal(data.error, 'INVALID_SIGNATURE');
  });

  assert.equal(state.created.length, 0);
  assert.equal(state.calls.some(c => c.url.includes('firestore')), false);
});

test('foodpanda 官方 HMAC 測試向量可通過驗簽', async () => {
  // 官方文件測試向量：secret / body / 簽章
  const body = '{"order_id":"123","status":"READY"}';
  const state = newState();

  await withFetch(state, async () => {
    const res = await worker.fetch(
      webhookRequest('/webhook/foodpanda', body, {
        'X-DH-Signature': '304ffd0a5dc5027c601585f417ce8722c5b6d0bc4ecd071e5cc6191128fb76d3'
      }),
      ENV
    );
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.ignored, 'READY', '非 RECEIVED 狀態不建單');
  });
});

test('foodpanda RECEIVED 訂單 → 建單並正確換算金額', async () => {
  const state = newState();
  const body = JSON.stringify({
    event_id: 'evt-1',
    event_type: 'order.received',
    order: state.fpOrder
  });
  const signature = hmacHex(ENV.FOODPANDA_WEBHOOK_SECRET, body);

  await withFetch(state, async () => {
    const res = await worker.fetch(
      webhookRequest('/webhook/foodpanda', body, { 'X-DH-Signature': signature }),
      ENV
    );
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.orderNumber, '5544');
    assert.equal(data.itemCount, 2);
    assert.equal(data.totalPrice, 90);
    assert.equal(data.documentId, 'fp_fp-order-1');
  });

  const fields = state.created[0].body.fields;
  assert.equal(fields.source.stringValue, 'foodpanda');
  assert.equal(fields.diningType.stringValue, 'Foodpanda 外送');
  assert.equal(fields.customerName.stringValue, '阿華');
  assert.equal(fields.items.arrayValue.values[1].mapValue.fields.name.stringValue, '豆漿');
});

test('foodpanda 簽章錯誤 → 401', async () => {
  const state = newState();
  const body = JSON.stringify({ order: { order_id: 'x', status: 'RECEIVED' } });

  await withFetch(state, async () => {
    const res = await worker.fetch(
      webhookRequest('/webhook/foodpanda', body, { 'X-DH-Signature': 'a'.repeat(64) }),
      ENV
    );
    assert.equal(res.status, 401);
  });

  assert.equal(state.created.length, 0);
});

test('foodpanda 推播沒帶品項時，會用 chain id 回頭取單', async () => {
  const state = newState();
  const body = JSON.stringify({ order_id: 'fp-order-2', status: 'RECEIVED' });
  const signature = hmacHex(ENV.FOODPANDA_WEBHOOK_SECRET, body);

  await withFetch(state, async () => {
    const res = await worker.fetch(
      webhookRequest('/webhook/foodpanda', body, { 'X-DH-Signature': signature }),
      { ...ENV, FOODPANDA_CHAIN_ID: 'chain-1' }
    );
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.itemCount, 2);
    assert.equal(data.totalPrice, 90);
  });

  assert.equal(state.fpTokenRequests, 1, 'foodpanda 也應該用 client_id/secret 換 token');
  assert.ok(state.calls.some(c => c.path === '/v2/chains/chain-1/orders/fp-order-2'));
});

test('Uber 取不到明細時回 502（讓 Uber 重送），不寫入 0 元假單', async () => {
  const state = newState();
  state.uberOrderFails = true;
  const body = JSON.stringify({ event_type: 'orders.notification', resource_id: 'order-xyz', meta: { user_id: 'store-1' } });
  const signature = hmacHex(ENV.UBEREATS_CLIENT_SECRET, body);

  await withFetch(state, async () => {
    const res = await worker.fetch(webhookRequest('/webhook/ubereats', body, { 'X-Uber-Signature': signature }), ENV);
    const data = await res.json();
    assert.equal(res.status, 502);
    assert.equal(data.error, 'ORDER_FETCH_FAILED');
  });

  assert.equal(state.created.length, 0);
  assert.equal(state.accepted.length, 0);
});
