import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createApp } from "../src/app.mjs";
import { EventStore } from "../src/store.mjs";
import { loadConfig } from "../src/config.mjs";
import { verifyShopifyHmac } from "../src/security.mjs";

function config(overrides = {}) {
  return {
    ...loadConfig({
      EASY_CONNECT_BASE_PATH: "/api/easy-connect",
      SHOPIFY_API_VERSION: "2026-10",
      SHOPIFY_WEBHOOK_SECRET: "secret",
      EASY_CONNECT_API_KEY: "test-api-key"
    }),
    ...overrides
  };
}

test("verifies Shopify webhook HMAC using raw request bytes", () => {
  const body = Buffer.from('{"id":123}');
  const signature = createHmac("sha256", "secret").update(body).digest("base64");
  assert.equal(verifyShopifyHmac(body, signature, "secret"), true);
  assert.equal(verifyShopifyHmac(body, signature + "x", "secret"), false);
});

test("rejects an invalid Shopify webhook signature", async () => {
  const app = createApp({ config: config(), store: new EventStore() });
  const request = new Request("http://localhost/api/easy-connect/webhooks/shopify/orders-create", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-shopify-hmac-sha256": "invalid",
      "x-shopify-topic": "orders/create"
    },
    body: JSON.stringify({ id: 123 })
  });
  const response = await app(request);
  assert.equal(response.status, 401);
});

test("accepts, normalises and deduplicates valid Shopify order webhooks", async () => {
  const store = new EventStore();
  const app = createApp({ config: config(), store });
  const body = JSON.stringify({
    id: 123,
    name: "#1001",
    subtotal_price: "174.00",
    total_tax: "15.00",
    total_price: "199.00",
    currency: "ZAR",
    total_shipping_price_set: { shop_money: { amount: "10.00" } }
  });
  const signature = createHmac("sha256", "secret").update(Buffer.from(body)).digest("base64");
  const headers = {
    "content-type": "application/json",
    "x-shopify-hmac-sha256": signature,
    "x-shopify-topic": "orders/create",
    "x-shopify-webhook-id": "wh-1",
    "x-shopify-event-id": "evt-1",
    "x-shopify-shop-domain": "example.myshopify.com",
    "x-shopify-api-version": "2026-10"
  };

  const first = await app(new Request("http://localhost/api/easy-connect/webhooks/shopify/orders-create", { method:"POST", headers, body }));
  assert.equal(first.status, 202);
  const second = await app(new Request("http://localhost/api/easy-connect/webhooks/shopify/orders-create", { method:"POST", headers, body }));
  assert.equal(second.status, 200);

  const status = await store.status();
  assert.equal(status.records.length, 1);
  assert.equal(status.records[0].entity, "Order");
  assert.equal(status.records[0].route, "Shopify → Easy Sales Order");
  assert.equal(status.records[0].summary.currency, "ZAR");
  assert.equal(status.records[0].summary.shipping, "10.00");
});

test("Shopify health uses the configured 2026-10 GraphQL endpoint", async () => {
  let called = "";
  const cfg = config();
  cfg.shopify.shopDomain = "example.myshopify.com";
  cfg.shopify.accessToken = "token";
  const fakeFetch = async (url, options) => {
    called = String(url);
    assert.equal(options.method, "POST");
    assert.equal(options.headers["x-shopify-access-token"], "token");
    return new Response(JSON.stringify({ data:{ shop:{ name:"Demo", myshopifyDomain:"example.myshopify.com" } } }), { status:200, headers:{"content-type":"application/json"} });
  };
  const app = createApp({ config: cfg, store: new EventStore(), fetchImpl: fakeFetch });
  const response = await app(new Request("http://localhost/api/easy-connect/health?provider=shopify", { headers:{ authorization:"Bearer test-api-key" } }));
  assert.equal(response.status, 200);
  assert.match(called, /\/admin\/api\/2026-10\/graphql\.json$/);
});

test("protected routes fail closed when credentials are missing", async () => {
  const app = createApp({ config: config(), store: new EventStore() });
  const response = await app(new Request("http://localhost/api/easy-connect/sync/status"));
  assert.equal(response.status, 401);
});

test("sync status exposes the current queue", async () => {
  const store = new EventStore();
  await store.addEvent({ id:"1", entity:"Order", route:"A", status:"pending", updated:new Date().toISOString() }, "one");
  const app = createApp({ config: config(), store });
  const response = await app(new Request("http://localhost/api/easy-connect/sync/status", { headers:{ "x-easy-connect-key":"test-api-key" } }));
  const json = await response.json();
  assert.equal(response.status, 200);
  assert.equal(json.counts.pending, 1);
  assert.equal(json.records.length, 1);
});
