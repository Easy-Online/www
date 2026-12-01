import test from "node:test";
import assert from "node:assert/strict";
import { EventStore } from "../src/store.mjs";
import { createApp } from "../src/app.mjs";

function config() {
  return {
    basePath: "/api/easy-connect",
    allowedOrigins: [],
    apiKey: "service-key",
    operatorToken: "operator-key",
    shopify: { webhookSecret:"secret", apiVersion:"2026-10", shopDomain:"", accessToken:"" },
    microsoft: { tenantId:"", clientId:"", clientSecret:"", d365EnvironmentUrl:"", bcEnvironment:"Production", bcCompanyId:"" }
  };
}

function event() {
  return {
    id:"gid://shopify/Customer/42",
    provider:"shopify",
    topic:"customers/create",
    entity:"Customer",
    route:"Shopify → Easy CRM",
    status:"pending",
    shopDomain:"example.myshopify.com",
    webhookId:"wh-control",
    eventId:"evt-control",
    updated:"2026-12-01T12:00:00.000Z",
    summary:{ firstName:"Ada", lastName:"Lovelace", email:"ada@example.test" }
  };
}

function request(path, { method="GET", token="", body } = {}) {
  const headers = { accept:"application/json" };
  if (token) headers.authorization = "Bearer " + token;
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request("http://localhost/api/easy-connect" + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

test("control plane requires the independent operator token", async () => {
  const store = new EventStore();
  await store.addEvent(event(), "wh-control");
  const app = createApp({ config:config(), store });

  const denied = await app(request("/control-plane", { token:"service-key" }));
  assert.equal(denied.status, 401);

  const allowed = await app(request("/control-plane", { token:"operator-key" }));
  assert.equal(allowed.status, 200);
  const body = await allowed.json();
  assert.equal(body.counts.mappings, 1);
  assert.equal(body.counts.unresolved, 1);
});

test("operator can approve and clear a cross-system mapping", async () => {
  const store = new EventStore();
  await store.addEvent(event(), "wh-control");
  const snapshot = await store.controlPlaneSnapshot();
  const mapping = snapshot.mappings[0];
  const app = createApp({ config:config(), store });

  const approved = await app(request("/control-plane/mappings", {
    method:"POST",
    token:"operator-key",
    body:{
      id:mapping.id,
      partitionKey:mapping.partitionKey,
      provider:"dynamics365",
      target:{ id:"00000000-0000-0000-0000-000000000042" }
    }
  }));
  assert.equal(approved.status, 200);
  let body = await approved.json();
  assert.equal(body.mapping.targets.dynamics365.id, "00000000-0000-0000-0000-000000000042");
  assert.equal(body.mapping.approvals.dynamics365.status, "approved");

  const cleared = await app(request("/control-plane/mappings", {
    method:"POST",
    token:"operator-key",
    body:{
      id:mapping.id,
      partitionKey:mapping.partitionKey,
      provider:"dynamics365",
      target:null
    }
  }));
  assert.equal(cleared.status, 200);
  body = await cleared.json();
  assert.equal(body.mapping.targets.dynamics365, null);
  assert.equal(body.mapping.approvals.dynamics365.status, "cleared");
});

test("control plane surfaces failed state and accepts retry request", async () => {
  const store = new EventStore();
  await store.addEvent(event(), "wh-control");
  await store.transaction(state => {
    state.events[0].status = "failed";
    state.events[0].error = { name:"TestError", message:"simulated failure" };
    return state;
  });

  const app = createApp({ config:config(), store });
  const before = await app(request("/control-plane", { token:"operator-key" }));
  const snapshot = await before.json();
  assert.equal(snapshot.counts.failed, 1);
  assert.equal(snapshot.exceptions.length, 1);

  const retry = await app(request("/control-plane/retry", {
    method:"POST",
    token:"operator-key",
    body:{ id:snapshot.exceptions[0].id, partitionKey:snapshot.exceptions[0].partitionKey }
  }));
  assert.equal(retry.status, 202);
  const result = await retry.json();
  assert.equal(result.accepted, true);
  assert.equal(result.queued, false);
  assert.equal(result.event.status, "pending");
});

test("operator token can perform protected operational reads without exposing service key", async () => {
  const store = new EventStore();
  const app = createApp({ config:config(), store });
  const response = await app(request("/sync/status", { token:"operator-key" }));
  assert.equal(response.status, 200);
});
