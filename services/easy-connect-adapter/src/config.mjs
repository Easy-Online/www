export function loadConfig(env = process.env) {
  const basePath = normalizePath(env.EASY_CONNECT_BASE_PATH || "/api/easy-connect");
  return Object.freeze({
    port: Number(env.PORT || 8787),
    basePath,
    allowedOrigins: csv(env.EASY_CONNECT_ALLOWED_ORIGINS),
    storeFile: env.EASY_CONNECT_STORE_FILE || "",
    apiKey: env.EASY_CONNECT_API_KEY || "",
    azure: {
      clientId: env.AZURE_CLIENT_ID || "",
      serviceBusNamespace: normalizeServiceBusNamespace(env.AZURE_SERVICEBUS_NAMESPACE || ""),
      serviceBusQueue: env.AZURE_SERVICEBUS_QUEUE || "",
      cosmosEndpoint: trimSlash(env.AZURE_COSMOS_ENDPOINT || ""),
      cosmosDatabase: env.AZURE_COSMOS_DATABASE || "",
      cosmosContainer: env.AZURE_COSMOS_CONTAINER || ""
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
function normalizeServiceBusNamespace(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "";
  return raw.endsWith(".servicebus.windows.net") ? raw : raw + ".servicebus.windows.net";
}
function normalizeShopDomain(value) {
  return String(value || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
}
