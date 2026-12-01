import { buildEntityLinkCandidate } from "./entity-links.mjs";
import { buildEasyFileProjection } from "./projections.mjs";
import {
  buildBusinessCentralOrderPlan,
  buildDataverseCustomerPlan,
  executeBusinessCentralOrderPlan,
  executeDataverseCustomerPlan
} from "./downstream.mjs";

export async function orchestrateEvent(event, { repository, config, fetchImpl = fetch } = {}) {
  validateEvent(event);
  if (!repository) throw new Error("repository is required");

  const candidate = buildEntityLinkCandidate({
    ...event,
    id: event.sourceId || event.id
  });

  if (!candidate) {
    await repository.updateEventStatus(event, "ignored", { reason: "unsupported_entity" });
    return { disposition: "complete", status: "ignored", reason: "unsupported_entity" };
  }

  const entityLink = await repository.ensureEntityLink(candidate);
  const projection = buildEasyFileProjection(event, entityLink);
  if (projection) await repository.upsertProjection(projection);

  const downstream = [];
  const d365Plan = buildDataverseCustomerPlan(event, entityLink, config);
  if (d365Plan) {
    const result = await executeDataverseCustomerPlan(d365Plan, config, fetchImpl);
    downstream.push(result);
    const operatorApproved = entityLink.approvals?.dynamics365?.status === "approved" &&
      Boolean(entityLink.targets?.dynamics365?.id);
    if (result.executed && result.id && !operatorApproved) {
      entityLink.targets.dynamics365 = { id: result.id };
      entityLink.updatedAt = new Date().toISOString();
      await repository.saveEntityLink(entityLink);
    }
  }

  const bcPlan = buildBusinessCentralOrderPlan(event, entityLink, config);
  if (bcPlan) {
    const result = await executeBusinessCentralOrderPlan(bcPlan, config, fetchImpl);
    downstream.push(result);
    if (result.executed && result.id) {
      entityLink.targets.businessCentral = { id: result.id, number: result.number || "" };
      entityLink.updatedAt = new Date().toISOString();
      await repository.saveEntityLink(entityLink);
    }
  }

  await repository.updateEventStatus(event, "success", {
    projectionId: projection?.id || null,
    downstream
  });

  return {
    disposition: "complete",
    status: "success",
    projection,
    entityLink,
    downstream
  };
}

function validateEvent(event) {
  if (!event || typeof event !== "object") {
    const error = new Error("Service Bus message body is not an event object");
    error.permanent = true;
    throw error;
  }
  if (event.provider !== "shopify") {
    const error = new Error("Unsupported provider: " + String(event.provider || "unknown"));
    error.permanent = true;
    throw error;
  }
  if (!event.entity || !event.sourceId) {
    const error = new Error("Event is missing entity or sourceId");
    error.permanent = true;
    throw error;
  }
}
