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
    const dedupe = {
      id: "dedupe-" + safeId(key || event.id),
      documentType: "dedupe",
      partitionKey,
      dedupeId: key,
      provider: event.provider,
      topic: event.topic,
      createdAt: new Date().toISOString()
    };

    try {
      await this.container.items.create(dedupe);
    } catch (error) {
      if (isConflict(error)) {
        return { duplicate: true, state: await this.status() };
      }
      throw error;
    }

    const storedEvent = {
      ...event,
      id: "event-" + safeId(key || event.id),
      sourceId: String(event.id || ""),
      documentType: "event",
      partitionKey,
      updated: event.updated || new Date().toISOString()
    };

    try {
      await this.container.items.create(storedEvent);
      const candidate = buildEntityLinkCandidate(event);
      if (candidate) await this.upsertEntityLink(candidate);

      await this.sender.sendMessages({
        body: storedEvent,
        messageId: key || storedEvent.id,
        contentType: "application/json",
        correlationId: event.eventId || event.webhookId || key || storedEvent.id,
        applicationProperties: {
          provider: event.provider || "",
          entity: event.entity || "",
          topic: event.topic || "",
          shopDomain: event.shopDomain || ""
        }
      });
    } catch (error) {
      await this.markFailed(storedEvent, error);
      throw error;
    }

    return { duplicate: false, state: await this.status() };
  }

  async upsertEntityLink(candidate) {
    let existing = null;
    try {
      const result = await this.container.item(candidate.id, candidate.partitionKey).read();
      existing = result.resource || null;
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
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
