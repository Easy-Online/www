import test from "node:test";
import assert from "node:assert/strict";
import { AzureEventStore } from "../src/azure-store.mjs";
import { buildEntityLinkCandidate } from "../src/entity-links.mjs";

class FakeContainer {
  constructor() {
    this.docs = new Map();
    this.items = {
      create: async doc => {
        const key = this.key(doc.id, doc.partitionKey);
        if (this.docs.has(key)) throw Object.assign(new Error("Conflict"), { statusCode: 409 });
        this.docs.set(key, structuredClone(doc));
        return { resource: structuredClone(doc) };
      },
      upsert: async doc => {
        this.docs.set(this.key(doc.id, doc.partitionKey), structuredClone(doc));
        return { resource: structuredClone(doc) };
      },
      query: spec => ({
        fetchAll: async () => {
          const docs = [...this.docs.values()];
          const params = Object.fromEntries((spec.parameters || []).map(item => [item.name, item.value]));
          const query = String(spec.query || "");
          let resources = docs.filter(doc => !params["@type"] || doc.documentType === params["@type"]);

          if (params["@status"]) resources = resources.filter(doc => doc.status === params["@status"]);
          if (query.includes("@failed") && query.includes("@dead") && query.includes("@retrying")) {
            const statuses = new Set([params["@failed"], params["@dead"], params["@retrying"]]);
            resources = resources.filter(doc => statuses.has(doc.status));
          }
          if (query.includes("c.source.entityType") && query.includes("COUNT(1)")) {
            resources = resources.filter(link => {
              const targets = link.targets || {};
              const type = String(link.source?.entityType || "");
              if (type === "customer") return !targets.easyFile || !targets.dynamics365 || !targets.businessCentralCustomer;
              if (type === "order") return !targets.easyFile || !targets.businessCentral;
              if (type === "product") return !targets.easyFile || !targets.businessCentral;
              return !targets.easyFile;
            });
          }
          if (query.includes("COUNT(1)")) return { resources:[resources.length] };

          const orderField = query.includes("updatedAt") ? "updatedAt" : query.includes("createdAt") ? "createdAt" : "updated";
          resources.sort((a,b) => String(b[orderField] || "").localeCompare(String(a[orderField] || "")));
          const top = Number(query.match(/SELECT TOP (\d+)/i)?.[1] || resources.length);
          return { resources:resources.slice(0, top).map(item => structuredClone(item)) };
        }
      })
    };
  }

  item(id, partitionKey) {
    return {
      read: async () => {
        const doc = this.docs.get(this.key(id, partitionKey));
        if (!doc) throw Object.assign(new Error("Not found"), { statusCode: 404 });
        return { resource: structuredClone(doc) };
      }
    };
  }

  key(id, partitionKey) {
    return String(partitionKey) + "|" + String(id);
  }
}

class FakeSender {
  constructor() {
    this.messages = [];
    this.failNext = false;
  }
  async sendMessages(message) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error("simulated Service Bus outage");
    }
    this.messages.push(structuredClone(message));
  }
}

function orderEvent() {
  return {
    id: "gid://shopify/Order/123",
    provider: "shopify",
    topic: "orders/create",
    entity: "Order",
    route: "Shopify → Easy Sales Order",
    status: "pending",
    shopDomain: "example.myshopify.com",
    webhookId: "wh-123",
    eventId: "evt-123",
    apiVersion: "2026-10",
    updated: "2026-12-01T12:00:00.000Z",
    summary: { name:"#1001", currency:"ZAR", total:"199.00" }
  };
}

test("builds deterministic Shopify entity-link candidates without inventing EasyFile IDs", () => {
  const first = buildEntityLinkCandidate(orderEvent());
  const second = buildEntityLinkCandidate(orderEvent());
  assert.equal(first.id, second.id);
  assert.equal(first.source.entityType, "order");
  assert.equal(first.source.id, "gid://shopify/Order/123");
  assert.equal(first.targets.easyFile, null);
  assert.equal(first.targets.dynamics365, null);
  assert.equal(first.targets.businessCentral, null);
});

test("durable store writes Cosmos state, mapping and Service Bus message once", async () => {
  const container = new FakeContainer();
  const sender = new FakeSender();
  const store = new AzureEventStore({ container, sender });

  const first = await store.addEvent(orderEvent(), "wh-123");
  const second = await store.addEvent(orderEvent(), "wh-123");

  assert.equal(first.duplicate, false);
  assert.equal(second.duplicate, true);
  assert.equal(sender.messages.length, 1);
  assert.equal(sender.messages[0].messageId, "wh-123");
  assert.equal(sender.messages[0].applicationProperties.entity, "Order");

  const docs = [...container.docs.values()];
  assert.equal(docs.filter(d => d.documentType === "dedupe").length, 1);
  assert.equal(docs.filter(d => d.documentType === "event").length, 1);
  assert.equal(docs.filter(d => d.documentType === "entity-link").length, 1);

  const status = await store.status();
  assert.equal(status.backend, "azure");
  assert.equal(status.counts.pending, 1);
});

test("failed Service Bus dispatch is recoverable on Shopify redelivery", async () => {
  const container = new FakeContainer();
  const sender = new FakeSender();
  sender.failNext = true;
  const store = new AzureEventStore({ container, sender });

  await assert.rejects(() => store.addEvent(orderEvent(), "wh-retry"), /simulated Service Bus outage/);

  let status = await store.status();
  assert.equal(status.counts.failed, 1);

  const retried = await store.addEvent(orderEvent(), "wh-retry");
  assert.equal(retried.duplicate, false);
  assert.equal(retried.retried, true);
  assert.equal(sender.messages.length, 1);

  status = await store.status();
  assert.equal(status.counts.failed, 0);
  assert.equal(status.counts.pending, 1);
});


test("operator retry uses a distinct Service Bus message ID to bypass duplicate detection", async () => {
  const container = new FakeContainer();
  const sender = new FakeSender();
  const store = new AzureEventStore({ container, sender });

  await store.addEvent(orderEvent(), "wh-manual-retry");
  const original = sender.messages[0];
  const eventDocument = [...container.docs.values()].find(doc => doc.documentType === "event");
  eventDocument.status = "dead-lettered";
  container.docs.set(container.key(eventDocument.id, eventDocument.partitionKey), structuredClone(eventDocument));

  const result = await store.retryEvent({
    id:eventDocument.id,
    partitionKey:eventDocument.partitionKey
  });

  assert.equal(result.queued, true);
  assert.equal(sender.messages.length, 2);
  assert.notEqual(sender.messages[1].messageId, original.messageId);
  assert.match(sender.messages[1].messageId, /^retry:/);
  assert.equal(sender.messages[1].correlationId, eventDocument.eventId);
  assert.equal(result.event.status, "pending");
});


test("control-plane exception query does not hide an older failed event behind 200 successes", async () => {
  const container = new FakeContainer();
  const sender = new FakeSender();
  const store = new AzureEventStore({ container, sender });
  const partitionKey = "event:shopify:example.myshopify.com";

  for (let index = 0; index < 250; index += 1) {
    const doc = {
      id:"success-" + index,
      documentType:"event",
      partitionKey,
      status:"success",
      provider:"shopify",
      entity:"Order",
      updated:new Date(Date.UTC(2026, 11, 2, 0, 0, index)).toISOString()
    };
    container.docs.set(container.key(doc.id, doc.partitionKey), doc);
  }

  const failed = {
    id:"failed-old",
    documentType:"event",
    partitionKey,
    status:"failed",
    provider:"shopify",
    entity:"Order",
    updated:"2026-12-01T00:00:00.000Z"
  };
  container.docs.set(container.key(failed.id, failed.partitionKey), failed);

  const snapshot = await store.controlPlaneSnapshot();
  assert.equal(snapshot.counts.failed, 1);
  assert.equal(snapshot.exceptions.length, 1);
  assert.equal(snapshot.exceptions[0].id, "failed-old");
});

test("retry state is persisted before the retry message becomes consumable", async () => {
  const container = new FakeContainer();
  const initialSender = new FakeSender();
  const store = new AzureEventStore({ container, sender:initialSender });
  await store.addEvent(orderEvent(), "wh-ordering");

  const eventDocument = [...container.docs.values()].find(doc => doc.documentType === "event");
  eventDocument.status = "dead-lettered";
  container.docs.set(container.key(eventDocument.id, eventDocument.partitionKey), structuredClone(eventDocument));

  let observedStatus = null;
  store.sender = {
    async sendMessages() {
      const stored = container.docs.get(container.key(eventDocument.id, eventDocument.partitionKey));
      observedStatus = stored?.status || null;
    }
  };

  await store.retryEvent({ id:eventDocument.id, partitionKey:eventDocument.partitionKey });
  assert.equal(observedStatus, "pending");
});
