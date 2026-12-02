import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.mjs";
import { EventStore } from "../src/store.mjs";
import { createRepository } from "../src/worker-runtime.mjs";
import { AzureEventStore } from "../src/azure-store.mjs";

function config() {
  return {
    basePath:"/api/easy-connect",
    allowedOrigins:[],
    apiKey:"service-key",
    operatorToken:"operator-key",
    projectionToken:"projection-key",
    projectionLeaseMinutes:15,
    projectionSessionMinutes:60,
    shopify:{ webhookSecret:"secret", apiVersion:"2026-10", shopDomain:"", accessToken:"" },
    microsoft:{ tenantId:"", clientId:"", clientSecret:"", d365EnvironmentUrl:"", bcEnvironment:"Production", bcCompanyId:"" }
  };
}

function projection() {
  return {
    id:"projection-1",
    documentType:"easyfile-projection",
    partitionKey:"link:example.myshopify.com",
    projectionType:"crm-contact",
    sourceLinkId:"link-1",
    source:{
      provider:"shopify",
      tenant:"example.myshopify.com",
      entityType:"customer",
      id:"gid://shopify/Customer/42"
    },
    status:"ready",
    data:{
      externalCustomerId:"gid://shopify/Customer/42",
      displayName:"Ada Lovelace",
      firstName:"Ada",
      lastName:"Lovelace",
      email:"ada@example.test",
      phone:"+27000000000"
    },
    createdAt:"2026-12-02T04:00:00.000Z",
    updatedAt:"2026-12-02T04:00:00.000Z"
  };
}

function link() {
  return {
    id:"link-1",
    documentType:"entity-link",
    partitionKey:"link:example.myshopify.com",
    source:{
      provider:"shopify",
      tenant:"example.myshopify.com",
      entityType:"customer",
      id:"gid://shopify/Customer/42"
    },
    targets:{ easyFile:null, dynamics365:null, businessCentral:null },
    sourceKey:"shopify:example.myshopify.com:customer:gid://shopify/Customer/42",
    createdAt:"2026-12-02T04:00:00.000Z",
    updatedAt:"2026-12-02T04:00:00.000Z"
  };
}

function request(path, { method="GET", token="", sessionId="", ticket="", body } = {}) {
  const headers = { accept:"application/json" };
  if (token) headers.authorization = "Bearer " + token;
  if (sessionId) headers["x-easyfile-session-id"] = sessionId;
  if (ticket) headers["x-easyfile-sync-ticket"] = ticket;
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request("http://localhost/api/easy-connect" + path, {
    method,
    headers,
    body:body === undefined ? undefined : JSON.stringify(body)
  });
}

async function seededStore() {
  const store = new EventStore();
  await store.transaction(state => {
    state.projections = [projection()];
    state.entityLinks = [link()];
    return state;
  });
  return store;
}

async function authenticate(app, sessionId="session-a") {
  const response = await app(request("/projection-session", {
    method:"POST",
    token:"projection-key",
    sessionId
  }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.authenticated, true);
  assert.ok(body.ticket);
  return body.ticket;
}

test("projection sync exchanges long-lived credential for a session-bound ticket", async () => {
  const app = createApp({ config:config(), store:await seededStore() });
  const ticket = await authenticate(app, "session-a");

  const allowed = await app(request("/projections", {
    sessionId:"session-a",
    ticket
  }));
  assert.equal(allowed.status, 200);
  const body = await allowed.json();
  assert.equal(body.projections.length, 1);

  const wrongSession = await app(request("/projections", {
    sessionId:"session-b",
    ticket
  }));
  assert.equal(wrongSession.status, 401);
});

test("projection claim lease blocks another active browser session", async () => {
  const store = await seededStore();
  const app = createApp({ config:config(), store });
  const ticketA = await authenticate(app, "session-a");
  const ticketB = await authenticate(app, "session-b");

  const claimA = await app(request("/projections/claim", {
    method:"POST",
    sessionId:"session-a",
    ticket:ticketA,
    body:{ id:"projection-1", partitionKey:"link:example.myshopify.com" }
  }));
  assert.equal(claimA.status, 200);

  const claimB = await app(request("/projections/claim", {
    method:"POST",
    sessionId:"session-b",
    ticket:ticketB,
    body:{ id:"projection-1", partitionKey:"link:example.myshopify.com" }
  }));
  assert.equal(claimB.status, 409);

  const listB = await app(request("/projections", {
    sessionId:"session-b",
    ticket:ticketB
  }));
  assert.equal((await listB.json()).projections.length, 0);

  const listA = await app(request("/projections", {
    sessionId:"session-a",
    ticket:ticketA
  }));
  assert.equal((await listA.json()).projections.length, 1);
});

test("claimed projection can be released and reclaimed by another session", async () => {
  const store = await seededStore();
  const app = createApp({ config:config(), store });
  const ticketA = await authenticate(app, "session-a");
  const ticketB = await authenticate(app, "session-b");

  await app(request("/projections/claim", {
    method:"POST", sessionId:"session-a", ticket:ticketA,
    body:{ id:"projection-1", partitionKey:"link:example.myshopify.com" }
  }));

  const released = await app(request("/projections/release", {
    method:"POST", sessionId:"session-a", ticket:ticketA,
    body:{ id:"projection-1", partitionKey:"link:example.myshopify.com" }
  }));
  assert.equal(released.status, 200);

  const reclaimed = await app(request("/projections/claim", {
    method:"POST", sessionId:"session-b", ticket:ticketB,
    body:{ id:"projection-1", partitionKey:"link:example.myshopify.com" }
  }));
  assert.equal(reclaimed.status, 200);
});

test("completing a projection writes the real EasyFile ID back to its entity link", async () => {
  const store = await seededStore();
  const app = createApp({ config:config(), store });
  const ticket = await authenticate(app, "session-a");

  await app(request("/projections/claim", {
    method:"POST", sessionId:"session-a", ticket,
    body:{ id:"projection-1", partitionKey:"link:example.myshopify.com" }
  }));

  const completed = await app(request("/projections/complete", {
    method:"POST", sessionId:"session-a", ticket,
    body:{
      id:"projection-1",
      partitionKey:"link:example.myshopify.com",
      easyFileId:"1740000000000",
      module:"easy-crm"
    }
  }));
  assert.equal(completed.status, 200);
  const body = await completed.json();
  assert.equal(body.projection.status, "completed");

  const state = await store.read();
  assert.equal(state.entityLinks[0].targets.easyFile.id, "1740000000000");
  assert.equal(state.entityLinks[0].targets.easyFile.module, "easy-crm");
  assert.equal(state.entityLinks[0].approvals.easyFile.status, "claimed");

  const list = await app(request("/projections", {
    sessionId:"session-a",
    ticket
  }));
  assert.equal((await list.json()).projections.length, 0);
});

test("expired claim can be reclaimed safely", async () => {
  const store = await seededStore();
  await store.transaction(state => {
    state.projections[0].status = "claimed";
    state.projections[0].claim = {
      sessionId:"old-session",
      claimedAt:"2026-12-01T00:00:00.000Z",
      expiresAt:"2026-12-01T00:01:00.000Z"
    };
    return state;
  });
  const app = createApp({ config:config(), store });
  const ticket = await authenticate(app, "session-new");
  const response = await app(request("/projections/claim", {
    method:"POST", sessionId:"session-new", ticket,
    body:{ id:"projection-1", partitionKey:"link:example.myshopify.com" }
  }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).projection.claim.sessionId, "session-new");
});

class FakeContainer {
  constructor() {
    this.docs = new Map();
    this.etag = 0;
    this.beforeReplace = null;
    this.queryHandler = null;
    this.items = {
      create:async doc => {
        const key = this.key(doc.id, doc.partitionKey);
        if (this.docs.has(key)) throw Object.assign(new Error("Conflict"), { statusCode:409 });
        const stored = this.stamp(doc);
        this.docs.set(key, stored);
        return { resource:structuredClone(stored) };
      },
      upsert:async doc => {
        const stored = this.stamp(doc);
        this.docs.set(this.key(doc.id, doc.partitionKey), stored);
        return { resource:structuredClone(stored) };
      },
      query:spec => ({
        fetchAll:async () => ({
          resources:this.queryHandler ? await this.queryHandler(spec) : []
        })
      })
    };
  }

  item(id, partitionKey) {
    return {
      read:async () => {
        const doc = this.docs.get(this.key(id, partitionKey));
        if (!doc) throw Object.assign(new Error("Not found"), { statusCode:404 });
        return { resource:structuredClone(doc) };
      },
      replace:async (doc, options = {}) => {
        const key = this.key(id, partitionKey);
        if (this.beforeReplace) {
          const hook = this.beforeReplace;
          this.beforeReplace = null;
          await hook({ id, partitionKey, key, container:this });
        }
        const current = this.docs.get(key);
        if (!current) throw Object.assign(new Error("Not found"), { statusCode:404 });
        const expected = options?.accessCondition?.condition;
        if (expected && current._etag !== expected) {
          throw Object.assign(new Error("Precondition failed"), { statusCode:412 });
        }
        const stored = this.stamp(doc);
        this.docs.set(key, stored);
        return { resource:structuredClone(stored) };
      }
    };
  }

  seed(doc) {
    const stored = this.stamp(doc);
    this.docs.set(this.key(stored.id, stored.partitionKey), stored);
    return stored;
  }

  stamp(doc) {
    return { ...structuredClone(doc), _etag:"etag-" + (++this.etag) };
  }

  key(id, partitionKey) {
    return String(partitionKey) + "|" + String(id);
  }
}

test("worker projection refresh preserves an existing claim or completion lifecycle", async () => {
  const container = new FakeContainer();
  const repo = createRepository(container);
  const first = projection();
  first.status = "claimed";
  first.claim = {
    sessionId:"session-a",
    claimedAt:"2026-12-02T04:01:00.000Z",
    expiresAt:"2026-12-02T04:16:00.000Z"
  };
  container.docs.set(first.partitionKey + "|" + first.id, structuredClone(first));

  const refreshed = {
    ...projection(),
    data:{ ...projection().data, phone:"+27111111111" },
    updatedAt:"2026-12-02T04:05:00.000Z"
  };
  await repo.upsertProjection(refreshed);

  const stored = container.docs.get(first.partitionKey + "|" + first.id);
  assert.equal(stored.status, "claimed");
  assert.equal(stored.claim.sessionId, "session-a");
  assert.equal(stored.data.phone, "+27111111111");

  stored.status = "completed";
  stored.claim = null;
  stored.completed = {
    sessionId:"session-a",
    module:"easy-crm",
    easyFileId:"123",
    completedAt:"2026-12-02T04:06:00.000Z"
  };
  container.docs.set(first.partitionKey + "|" + first.id, structuredClone(stored));

  await repo.upsertProjection({
    ...projection(),
    data:{ ...projection().data, email:"updated@example.test" }
  });
  const completed = container.docs.get(first.partitionKey + "|" + first.id);
  assert.equal(completed.status, "completed");
  assert.equal(completed.completed.easyFileId, "123");
  assert.equal(completed.data.email, "updated@example.test");
});


test("worker retries on ETag conflict and preserves a claim acquired during refresh", async () => {
  const container = new FakeContainer();
  const repo = createRepository(container);
  const initial = container.seed(projection());

  container.beforeReplace = async ({ key, container:target }) => {
    const latest = target.docs.get(key);
    target.docs.set(key, target.stamp({
      ...latest,
      status:"claimed",
      claim:{
        sessionId:"concurrent-session",
        claimedAt:"2026-12-02T04:10:00.000Z",
        expiresAt:"2026-12-02T04:25:00.000Z"
      }
    }));
  };

  const refreshed = {
    ...projection(),
    data:{ ...projection().data, email:"race@example.test" }
  };
  const result = await repo.upsertProjection(refreshed);

  assert.equal(result.status, "claimed");
  assert.equal(result.claim.sessionId, "concurrent-session");
  assert.equal(result.data.email, "race@example.test");
  assert.notEqual(result._etag, initial._etag);
});

test("Azure completion retry repairs an entity link for an already-completed projection", async () => {
  const container = new FakeContainer();
  const sender = { sendMessages:async () => {} };
  const store = new AzureEventStore({ container, sender });

  const completedAt = "2026-12-02T04:30:00.000Z";
  container.seed({
    ...projection(),
    status:"completed",
    claim:null,
    completed:{
      sessionId:"session-a",
      module:"easy-crm",
      easyFileId:"crm-42",
      completedAt
    },
    updatedAt:completedAt
  });
  container.seed(link());

  const result = await store.completeProjection({
    id:"projection-1",
    partitionKey:"link:example.myshopify.com",
    sessionId:"session-a",
    easyFileId:"crm-42",
    module:"easy-crm"
  });

  assert.equal(result.status, "completed");
  const mapped = container.docs.get(container.key("link-1", "link:example.myshopify.com"));
  assert.equal(mapped.targets.easyFile.id, "crm-42");
  assert.equal(mapped.targets.easyFile.module, "easy-crm");
});

test("Azure projection list filters ready/expired/same-session claims before TOP limit", async () => {
  const container = new FakeContainer();
  const sender = { sendMessages:async () => {} };
  const store = new AzureEventStore({ container, sender });

  container.queryHandler = async spec => {
    const query = String(spec.query || "");
    const params = Object.fromEntries((spec.parameters || []).map(item => [item.name, item.value]));
    assert.match(query, /SELECT TOP 100/i);
    assert.match(query, /c\.claim\.sessionId = @sessionId/);
    assert.match(query, /c\.claim\.expiresAt <= @nowIso/);
    assert.equal(params["@sessionId"], "session-a");
    return [{
      ...projection(),
      id:"older-ready",
      status:"ready",
      updatedAt:"2026-12-01T00:00:00.000Z"
    }];
  };

  const visible = await store.listProjections({ sessionId:"session-a", limit:100 });
  assert.equal(visible.length, 1);
  assert.equal(visible[0].id, "older-ready");
});
