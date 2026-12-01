import { CosmosClient } from "@azure/cosmos";
import { DefaultAzureCredential } from "@azure/identity";
import { ServiceBusClient } from "@azure/service-bus";
import { buildEntityLinkCandidate, mergeEntityLink } from "./entity-links.mjs";

export class AzureEventStore {
  constructor({ container, sender, close = async () => {} }) {
    this.container = container;
    this.sender = sender;
    this.close = close;
  }

  static fromConfig(config) {
    assertAzureConfig(config);
    const credential = new DefaultAzureCredential(
      config.azure.clientId ? { managedIdentityClientId: config.azure.clientId } : {}
    );
    const cosmos = new CosmosClient({
      endpoint: config.azure.cosmosEndpoint,
      aadCredentials: credential
    });
    const container = cosmos
      .database(config.azure.cosmosDatabase)
      .container(config.azure.cosmosContainer);
    const serviceBus = new ServiceBusClient(config.azure.serviceBusNamespace, credential);
    const sender = serviceBus.createSender(config.azure.serviceBusQueue);
    return new AzureEventStore({
      container,
      sender,
      close: async () => {
        await sender.close();
        await serviceBus.close();
      }
    });
  }

  async addEvent(event, dedupeId) {
    const partitionKey = eventPartitionKey(event);
    const key = String(dedupeId || event.webhookId || event.eventId || event.id || "").trim();
    const eventDocument = toEventDocument(event, key, partitionKey);
    const dedupe = {
      id: "dedupe-" + safeId(key || event.id),
      documentType: "dedupe",
      partitionKey,
      dedupeId: key,
      provider: event.provider,
      topic: event.topic,
      createdAt: new Date().toISOString()
    };

    let recovered = false;
    try {
      await this.container.items.create(dedupe);
    } catch (error) {
      if (!isConflict(error)) throw error;
      const existing = await this.readItem(eventDocument.id, partitionKey);
      if (!existing) {
        recovered = true;
      } else if (existing.status === "failed") {
        await this.dispatch(existing, key);
        await this.container.items.upsert({
          ...existing,
          status: "pending",
          error: null,
          updated: new Date().toISOString()
        });
        return { duplicate: false, retried: true, state: await this.status() };
      } else {
        return { duplicate: true, retried: false, state: await this.status() };
      }
    }

    if (!recovered) {
      await this.container.items.create(eventDocument);
    } else {
      try {
        await this.container.items.create(eventDocument);
      } catch (error) {
        if (!isConflict(error)) throw error;
      }
    }

    const candidate = buildEntityLinkCandidate(event);
    if (candidate) await this.upsertEntityLink(candidate);

    try {
      await this.dispatch(eventDocument, key);
    } catch (error) {
      await this.markFailed(eventDocument, error);
      throw error;
    }

    return { duplicate: false, retried: false, state: await this.status() };
  }

  async dispatch(eventDocument, key, options = {}) {
    await this.sender.sendMessages({
      body: eventDocument,
      messageId: options.messageId || key || eventDocument.id,
      contentType: "application/json",
      correlationId: eventDocument.eventId || eventDocument.webhookId || key || eventDocument.id,
      applicationProperties: {
        provider: eventDocument.provider || "",
        entity: eventDocument.entity || "",
        topic: eventDocument.topic || "",
        shopDomain: eventDocument.shopDomain || ""
      }
    });
  }

  async readItem(id, partitionKey) {
    try {
      const result = await this.container.item(id, partitionKey).read();
      return result.resource || null;
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async upsertEntityLink(candidate) {
    const existing = await this.readItem(candidate.id, candidate.partitionKey);
    const document = mergeEntityLink(existing, candidate);
    await this.container.items.upsert(document);
    return document;
  }

  async markFailed(event, error) {
    try {
      await this.container.items.upsert({
        ...event,
        status: "failed",
        error: {
          name: error?.name || "Error",
          message: String(error?.message || "Durable dispatch failed").slice(0, 500)
        },
        updated: new Date().toISOString()
      });
    } catch {
      // Preserve the original dispatch error.
    }
  }

  async controlPlaneSnapshot() {
    const [
      mappings,
      projections,
      exceptions,
      mappingCount,
      unresolvedCount,
      projectionCount,
      failedCount,
      deadLetteredCount,
      retryingCount
    ] = await Promise.all([
      this.queryDocuments("entity-link", 200, "updatedAt"),
      this.queryDocuments("easyfile-projection", 200, "updatedAt"),
      this.queryExceptions(200),
      this.countDocuments("entity-link"),
      this.countUnresolvedMappings(),
      this.countDocuments("easyfile-projection"),
      this.countDocuments("event", "failed"),
      this.countDocuments("event", "dead-lettered"),
      this.countDocuments("event", "retrying")
    ]);

    return {
      backend: "azure",
      generatedAt: new Date().toISOString(),
      counts: {
        mappings: mappingCount,
        unresolved: unresolvedCount,
        projections: projectionCount,
        failed: failedCount,
        deadLettered: deadLetteredCount,
        retrying: retryingCount
      },
      mappings,
      projections,
      exceptions
    };
  }

  async queryDocuments(documentType, limit = 100, orderField = "updated") {
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const allowedOrder = ["updated", "updatedAt", "createdAt"].includes(orderField) ? orderField : "updated";
    const query = {
      query: `SELECT TOP ${safeLimit} * FROM c WHERE c.documentType = @type ORDER BY c.${allowedOrder} DESC`,
      parameters: [{ name: "@type", value: documentType }]
    };
    const { resources = [] } = await this.container.items.query(query).fetchAll();
    return resources;
  }

  async queryExceptions(limit = 200) {
    const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 500);
    const query = {
      query: `SELECT TOP ${safeLimit} * FROM c WHERE c.documentType = @type AND (c.status = @failed OR c.status = @dead OR c.status = @retrying) ORDER BY c.updated DESC`,
      parameters: [
        { name: "@type", value: "event" },
        { name: "@failed", value: "failed" },
        { name: "@dead", value: "dead-lettered" },
        { name: "@retrying", value: "retrying" }
      ]
    };
    const { resources = [] } = await this.container.items.query(query).fetchAll();
    return resources;
  }

  async countDocuments(documentType, status = null) {
    const query = status ? {
      query: "SELECT VALUE COUNT(1) FROM c WHERE c.documentType = @type AND c.status = @status",
      parameters: [
        { name: "@type", value: documentType },
        { name: "@status", value: status }
      ]
    } : {
      query: "SELECT VALUE COUNT(1) FROM c WHERE c.documentType = @type",
      parameters: [{ name: "@type", value: documentType }]
    };
    return this.queryScalar(query);
  }

  async countUnresolvedMappings() {
    const missing = path => `(NOT IS_DEFINED(${path}) OR IS_NULL(${path}))`;
    const query = {
      query: `SELECT VALUE COUNT(1) FROM c WHERE c.documentType = @type AND (
        (c.source.entityType = "customer" AND (${missing("c.targets.easyFile")} OR ${missing("c.targets.dynamics365")} OR ${missing("c.targets.businessCentralCustomer")}))
        OR (c.source.entityType = "order" AND (${missing("c.targets.easyFile")} OR ${missing("c.targets.businessCentral")}))
        OR (c.source.entityType = "product" AND (${missing("c.targets.easyFile")} OR ${missing("c.targets.businessCentral")}))
        OR ((c.source.entityType != "customer" AND c.source.entityType != "order" AND c.source.entityType != "product") AND ${missing("c.targets.easyFile")})
      )`,
      parameters: [{ name: "@type", value: "entity-link" }]
    };
    return this.queryScalar(query);
  }

  async queryScalar(query) {
    const { resources = [] } = await this.container.items.query(query).fetchAll();
    const value = Number(resources[0] || 0);
    return Number.isFinite(value) ? value : 0;
  }

  async updateEntityLinkTarget({ id, partitionKey, provider, target, approvedBy = "operator" }) {
    validateTargetProvider(provider);
    if (!id || !partitionKey) throw badRequest("id and partitionKey are required");
    const link = await this.readItem(id, partitionKey);
    if (!link || link.documentType !== "entity-link") throw notFound("Entity link not found");
    link.targets ||= {};
    link.approvals ||= {};
    link.targets[provider] = target && target.id ? {
      id: String(target.id),
      ...(target.number ? { number: String(target.number) } : {})
    } : null;
    link.approvals[provider] = {
      status: target && target.id ? "approved" : "cleared",
      approvedAt: new Date().toISOString(),
      approvedBy
    };
    link.updatedAt = new Date().toISOString();
    await this.container.items.upsert(link);
    return link;
  }

  async retryEvent({ id, partitionKey }) {
    if (!id || !partitionKey) throw badRequest("id and partitionKey are required");
    const event = await this.readItem(id, partitionKey);
    if (!event || event.documentType !== "event") throw notFound("Event not found");
    if (!["failed", "retrying", "dead-lettered"].includes(event.status)) {
      throw conflict("Only failed, retrying or dead-lettered events can be retried");
    }
    const key = String(event.webhookId || event.eventId || event.sourceId || event.id);
    const retryMessageId = ("retry:" + key + ":" + Date.now()).slice(0, 128);
    const retryRequestedAt = new Date().toISOString();
    const updated = {
      ...event,
      status: "pending",
      error: null,
      processing: {
        ...(event.processing || {}),
        retryRequestedAt,
        queued: true,
        retryMessageId
      },
      updated: retryRequestedAt
    };
    await this.container.items.upsert(updated);
    try {
      await this.dispatch(updated, key, { messageId: retryMessageId });
    } catch (error) {
      await this.markFailed(updated, error);
      throw error;
    }
    return { queued: true, event: updated };
  }

  async status() {
    const query = {
      query: "SELECT TOP 100 * FROM c WHERE c.documentType = @type ORDER BY c.updated DESC",
      parameters: [{ name: "@type", value: "event" }]
    };
    const { resources = [] } = await this.container.items.query(query).fetchAll();
    return {
      backend: "azure",
      records: resources,
      updatedAt: resources[0]?.updated || null,
      counts: {
        success: resources.filter(x => x.status === "success").length,
        pending: resources.filter(x => x.status === "pending").length,
        failed: resources.filter(x => x.status === "failed").length
      }
    };
  }
}

export function hasAzureDurableConfig(config) {
  return Boolean(
    config?.azure?.serviceBusNamespace &&
    config?.azure?.serviceBusQueue &&
    config?.azure?.cosmosEndpoint &&
    config?.azure?.cosmosDatabase &&
    config?.azure?.cosmosContainer
  );
}

function toEventDocument(event, key, partitionKey) {
  return {
    ...event,
    id: "event-" + safeId(key || event.id),
    sourceId: String(event.id || ""),
    documentType: "event",
    partitionKey,
    updated: event.updated || new Date().toISOString()
  };
}

function assertAzureConfig(config) {
  if (!hasAzureDurableConfig(config)) {
    throw new Error("Azure durable runtime configuration is incomplete");
  }
}

function eventPartitionKey(event) {
  const provider = String(event.provider || "unknown").toLowerCase();
  const tenant = String(event.shopDomain || "global").toLowerCase();
  return `event:${provider}:${tenant}`;
}

function safeId(value) {
  return Buffer.from(String(value || "unknown")).toString("base64url");
}

function isConflict(error) {
  return error?.code === 409 || error?.statusCode === 409;
}

function isNotFound(error) {
  return error?.code === 404 || error?.statusCode === 404;
}

function validateTargetProvider(provider) {
  if (!["easyFile", "dynamics365", "businessCentral", "businessCentralCustomer"].includes(provider)) {
    throw badRequest("Unsupported mapping target");
  }
}

function badRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

function notFound(message) {
  const error = new Error(message);
  error.statusCode = 404;
  return error;
}

function isMappingResolved(link) {
  const targets = link?.targets || {};
  const type = String(link?.source?.entityType || "").toLowerCase();
  if (type === "customer") return Boolean(targets.easyFile && targets.dynamics365 && targets.businessCentralCustomer);
  if (type === "order") return Boolean(targets.easyFile && targets.businessCentral);
  if (type === "product") return Boolean(targets.easyFile && targets.businessCentral);
  return Boolean(targets.easyFile);
}

function conflict(message) {
  const error = new Error(message);
  error.statusCode = 409;
  return error;
}
