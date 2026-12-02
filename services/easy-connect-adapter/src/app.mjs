import { corsHeaders, issueProjectionSessionTicket, verifyApiKey, verifyProjectionSessionTicket, verifyShopifyHmac } from "./security.mjs";
import { shopifyHealth, d365Health, businessCentralHealth } from "./providers.mjs";
import { normaliseShopifyEvent } from "./normalise.mjs";

export function createApp({ config, store, fetchImpl = fetch }) {
  return async function handle(request) {
    const url = new URL(request.url);
    const path = stripBase(url.pathname, config.basePath);
    const cors = corsHeaders(request.headers.get("origin"), config.allowedOrigins);

    if (request.method === "OPTIONS") {
      return response(204, null, cors);
    }
    if (path === null) return response(404, { error: "not_found" }, cors);

    try {
      const protectedRoute = path === "/health" || path === "/sync" || path === "/sync/status";
      const operatorRoute = path === "/control-plane" || path.startsWith("/control-plane/");
      const projectionSessionRoute = path === "/projection-session";
      const projectionRoute = path === "/projections" || path.startsWith("/projections/");
      if (protectedRoute) {
        const serviceAuth = verifyApiKey(request, config.apiKey);
        const operatorAuth = verifyApiKey(request, config.operatorToken);
        if (!serviceAuth.ok && !operatorAuth.ok) {
          const unconfigured = serviceAuth.reason === "auth_not_configured" && operatorAuth.reason === "auth_not_configured";
          return response(unconfigured ? 503 : 401, { error: unconfigured ? "auth_not_configured" : "invalid_credentials" }, cors);
        }
      }
      if (operatorRoute) {
        const auth = verifyApiKey(request, config.operatorToken);
        if (!auth.ok) {
          const status = auth.reason === "auth_not_configured" ? 503 : 401;
          return response(status, { error: auth.reason }, cors);
        }
      }
      if (projectionSessionRoute) {
        const auth = verifyApiKey(request, config.projectionToken);
        if (!auth.ok) {
          const status = auth.reason === "auth_not_configured" ? 503 : 401;
          return response(status, { error: auth.reason }, cors);
        }
      }
      if (projectionRoute) {
        const sessionId = request.headers.get("x-easyfile-session-id") || "";
        const auth = verifyProjectionSessionTicket(request, config.projectionToken, sessionId);
        if (!auth.ok) {
          const status = auth.reason === "auth_not_configured" ? 503 : 401;
          return response(status, { error: auth.reason }, cors);
        }
      }
      if (request.method === "POST" && path === "/projection-session") {
        const sessionId = request.headers.get("x-easyfile-session-id") || "";
        if (!sessionId) return response(400, { error:"request_error", message:"x-easyfile-session-id is required" }, cors);
        const ticket = issueProjectionSessionTicket({
          sessionId,
          secret:config.projectionToken,
          minutes:config.projectionSessionMinutes
        });
        return response(200, {
          authenticated:true,
          ticket,
          expiresAt:new Date(Date.now() + config.projectionSessionMinutes * 60000).toISOString()
        }, cors);
      }
      if (request.method === "GET" && path === "/health") {
        return await handleHealth(url.searchParams.get("provider"), config, fetchImpl, cors);
      }
      if (request.method === "GET" && path === "/sync/status") {
        return response(200, await store.status(), cors);
      }
      if (request.method === "POST" && path === "/sync") {
        const body = await request.json().catch(() => ({}));
        const status = await store.status();
        return response(202, {
          accepted: true,
          rules: Array.isArray(body.rules) ? body.rules : [],
          records: status.records,
          message: "Sync request accepted. Webhook-driven Shopify events are available through /sync/status."
        }, cors);
      }
      if (request.method === "GET" && path === "/control-plane") {
        return response(200, await store.controlPlaneSnapshot(), cors);
      }
      if (request.method === "POST" && path === "/control-plane/mappings") {
        const body = await request.json().catch(() => ({}));
        const result = await store.updateEntityLinkTarget({
          id: body.id,
          partitionKey: body.partitionKey,
          provider: body.provider,
          target: body.target,
          approvedBy: "operator"
        });
        return response(200, { updated: true, mapping: result }, cors);
      }
      if (request.method === "POST" && path === "/control-plane/retry") {
        const body = await request.json().catch(() => ({}));
        const result = await store.retryEvent({
          id: body.id,
          partitionKey: body.partitionKey
        });
        return response(202, { accepted: true, ...result }, cors);
      }
      if (request.method === "GET" && path === "/projections") {
        const sessionId = request.headers.get("x-easyfile-session-id") || "";
        if (!sessionId) return response(400, { error:"request_error", message:"x-easyfile-session-id is required" }, cors);
        const projections = await store.listProjections({ sessionId, limit:url.searchParams.get("limit") || 100 });
        return response(200, { projections }, cors);
      }
      if (request.method === "POST" && path === "/projections/claim") {
        const sessionId = request.headers.get("x-easyfile-session-id") || "";
        const body = await request.json().catch(() => ({}));
        const projection = await store.claimProjection({
          id:body.id,
          partitionKey:body.partitionKey,
          sessionId,
          leaseMinutes:config.projectionLeaseMinutes
        });
        return response(200, { claimed:true, projection }, cors);
      }
      if (request.method === "POST" && path === "/projections/release") {
        const sessionId = request.headers.get("x-easyfile-session-id") || "";
        const body = await request.json().catch(() => ({}));
        const projection = await store.releaseProjection({
          id:body.id,
          partitionKey:body.partitionKey,
          sessionId
        });
        return response(200, { released:true, projection }, cors);
      }
      if (request.method === "POST" && path === "/projections/complete") {
        const sessionId = request.headers.get("x-easyfile-session-id") || "";
        const body = await request.json().catch(() => ({}));
        const projection = await store.completeProjection({
          id:body.id,
          partitionKey:body.partitionKey,
          sessionId,
          easyFileId:body.easyFileId,
          module:body.module
        });
        return response(200, { completed:true, projection }, cors);
      }
      if (request.method === "POST" && path.startsWith("/webhooks/shopify/")) {
        return await handleShopifyWebhook(request, path, config, store, cors);
      }
      return response(404, { error: "not_found" }, cors);
    } catch (error) {
      const status = Number(error?.statusCode) || 500;
      return response(status, {
        error: status >= 500 ? "adapter_error" : "request_error",
        message: String(error?.message || "Easy Connect request failed")
      }, cors);
    }
  };
}

async function handleHealth(provider, config, fetchImpl, cors) {
  let result;
  if (provider === "shopify") result = await shopifyHealth(config, fetchImpl);
  else if (provider === "d365") result = await d365Health(config, fetchImpl);
  else if (provider === "business-central") result = await businessCentralHealth(config, fetchImpl);
  else return response(400, { error: "unsupported_provider" }, cors);
  return response(200, result, cors);
}

async function handleShopifyWebhook(request, path, config, store, cors) {
  const raw = Buffer.from(await request.arrayBuffer());
  const hmac = request.headers.get("x-shopify-hmac-sha256");
  if (!verifyShopifyHmac(raw, hmac, config.shopify.webhookSecret)) {
    return response(401, { error: "invalid_webhook_signature" }, cors);
  }

  const topicHeader = request.headers.get("x-shopify-topic") || "";
  const topicPath = decodeURIComponent(path.slice("/webhooks/shopify/".length)).replaceAll("-", "/");
  const topic = topicHeader || topicPath;
  const shopDomain = request.headers.get("x-shopify-shop-domain") || "";
  const webhookId = request.headers.get("x-shopify-webhook-id") || "";
  const eventId = request.headers.get("x-shopify-event-id") || "";
  const apiVersion = request.headers.get("x-shopify-api-version") || "";
  const triggeredAt = request.headers.get("x-shopify-triggered-at") || "";
  const dedupeId = webhookId || eventId || "";

  let payload;
  try { payload = JSON.parse(raw.toString("utf8")); }
  catch { return response(400, { error: "invalid_json" }, cors); }

  const event = normaliseShopifyEvent({ topic, shopDomain, webhookId, eventId, payload, apiVersion, triggeredAt });
  const result = await store.addEvent(event, dedupeId);
  return response(result.duplicate ? 200 : 202, {
    accepted: true,
    duplicate: result.duplicate,
    id: event.id,
    topic
  }, cors);
}

function stripBase(pathname, basePath) {
  if (!basePath) return pathname || "/";
  if (pathname === basePath) return "/";
  if (!pathname.startsWith(basePath + "/")) return null;
  return pathname.slice(basePath.length);
}

function response(status, body, extraHeaders = {}) {
  const headers = { ...extraHeaders };
  if (body !== null) headers["content-type"] = "application/json; charset=utf-8";
  return new Response(body === null ? null : JSON.stringify(body), { status, headers });
}
