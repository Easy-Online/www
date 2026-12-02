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
      name: text(payload.name),
      customerId: idOf(payload.customer),
      email: text(payload.email || payload.contact_email),
      financialStatus: text(payload.financial_status),
      fulfilmentStatus: text(payload.fulfillment_status),
      currency: text(payload.currency),
      subtotal: text(payload.current_subtotal_price || payload.subtotal_price),
      tax: text(payload.current_total_tax || payload.total_tax),
      shipping: orderShipping(payload),
      total: text(payload.current_total_price || payload.total_price),
      lineItems: array(payload.line_items).slice(0, 100).map(item => ({
        id: String(item?.admin_graphql_api_id || item?.id || ""),
        variantId: String(item?.variant_id || ""),
        productId: String(item?.product_id || ""),
        sku: text(item?.sku),
        title: text(item?.title || item?.name),
        quantity: finiteNumber(item?.quantity),
        price: text(item?.price),
        totalDiscount: text(item?.total_discount)
      }))
    };
  }
  if (topic.startsWith("customers/")) {
    return {
      email: text(payload.email),
      phone: text(payload.phone),
      firstName: text(payload.first_name),
      lastName: text(payload.last_name),
      displayName: [text(payload.first_name), text(payload.last_name)].filter(Boolean).join(" "),
      ordersCount: finiteNumber(payload.orders_count),
      totalSpent: text(payload.total_spent),
      currency: text(payload.currency)
    };
  }
  if (topic.startsWith("products/")) {
    return {
      title: text(payload.title),
      status: text(payload.status),
      handle: text(payload.handle),
      vendor: text(payload.vendor),
      productType: text(payload.product_type),
      variants: array(payload.variants).slice(0, 100).map(variant => ({
        id: String(variant?.admin_graphql_api_id || variant?.id || ""),
        sku: text(variant?.sku),
        title: text(variant?.title),
        price: text(variant?.price),
        inventoryQuantity: finiteNumber(variant?.inventory_quantity)
      }))
    };
  }
  if (topic.startsWith("fulfillments/")) {
    return {
      orderId: String(payload.order_id || ""),
      status: text(payload.status),
      trackingCompany: text(payload.tracking_company),
      trackingNumber: text(payload.tracking_number)
    };
  }
  if (topic.startsWith("refunds/")) {
    return {
      orderId: String(payload.order_id || ""),
      note: text(payload.note),
      transactions: array(payload.transactions).slice(0, 50).map(transaction => ({
        id: String(transaction?.id || ""),
        amount: text(transaction?.amount),
        currency: text(transaction?.currency),
        kind: text(transaction?.kind),
        status: text(transaction?.status)
      }))
    };
  }
  return {};
}

function orderShipping(payload = {}) {
  const setAmount = payload?.current_total_shipping_price_set?.shop_money?.amount ||
    payload?.total_shipping_price_set?.shop_money?.amount;
  if (setAmount !== undefined && setAmount !== null && String(setAmount).trim() !== "") {
    return text(setAmount);
  }
  const total = array(payload.shipping_lines).reduce((sum, line) => {
    const value = line?.discounted_price ?? line?.price ?? 0;
    const number = Number(value);
    return sum + (Number.isFinite(number) ? number : 0);
  }, 0);
  return total ? String(total) : "";
}

function array(value) {
  return Array.isArray(value) ? value : [];
}

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function idOf(value) {
  if (!value || typeof value !== "object") return "";
  return String(value.admin_graphql_api_id || value.id || "");
}

function text(value) {
  return String(value ?? "").trim();
}
