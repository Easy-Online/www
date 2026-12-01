import { AzureEventStore, hasAzureDurableConfig } from "./azure-store.mjs";
import { EventStore } from "./store.mjs";

export function createEventStore(config) {
  if (hasAzureDurableConfig(config)) return AzureEventStore.fromConfig(config);
  return new EventStore(config.storeFile);
}
