import { loadConfig } from "./config.mjs";
import { orchestrateEvent } from "./orchestrator.mjs";
import { createWorkerRuntime } from "./worker-runtime.mjs";

const config = loadConfig();
const runtime = createWorkerRuntime(config);

const subscription = runtime.receiver.subscribe({
  processMessage: async message => {
    try {
      const event = message.body;
      await orchestrateEvent(event, { repository: runtime.repository, config });
      await runtime.receiver.completeMessage(message);
    } catch (error) {
      const deliveryCount = Number(message.deliveryCount || 0);
      const shouldDeadLetter = Boolean(error?.permanent) ||
        deliveryCount >= config.worker.maxDeliveryCountBeforeDeadLetter;

      if (shouldDeadLetter) {
        if (message.body && typeof message.body === "object") {
          await runtime.repository.updateEventStatus(message.body, "dead-lettered", {
            reason: error?.permanent ? "PermanentProcessingError" : "RetryLimitReached",
            message: String(error?.message || "Easy Connect worker failure").slice(0, 500),
            deliveryCount
          });
        }
        await runtime.receiver.deadLetterMessage(message, {
          deadLetterReason: error?.permanent ? "PermanentProcessingError" : "RetryLimitReached",
          deadLetterErrorDescription: String(error?.message || "Easy Connect worker failure").slice(0, 1024)
        });
        console.error("Dead-lettered Easy Connect message:", error);
      } else {
        if (message.body && typeof message.body === "object") {
          await runtime.repository.updateEventStatus(message.body, "retrying", {
            reason: "RetryableProcessingError",
            message: String(error?.message || "Easy Connect worker failure").slice(0, 500),
            deliveryCount
          });
        }
        await runtime.receiver.abandonMessage(message);
        console.error("Abandoned Easy Connect message for retry:", error);
      }
    }
  },
  processError: async args => {
    console.error("Easy Connect worker receiver error:", args.error);
  }
}, {
  autoCompleteMessages: false,
  maxConcurrentCalls: config.worker.maxConcurrentCalls
});

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down Easy Connect worker.`);
  try { await subscription.close(); }
  finally {
    await runtime.close();
    process.exit(0);
  }
}

process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));

console.log("Easy Connect orchestration worker started.");
