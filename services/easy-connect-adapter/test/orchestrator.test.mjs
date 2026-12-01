import test from "node:test";
import assert from "node:assert/strict";
import { orchestrateEvent } from "../src/orchestrator.mjs";
import { buildDataverseCustomerPlan, buildBusinessCentralOrderPlan } from "../src/downstream.mjs";
import { buildEasyFileProjection } from "../src/projections.mjs";
import { buildEntityLinkCandidate } from "../src/entity-links.mjs";

function config(overrides = {}) {
  return {
    worker: {
      maxConcurrentCalls: 4,
      maxDeliveryCountBeforeDeadLetter: 5,
      enableD365Writes: false,
      enableBusinessCentralWrites: false,
      d365CustomerEntitySet: "",
      d365ExternalKeyColumn: "",
      ...(overrides.worker || {})
    },
    microsoft: {
      tenantId: "",
      clientId: "",
      clientSecret: "",
      d365EnvironmentUrl: "",
      bcEnvironment: "Production",
      bcCompanyId: "",
      ...(overrides.microsoft || {})
    }
  };
}

function customerEvent() {
  return {
    id: "event-dedupe",
    sourceId: "gid://shopify/Customer/42",
    provider: "shopify",
    topic: "customers/create",
    entity: "Customer",
    route: "Shopify → Easy CRM",
    status: "pending",
    shopDomain: "example.myshopify.com",
    partitionKey: "event:shopify:example.myshopify.com",
    updated: "2026-12-01T12:00:00.000Z",
    summary: {
      firstName: "Ada",
      lastName: "Lovelace",
      displayName: "Ada Lovelace",
      email: "ada@example.test",
      phone: "+27000000000",
      currency: "ZAR"
    }
  };
}

function orderEvent() {
  return {
    id: "event-order",
    sourceId: "gid://shopify/Order/1001",
    provider: "shopify",
    topic: "orders/create",
    entity: "Order",
    route: "Shopify → Easy Sales Order",
    status: "pending",
    shopDomain: "example.myshopify.com",
    partitionKey: "event:shopify:example.myshopify.com",
    updated: "2026-12-01T12:00:00.000Z",
    summary: {
      name: "#1001",
      customerId: "gid://shopify/Customer/42",
      email: "ada@example.test",
      currency: "ZAR",
      subtotal: "100.00",
      tax: "15.00",
      total: "115.00",
      financialStatus: "paid",
      fulfilmentStatus: "unfulfilled",
      lineItems: [{ sku:"SKU-1", title:"Widget", quantity:1, price:"100.00" }]
    }
  };
}

function repository() {
  const state = { links:new Map(), projections:new Map(), events:[] };
  return {
    state,
    async ensureEntityLink(candidate) {
      const existing = state.links.get(candidate.id);
      const value = existing || candidate;
      state.links.set(candidate.id, structuredClone(value));
      return structuredClone(value);
    },
    async saveEntityLink(link) {
      state.links.set(link.id, structuredClone(link));
      return link;
    },
    async upsertProjection(projection) {
      state.projections.set(projection.id, structuredClone(projection));
      return projection;
    },
    async updateEventStatus(event, status, processing) {
      state.events.push({ event:structuredClone(event), status, processing:structuredClone(processing) });
    }
  };
}

test("customer event becomes an Easy CRM projection while Dataverse writes remain disabled", async () => {
  const repo = repository();
  const result = await orchestrateEvent(customerEvent(), { repository:repo, config:config() });

  assert.equal(result.status, "success");
  assert.equal(result.projection.projectionType, "crm-contact");
  assert.equal(result.projection.data.displayName, "Ada Lovelace");
  assert.equal(result.entityLink.source.id, "gid://shopify/Customer/42");
  assert.equal(result.entityLink.targets.dynamics365, null);
  assert.equal(result.downstream.length, 1);
  assert.equal(result.downstream[0].executed, false);
  assert.equal(repo.state.events.at(-1).status, "success");
});

test("order event becomes a complete Easy Sales Order projection", async () => {
  const repo = repository();
  const result = await orchestrateEvent(orderEvent(), { repository:repo, config:config() });

  assert.equal(result.projection.projectionType, "sales-order");
  assert.equal(result.projection.data.orderNumber, "#1001");
  assert.equal(result.projection.data.items.length, 1);
  assert.equal(result.projection.data.items[0].sku, "SKU-1");
  assert.equal(result.downstream[0].executed, false);
  assert.match(result.downstream[0].plan.blockedReason, /customer mapping/i);
});

test("Dataverse write plan requires explicit alternate-key configuration and enablement", () => {
  const event = customerEvent();
  const link = {
    sourceKey:"shopify:example.myshopify.com:customer:gid://shopify/Customer/42"
  };
  const missingEntitySet = buildDataverseCustomerPlan(event, link, config());
  assert.equal(missingEntitySet.enabled, false);
  assert.match(missingEntitySet.blockedReason, /entity set/i);

  const disabled = buildDataverseCustomerPlan(event, link, config({
    worker:{ d365CustomerEntitySet:"contacts" }
  }));
  assert.equal(disabled.enabled, false);
  assert.match(disabled.blockedReason, /alternate key/i);

  const enabled = buildDataverseCustomerPlan(event, link, config({
    worker:{
      enableD365Writes:true,
      d365CustomerEntitySet:"contacts",
      d365ExternalKeyColumn:"new_externalkey"
    }
  }));
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.entitySet, "contacts");
  assert.equal(enabled.keyColumn, "new_externalkey");
  assert.equal(enabled.body.emailaddress1, "ada@example.test");
});

test("Business Central sales-order write plan blocks until customer mapping exists", () => {
  const event = orderEvent();
  const missing = buildBusinessCentralOrderPlan(event, { targets:{} }, config({
    worker:{ enableBusinessCentralWrites:true },
    microsoft:{ bcCompanyId:"company-id" }
  }));
  assert.equal(missing.enabled, false);
  assert.match(missing.blockedReason, /customer mapping/i);

  const mapped = buildBusinessCentralOrderPlan(event, {
    targets:{ businessCentralCustomer:{ id:"bc-customer-id", number:"C10000" } }
  }, config({
    worker:{ enableBusinessCentralWrites:true },
    microsoft:{ bcCompanyId:"company-id" }
  }));
  assert.equal(mapped.enabled, true);
  assert.equal(mapped.body.customerId, "bc-customer-id");
  assert.equal(mapped.body.externalDocumentNumber, "#1001");
});

test("unsupported entities are completed as ignored rather than retried forever", async () => {
  const repo = repository();
  const event = {
    ...orderEvent(),
    entity:"Fulfilment",
    sourceId:"gid://shopify/Fulfillment/1",
    topic:"fulfillments/create"
  };
  const result = await orchestrateEvent(event, { repository:repo, config:config() });
  assert.equal(result.disposition, "complete");
  assert.equal(result.status, "ignored");
  assert.equal(repo.state.events.at(-1).status, "ignored");
});

test("projection IDs are deterministic for the same source link", () => {
  const event = customerEvent();
  const link = {
    id:"link-1",
    partitionKey:"link:example.myshopify.com",
    source:{provider:"shopify",tenant:"example.myshopify.com",entityType:"customer",id:event.sourceId}
  };
  assert.equal(buildEasyFileProjection(event, link).id, buildEasyFileProjection(event, link).id);
});


test("approved Dataverse target is addressed directly instead of the Shopify alternate key", () => {
  const approvedId = "11111111-1111-4111-8111-111111111111";
  const plan = buildDataverseCustomerPlan(customerEvent(), {
    sourceKey:"shopify:example.myshopify.com:customer:gid://shopify/Customer/42",
    targets:{ dynamics365:{ id:approvedId } },
    approvals:{ dynamics365:{ status:"approved" } }
  }, config({
    worker:{
      enableD365Writes:true,
      d365CustomerEntitySet:"contacts",
      d365ExternalKeyColumn:"new_externalkey"
    }
  }));

  assert.equal(plan.enabled, true);
  assert.equal(plan.targetMode, "record-id");
  assert.equal(plan.recordId, approvedId);
  assert.equal(plan.key, undefined);
});

test("worker preserves an operator-approved Dataverse mapping after a successful update", async () => {
  const approvedId = "11111111-1111-4111-8111-111111111111";
  const differentResponseId = "22222222-2222-4222-8222-222222222222";
  const event = customerEvent();
  const candidate = buildEntityLinkCandidate({ ...event, id:event.sourceId });
  const approved = {
    ...candidate,
    targets:{ ...candidate.targets, dynamics365:{ id:approvedId } },
    approvals:{ dynamics365:{ status:"approved", approvedBy:"operator", approvedAt:"2026-12-01T12:00:00.000Z" } }
  };
  const repo = repository();
  repo.state.links.set(candidate.id, structuredClone(approved));

  const requested = [];
  const fakeFetch = async (url, options = {}) => {
    requested.push({ url:String(url), method:options.method || "GET" });
    if (new URL(String(url)).hostname === "login.microsoftonline.com") {
      return new Response(JSON.stringify({ access_token:"token" }), {
        status:200,
        headers:{ "content-type":"application/json" }
      });
    }
    return new Response(JSON.stringify({ contactid:differentResponseId }), {
      status:200,
      headers:{ "content-type":"application/json" }
    });
  };

  const result = await orchestrateEvent(event, {
    repository:repo,
    config:config({
      worker:{
        enableD365Writes:true,
        d365CustomerEntitySet:"contacts",
        d365ExternalKeyColumn:"new_externalkey"
      },
      microsoft:{
        tenantId:"tenant",
        clientId:"client",
        clientSecret:"secret",
        d365EnvironmentUrl:"https://org.crm.dynamics.com"
      }
    }),
    fetchImpl:fakeFetch
  });

  const patchCall = requested.find(call => call.method === "PATCH");
  assert.ok(patchCall);
  assert.match(patchCall.url, new RegExp(approvedId));
  assert.doesNotMatch(patchCall.url, /new_externalkey/);
  assert.equal(result.entityLink.targets.dynamics365.id, approvedId);
  assert.equal(result.entityLink.approvals.dynamics365.status, "approved");
  assert.equal(repo.state.links.get(candidate.id).targets.dynamics365.id, approvedId);
});
