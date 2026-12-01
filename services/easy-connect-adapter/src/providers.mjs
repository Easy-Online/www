function requireValue(value, label) {
  if (!value) throw new Error(label + " is not configured");
  return value;
}

export async function shopifyHealth(config, fetchImpl = fetch) {
  const shop = requireValue(config.shopify.shopDomain, "SHOPIFY_SHOP_DOMAIN");
  const token = requireValue(config.shopify.accessToken, "SHOPIFY_ACCESS_TOKEN");
  const query = "query EasyConnectHealth { shop { name myshopifyDomain } }";
  const response = await fetchImpl(`https://${shop}/admin/api/${config.shopify.apiVersion}/graphql.json`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-shopify-access-token": token
    },
    body: JSON.stringify({ query })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.errors) {
    throw new Error("Shopify Admin API health check failed");
  }
  return {
    ok: true,
    provider: "shopify",
    apiVersion: config.shopify.apiVersion,
    shop: body?.data?.shop?.myshopifyDomain || shop,
    name: body?.data?.shop?.name || ""
  };
}

export async function microsoftToken(config, scope, fetchImpl = fetch) {
  const tenantId = requireValue(config.microsoft.tenantId, "MICROSOFT_TENANT_ID");
  const clientId = requireValue(config.microsoft.clientId, "MICROSOFT_CLIENT_ID");
  const clientSecret = requireValue(config.microsoft.clientSecret, "MICROSOFT_CLIENT_SECRET");
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "client_credentials",
    scope
  });
  const response = await fetchImpl(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || !json.access_token) throw new Error("Microsoft Entra token acquisition failed");
  return json.access_token;
}

export async function d365Health(config, fetchImpl = fetch) {
  const environment = requireValue(config.microsoft.d365EnvironmentUrl, "D365_ENVIRONMENT_URL");
  const token = await microsoftToken(config, environment + "/.default", fetchImpl);
  const response = await fetchImpl(environment + "/api/data/v9.2/WhoAmI", {
    headers: { authorization: "Bearer " + token, accept: "application/json" }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("Dynamics 365 / Dataverse health check failed");
  return { ok: true, provider: "d365", organization: environment, userId: body.UserId || "" };
}

export async function businessCentralHealth(config, fetchImpl = fetch) {
  const token = await microsoftToken(config, "https://api.businesscentral.dynamics.com/.default", fetchImpl);
  const environment = encodeURIComponent(config.microsoft.bcEnvironment || "Production");
  const url = `https://api.businesscentral.dynamics.com/v2.0/${encodeURIComponent(config.microsoft.tenantId)}/${environment}/api/v2.0/companies?$top=1`;
  const response = await fetchImpl(url, {
    headers: { authorization: "Bearer " + token, accept: "application/json" }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("Business Central health check failed");
  return {
    ok: true,
    provider: "business-central",
    environment: config.microsoft.bcEnvironment,
    company: body?.value?.[0]?.displayName || body?.value?.[0]?.name || ""
  };
}
