export function loadConfig(env = process.env) {
  const basePath = normalizePath(env.EASY_CONNECT_BASE_PATH || "/api/easy-connect");
  return Object.freeze({
    port: Number(env.PORT || 8787),
    basePath,
    allowedOrigins: csv(env.EASY_CONNECT_ALLOWED_ORIGINS),
    storeFile: env.EASY_CONNECT_STORE_FILE || "",
    apiKey: env.EASY_CONNECT_API_KEY || "",
    operatorToken: env.EASY_CONNECT_OPERATOR_TOKEN || "",
    projectionToken: env.EASY_CONNECT_PROJECTION_TOKEN || "",
    projectionLeaseMinutes: positiveInteger(env.EASY_CONNECT_PROJECTION_LEASE_MINUTES, 15),
    projectionSessionMinutes: positiveInteger(env.EASY_CONNECT_PROJECTION_SESSION_MINUTES, 60),
    azure: {
      clientId: env.AZURE_CLIENT_ID || "",
      serviceBusNamespace: normalizeServiceBusNamespace(env.AZURE_SERVICEBUS_NAMESPACE || ""),
      serviceBusQueue: env.AZURE_SERVICEBUS_QUEUE || "",
      cosmosEndpoint: trimSlash(env.AZURE_COSMOS_ENDPOINT || ""),
      cosmosDatabase: env.AZURE_COSMOS_DATABASE || "",
      cosmosContainer: env.AZURE_COSMOS_CONTAINER || ""
    },
    worker: {
      maxConcurrentCalls: positiveInteger(env.EASY_CONNECT_WORKER_CONCURRENCY, 4),
      maxDeliveryCountBeforeDeadLetter: positiveInteger(env.EASY_CONNECT_WORKER_MAX_DELIVERIES, 5),
      enableD365Writes: booleanValue(env.EASY_CONNECT_ENABLE_D365_WRITES),
      enableBusinessCentralWrites: booleanValue(env.EASY_CONNECT_ENABLE_BC_WRITES),
      d365CustomerEntitySet: String(env.D365_CUSTOMER_ENTITY_SET || "").trim(),
      d365ExternalKeyColumn: String(env.D365_EXTERNAL_KEY_COLUMN || "").trim()
    },
    shopify: {
      apiVersion: env.SHOPIFY_API_VERSION || "2026-10",
      shopDomain: normalizeShopDomain(env.SHOPIFY_SHOP_DOMAIN || ""),
      accessToken: env.SHOPIFY_ACCESS_TOKEN || "",
      webhookSecret: env.SHOPIFY_WEBHOOK_SECRET || ""
    },
    microsoft: {
      tenantId: env.MICROSOFT_TENANT_ID || "",
      clientId: env.MICROSOFT_CLIENT_ID || "",
      clientSecret: env.MICROSOFT_CLIENT_SECRET || "",
      d365EnvironmentUrl: trimSlash(env.D365_ENVIRONMENT_URL || ""),
      bcEnvironment: env.BC_ENVIRONMENT || "Production",
      bcCompanyId: env.BC_COMPANY_ID || ""
    }
  });
}

function csv(value) {
  return String(value || "").split(",").map(v => v.trim()).filter(Boolean);
}
function trimSlash(value) { return String(value || "").trim().replace(/\/+$/, ""); }
function normalizePath(value) {
  const path = "/" + String(value || "").trim().replace(/^\/+|\/+$/g, "");
  return path === "/" ? "" : path;
}
function booleanValue(value) {
  return ["1", "true", "yes", "on"].includes(String(value || "").trim().toLowerCase());
}
function positiveInteger(value, fallback) {
  const parsed = Number.parseInt(String(value || ""), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
function normalizeServiceBusNamespace(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "";
  return raw.endsWith(".servicebus.windows.net") ? raw : raw + ".servicebus.windows.net";
}
function normalizeShopDomain(value) {
  return String(value || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
}
