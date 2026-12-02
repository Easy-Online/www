import { CosmosClient } from "@azure/cosmos";
import { DefaultAzureCredential } from "@azure/identity";
import { ServiceBusClient } from "@azure/service-bus";
import { mergeEntityLink } from "./entity-links.mjs";

export function createWorkerRuntime(config) {
  assertConfig(config);
  const credential = new DefaultAzureCredential(
    config.azure.clientId ? { managedIdentityClientId: config.azure.clientId } : {}
  );
  const cosmos = new CosmosClient({
    endpoint: config.azure.cosmosEndpoint,
    aadCredentials: credential
  });
  const container = cosmos.database(config.azure.cosmosDatabase).container(config.azure.cosmosContainer);
  const serviceBus = new ServiceBusClient(config.azure.serviceBusNamespace, credential);
  const receiver = serviceBus.createReceiver(config.azure.serviceBusQueue, {
    receiveMode: "peekLock"
  });

  const repository = createRepository(container);
  return {
    repository,
    receiver,
    close: async () => {
      await receiver.close();
      await serviceBus.close();
    }
  };
}

export function createRepository(container) {
  return {
    async ensureEntityLink(candidate) {
      const existing = await read(container, candidate.id, candidate.partitionKey);
      const merged = mergeEntityLink(existing, candidate);
      await container.items.upsert(merged);
      return merged;
    },

    async saveEntityLink(link) {
      await container.items.upsert(link);
      return link;
    },

    async upsertProjection(projection) {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const existing = await read(container, projection.id, projection.partitionKey);
        const document = {
          ...projection,
          createdAt: existing?.createdAt || projection.createdAt,
          status: existing?.status === "claimed" || existing?.status === "completed" ? existing.status : projection.status,
          ...(existing?.claim ? { claim:existing.claim } : {}),
          ...(existing?.completed ? { completed:existing.completed } : {}),
          updatedAt: new Date().toISOString()
        };

        if (!existing) {
          try {
            const { resource } = await container.items.create(document);
            return resource || document;
          } catch (error) {
            if (!isConflict(error) || attempt === 3) throw error;
            continue;
          }
        }

        try {
          const { resource } = await container.item(projection.id, projection.partitionKey).replace(document, {
            accessCondition: { type:"IfMatch", condition:existing._etag }
          });
          return resource || document;
        } catch (error) {
          if (!isPreconditionFailed(error) || attempt === 3) throw error;
        }
      }
      throw new Error("Projection changed repeatedly while the worker was refreshing it");
    },

    async updateEventStatus(event, status, processing = {}) {
      const document = {
        ...event,
        status,
        processing,
        updated: new Date().toISOString()
      };
      await container.items.upsert(document);
      return document;
    }
  };
}

async function read(container, id, partitionKey) {
  try {
    const result = await container.item(id, partitionKey).read();
    return result.resource || null;
  } catch (error) {
    if (error?.statusCode === 404 || error?.code === 404) return null;
    throw error;
  }
}

function assertConfig(config) {
  const required = [
    config?.azure?.serviceBusNamespace,
    config?.azure?.serviceBusQueue,
    config?.azure?.cosmosEndpoint,
    config?.azure?.cosmosDatabase,
    config?.azure?.cosmosContainer
  ];
  if (required.some(value => !value)) {
    throw new Error("Azure worker configuration is incomplete");
  }
}

function isConflict(error) {
  return error?.code === 409 || error?.statusCode === 409;
}

function isPreconditionFailed(error) {
  return error?.code === 412 || error?.statusCode === 412;
}
