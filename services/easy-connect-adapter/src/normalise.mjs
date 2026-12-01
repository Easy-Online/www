const ROUTES = Object.freeze({
  "orders/create": { entity: "Order", route: "Shopify → Easy Sales Order" },
  "orders/updated": { entity: "Order", route: "Shopify → Easy Sales Order" },
  "fulfillments/create": { entity: "Fulfilment", route: "Shopify fulfilment → EasyFile" },
  "refunds/create": { entity: "Refund", route: "Shopify refund → EasyFile / Business Central" },
  "customers/create": { entity: "Customer", route: "Shopify → Easy CRM" },
  "customers/update": { entity: "Customer", route: "Shopify → Easy CRM" },
  "products/create": { entity: "Product", route: "Shopify → Easy Inventory mapping" },
  "products/update": { entity: "Product", route: "Shopify → Easy Inventory mapping" }
});

export function normaliseShopifyEvent({ topic, shopDomain, webhookId, eventId, payload, apiVersion, triggeredAt }) {
  const mapping = ROUTES[topic] || { entity: "Shopify event", route: "Shopify → Easy Connect" };
  const externalId = payload?.admin_graphql_api_id || payload?.id || webhookId || eventId || "unknown";
  return {
    id: String(externalId),
    provider: "shopify",
    topic,
    entity: mapping.entity,
    route: mapping.route,
    status: "pending",
    shopDomain,
    webhookId: webhookId || "",
    eventId: eventId || "",
    apiVersion: apiVersion || "",
    triggeredAt: triggeredAt || "",
    updated: new Date().toISOString(),
    summary: buildSummary(topic, payload)
  };
}

function buildSummary(topic, payload = {}) {
  if (topic.startsWith("orders/")) {
    return {
      name: payload.name || "",
      email: payload.email || payload.contact_email || "",
      financialStatus: payload.financial_status || "",
      fulfilmentStatus: payload.fulfillment_status || "",
      currency: payload.currency || "",
      total: payload.current_total_price || payload.total_price || ""
    };
  }
  if (topic.startsWith("customers/")) {
    return { email: payload.email || "", firstName: payload.first_name || "", lastName: payload.last_name || "" };
  }
  if (topic.startsWith("products/")) {
    return { title: payload.title || "", status: payload.status || "", handle: payload.handle || "" };
  }
  return {};
}
