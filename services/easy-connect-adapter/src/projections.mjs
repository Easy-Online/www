import { createHash } from "node:crypto";

export function buildEasyFileProjection(event, entityLink) {
  if (!event || !entityLink) throw new Error("event and entityLink are required");

  const type = projectionType(event.entity);
  if (!type) return null;

  const now = new Date().toISOString();
  const data = projectionData(event);
  return {
    id: "projection-" + createHash("sha256").update(entityLink.id + ":" + type).digest("hex"),
    documentType: "easyfile-projection",
    partitionKey: entityLink.partitionKey,
    projectionType: type,
    sourceLinkId: entityLink.id,
    source: entityLink.source,
    status: "ready",
    data,
    createdAt: now,
    updatedAt: now
  };
}

function projectionType(entity) {
  if (entity === "Order") return "sales-order";
  if (entity === "Customer") return "crm-contact";
  if (entity === "Product") return "inventory-item";
  return null;
}

function projectionData(event) {
  const summary = event.summary || {};

  if (event.entity === "Order") {
    return {
      externalOrderId: event.sourceId || event.id || "",
      orderNumber: summary.name || "",
      customerExternalId: summary.customerId || "",
      customerEmail: summary.email || "",
      currency: summary.currency || "",
      subtotal: summary.subtotal || "",
      tax: summary.tax || "",
      shipping: summary.shipping || "",
      total: summary.total || "",
      financialStatus: summary.financialStatus || "",
      fulfilmentStatus: summary.fulfilmentStatus || "",
      items: Array.isArray(summary.lineItems) ? summary.lineItems : []
    };
  }

  if (event.entity === "Customer") {
    return {
      externalCustomerId: event.sourceId || event.id || "",
      firstName: summary.firstName || "",
      lastName: summary.lastName || "",
      displayName: summary.displayName || "",
      email: summary.email || "",
      phone: summary.phone || "",
      currency: summary.currency || ""
    };
  }

  if (event.entity === "Product") {
    return {
      externalProductId: event.sourceId || event.id || "",
      title: summary.title || "",
      handle: summary.handle || "",
      vendor: summary.vendor || "",
      productType: summary.productType || "",
      status: summary.status || "",
      variants: Array.isArray(summary.variants) ? summary.variants : []
    };
  }

  return {};
}
