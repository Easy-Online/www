"use strict";

const crypto = require("node:crypto");
const { app } = require("@azure/functions");
const { TableClient } = require("@azure/data-tables");

const DEFAULT_ORIGINS = [
  "https://www.easyfile.co.za",
  "https://easyfile.co.za",
  "https://easy-online-office.github.io"
];

const BOOKING_TABLE = safeTableName(process.env.EASYFILE_LOGISTICS_BOOKING_TABLE || "EasyFileLogisticsBookings");
const TOKEN_TABLE = safeTableName(process.env.EASYFILE_LOGISTICS_TOKEN_TABLE || "EasyFileLogisticsTokens");
const MANIFEST_TABLE = safeTableName(process.env.EASYFILE_LOGISTICS_MANIFEST_TABLE || "EasyFileLogisticsManifests");
const EXECUTION_TABLE = safeTableName(process.env.EASYFILE_LOGISTICS_EXECUTION_TABLE || "EasyFileLogisticsExecution");
const MAX_BODY = 128 * 1024;

function safeTableName(value) {
  const name = String(value || "").trim();
  return /^[A-Za-z][A-Za-z0-9]{2,62}$/.test(name) ? name : "EasyFileLogisticsBookings";
}

function connectionString() {
  return process.env.EASYFILE_LOGISTICS_STORAGE ||
    process.env.EASYFILE_REFERRALS_STORAGE ||
    process.env.AzureWebJobsStorage || "";
}

function configuredOrigins() {
  return String(process.env.EASYFILE_LOGISTICS_ALLOWED_ORIGINS || process.env.EASYFILE_ALLOWED_ORIGINS || "")
    .split(",").map((x) => x.trim()).filter(Boolean)
    .concat(DEFAULT_ORIGINS)
    .filter((value, index, list) => list.indexOf(value) === index);
}

function cors(request) {
  const origin = request.headers.get("origin") || "";
  const allowed = configuredOrigins();
  return {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0],
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-EasyLogistics-Operator-Token, X-EasyLogistics-Workspace, If-Match",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(request, status, body, extra = {}) {
  return { status, headers: { "Content-Type": "application/json; charset=utf-8", ...cors(request), ...extra }, jsonBody: body };
}

function text(value, max = 500) {
  return String(value ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, max);
}

function workspace(request) {
  return text(request.headers.get("x-easylogistics-workspace") || request.headers.get("x-easy-logistics-workspace") || "default", 80)
    .replace(/[^A-Za-z0-9._-]/g, "-") || "default";
}

function sha(value) {
  return crypto.createHash("sha256").update(String(value || "")).digest("hex");
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || "")); const y = Buffer.from(String(b || ""));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function operatorAuthorised(request) {
  const expected = String(process.env.EASYFILE_LOGISTICS_OPERATOR_TOKEN || "");
  const supplied = request.headers.get("x-easylogistics-operator-token") || request.headers.get("x-easy-logistics-operator-token") || "";
  return expected.length >= 24 && supplied.length >= 24 && safeEqual(sha(expected), sha(supplied));
}

function driverSecret() {
  return String(process.env.EASYFILE_LOGISTICS_DRIVER_TOKEN_SECRET || process.env.EASYFILE_EMAIL_HMAC_SECRET || "");
}

function signDriverToken(payload) {
  const secret = driverSecret();
  if (secret.length < 32) throw new Error("driver_token_secret_not_configured");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return body + "." + sig;
}

function verifyDriverToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const secret = driverSecret();
  if (secret.length < 32) return null;
  const expected = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  if (!safeEqual(expected, sig)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!payload || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}

function bearer(request) {
  const value = request.headers.get("authorization") || "";
  return /^Bearer\s+/i.test(value) ? value.replace(/^Bearer\s+/i, "").trim() : "";
}

async function readJson(request) {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY) {
    const e = new Error("request_too_large"); e.statusCode = 413; throw e;
  }
  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY) {
    const e = new Error("request_too_large"); e.statusCode = 413; throw e;
  }
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    const e = new Error("invalid_json_body"); e.statusCode = 400; throw e;
  }
}

async function table(name, cache) {
  if (!connectionString()) throw new Error("logistics_storage_not_configured");
  if (!globalThis[cache]) {
    globalThis[cache] = (async () => {
      const client = TableClient.fromConnectionString(connectionString(), name);
      try { await client.createTable(); } catch (error) { if (error.statusCode !== 409) throw error; }
      return client;
    })();
  }
  return globalThis[cache];
}
const bookingsTable = () => table(BOOKING_TABLE, "__easyLogisticsBookings");
const tokensTable = () => table(TOKEN_TABLE, "__easyLogisticsTokens");
const manifestsTable = () => table(MANIFEST_TABLE, "__easyLogisticsManifests");
const executionTable = () => table(EXECUTION_TABLE, "__easyLogisticsExecution");

function normalizeBooking(body, ws, id) {
  const source = body.booking || body;
  const bookingId = text(id || source.id || crypto.randomUUID(), 120);
  const publicFields = {
    id: bookingId,
    bookingNo: text(source.bookingNo, 80),
    trackingNo: text(source.trackingNo, 120),
    status: text(source.status || "Booked", 40),
    service: text(source.service, 80),
    customer: text(source.customer, 200),
    deliveryDate: text(source.deliveryDate, 30),
    deliveryAddress: text(source.deliveryAddress, 1000),
    receivedBy: text(source.receivedBy, 200),
    podDate: text(source.podDate, 60),
    podNote: text(source.podNote, 1000)
  };
  const entity = {
    partitionKey: ws,
    rowKey: bookingId,
    bookingNo: publicFields.bookingNo,
    trackingNo: publicFields.trackingNo,
    status: publicFields.status,
    customer: publicFields.customer,
    deliveryDate: publicFields.deliveryDate,
    updatedAt: new Date().toISOString(),
    bookingJson: JSON.stringify({ ...source, id: bookingId }),
    publicJson: JSON.stringify(publicFields)
  };
  return entity;
}

function publicBooking(entity) {
  if (!entity) return null;
  try { return JSON.parse(entity.publicJson || "{}"); } catch { return null; }
}

function fullBooking(entity) {
  if (!entity) return null;
  try { return JSON.parse(entity.bookingJson || "{}"); } catch { return null; }
}

function normalizeManifest(body, ws, id) {
  const source = body.manifest || body;
  const manifestId = text(id || source.id || crypto.randomUUID(), 120);
  return {
    partitionKey: ws,
    rowKey: manifestId,
    driverId: text(source.driverId, 120),
    status: text(source.status || "Planned", 40),
    date: text(source.date, 30),
    updatedAt: new Date().toISOString(),
    manifestJson: JSON.stringify({ ...source, id: manifestId })
  };
}

function normalizeExecution(body, ws, manifestId) {
  const source = body.execution || body;
  return {
    partitionKey: ws,
    rowKey: text(manifestId, 120),
    updatedAt: new Date().toISOString(),
    executionJson: JSON.stringify({ ...source, manifestId })
  };
}

async function getEntity(clientPromise, ws, id) {
  try { return await (await clientPromise()).getEntity(ws, id); }
  catch (error) { if (error.statusCode === 404) return null; throw error; }
}

function listFilter(ws) {
  return "PartitionKey eq '" + ws.replace(/'/g, "''") + "'";
}

app.http("easyLogisticsPreflight", {
  methods: ["OPTIONS"], authLevel: "anonymous", route: "easy-logistics/{*rest}",
  handler: async (request) => {
    const origin = request.headers.get("origin") || "";
    return origin && !configuredOrigins().includes(origin)
      ? json(request, 403, { ok: false, error: "origin_not_allowed" })
      : { status: 204, headers: cors(request) };
  }
});

app.http("easyLogisticsHealth", {
  methods: ["GET"], authLevel: "anonymous", route: "easy-logistics/health",
  handler: async (request) => {
    const issues = [];
    if (!connectionString()) issues.push("storage_not_configured");
    if (String(process.env.EASYFILE_LOGISTICS_OPERATOR_TOKEN || "").length < 24) issues.push("operator_token_not_configured");
    if (driverSecret().length < 32) issues.push("driver_token_secret_not_configured");
    return json(request, issues.length ? 503 : 200, { status: issues.length ? "degraded" : "ok", issues });
  }
});

app.http("easyLogisticsBookings", {
  methods: ["GET", "POST"], authLevel: "anonymous", route: "easy-logistics/bookings",
  handler: async (request) => {
    if (!operatorAuthorised(request)) return json(request, 401, { ok: false, error: "unauthorised" });
    const ws = workspace(request);
    try {
      if (request.method === "POST") {
        const body = await readJson(request);
        const entity = normalizeBooking(body, ws);
        await (await bookingsTable()).upsertEntity(entity, "Replace");
        return json(request, 201, { ok: true, booking: fullBooking(entity) });
      }
      const items = [];
      for await (const e of (await bookingsTable()).listEntities({ queryOptions: { filter: listFilter(ws) } })) {
        items.push(fullBooking(e));
      }
      return json(request, 200, { ok: true, bookings: items.filter(Boolean) });
    } catch (error) {
      return json(request, error.statusCode || 500, { ok: false, error: error.message || "booking_operation_failed" });
    }
  }
});

app.http("easyLogisticsBookingById", {
  methods: ["GET", "PUT", "DELETE"], authLevel: "anonymous", route: "easy-logistics/bookings/{bookingId}",
  handler: async (request) => {
    if (!operatorAuthorised(request)) return json(request, 401, { ok: false, error: "unauthorised" });
    const ws = workspace(request), id = text(request.params.bookingId, 120);
    try {
      if (request.method === "GET") {
        const entity = await getEntity(bookingsTable, ws, id);
        return entity ? json(request, 200, { ok: true, booking: fullBooking(entity) }) : json(request, 404, { ok: false, error: "booking_not_found" });
      }
      if (request.method === "DELETE") {
        await (await bookingsTable()).deleteEntity(ws, id);
        return json(request, 200, { ok: true });
      }
      const body = await readJson(request);
      const entity = normalizeBooking(body, ws, id);
      await (await bookingsTable()).upsertEntity(entity, "Replace");
      return json(request, 200, { ok: true, booking: fullBooking(entity) });
    } catch (error) {
      return json(request, error.statusCode || 500, { ok: false, error: error.statusCode === 404 ? "booking_not_found" : (error.message || "booking_operation_failed") });
    }
  }
});

app.http("easyLogisticsTrackingToken", {
  methods: ["POST"], authLevel: "anonymous", route: "easy-logistics/bookings/{bookingId}/tracking-token",
  handler: async (request) => {
    if (!operatorAuthorised(request)) return json(request, 401, { ok: false, error: "unauthorised" });
    const ws = workspace(request), id = text(request.params.bookingId, 120);
    const booking = await getEntity(bookingsTable, ws, id);
    if (!booking) return json(request, 404, { ok: false, error: "booking_not_found" });
    const token = crypto.randomBytes(24).toString("base64url");
    const tokenHash = sha(token);
    await (await tokensTable()).upsertEntity({
      partitionKey: "tracking", rowKey: tokenHash, workspace: ws, bookingId: id,
      createdAt: new Date().toISOString(), revoked: false
    }, "Replace");
    return json(request, 201, { ok: true, token, trackingPath: "/easy-logistics-track.html?token=" + encodeURIComponent(token) });
  }
});

app.http("easyLogisticsPublicTracking", {
  methods: ["GET"], authLevel: "anonymous", route: "easy-logistics/track/{token}",
  handler: async (request) => {
    const token = text(request.params.token, 200);
    if (token.length < 20) return json(request, 404, { ok: false, error: "tracking_not_found" });
    const entity = await getEntity(tokensTable, "tracking", sha(token));
    if (!entity || entity.revoked) return json(request, 404, { ok: false, error: "tracking_not_found" });
    const booking = await getEntity(bookingsTable, entity.workspace, entity.bookingId);
    if (!booking) return json(request, 404, { ok: false, error: "tracking_not_found" });
    return json(request, 200, { ok: true, shipment: publicBooking(booking) }, { "Cache-Control": "no-store" });
  }
});

app.http("easyLogisticsManifests", {
  methods: ["GET", "POST"], authLevel: "anonymous", route: "easy-logistics/manifests",
  handler: async (request) => {
    if (!operatorAuthorised(request)) return json(request, 401, { ok: false, error: "unauthorised" });
    const ws = workspace(request);
    try {
      if (request.method === "POST") {
        const body = await readJson(request);
        const e = normalizeManifest(body, ws);
        await (await manifestsTable()).upsertEntity(e, "Replace");
        return json(request, 201, { ok: true, manifest: JSON.parse(e.manifestJson) });
      }
      const items = [];
      for await (const e of (await manifestsTable()).listEntities({ queryOptions: { filter: listFilter(ws) } })) items.push(JSON.parse(e.manifestJson));
      return json(request, 200, { ok: true, manifests: items });
    } catch (error) { return json(request, error.statusCode || 500, { ok: false, error: error.message || "manifest_operation_failed" }); }
  }
});

app.http("easyLogisticsExecution", {
  methods: ["PUT"], authLevel: "anonymous", route: "easy-logistics/manifests/{manifestId}/execution",
  handler: async (request) => {
    if (!operatorAuthorised(request)) return json(request, 401, { ok: false, error: "unauthorised" });
    const ws = workspace(request), id = text(request.params.manifestId, 120);
    try {
      const body = await readJson(request);
      const e = normalizeExecution(body, ws, id);
      await (await executionTable()).upsertEntity(e, "Replace");
      return json(request, 200, { ok: true, execution: JSON.parse(e.executionJson) });
    } catch (error) { return json(request, error.statusCode || 500, { ok: false, error: error.message || "execution_save_failed" }); }
  }
});

app.http("easyLogisticsDriverSession", {
  methods: ["POST"], authLevel: "anonymous", route: "easy-logistics/driver/session",
  handler: async (request) => {
    if (!operatorAuthorised(request)) return json(request, 401, { ok: false, error: "unauthorised" });
    try {
      const body = await readJson(request);
      const driverId = text(body.driverId, 120), ws = workspace(request);
      if (!driverId) return json(request, 400, { ok: false, error: "driver_id_required" });
      const ttl = Math.max(300, Math.min(43200, Number(body.ttlSeconds || 28800)));
      const payload = { sub: driverId, workspace: ws, scope: "driver", exp: Math.floor(Date.now() / 1000) + ttl };
      return json(request, 201, { ok: true, token: signDriverToken(payload), expiresAt: new Date(payload.exp * 1000).toISOString() });
    } catch (error) { return json(request, 500, { ok: false, error: error.message || "driver_session_failed" }); }
  }
});

app.http("easyLogisticsDriverManifests", {
  methods: ["GET"], authLevel: "anonymous", route: "easy-logistics/driver/manifests",
  handler: async (request) => {
    const session = verifyDriverToken(bearer(request));
    if (!session || session.scope !== "driver") return json(request, 401, { ok: false, error: "unauthorised" });
    const items = [];
    for await (const e of (await manifestsTable()).listEntities({ queryOptions: { filter: listFilter(session.workspace) } })) {
      if (e.driverId === session.sub) items.push(JSON.parse(e.manifestJson));
    }
    return json(request, 200, { ok: true, manifests: items });
  }
});

app.http("easyLogisticsDriverExecution", {
  methods: ["GET", "PUT"], authLevel: "anonymous", route: "easy-logistics/driver/manifests/{manifestId}/execution",
  handler: async (request) => {
    const session = verifyDriverToken(bearer(request));
    if (!session || session.scope !== "driver") return json(request, 401, { ok: false, error: "unauthorised" });
    const id = text(request.params.manifestId, 120);
    const manifest = await getEntity(manifestsTable, session.workspace, id);
    if (!manifest || manifest.driverId !== session.sub) return json(request, 404, { ok: false, error: "manifest_not_found" });
    if (request.method === "GET") {
      const e = await getEntity(executionTable, session.workspace, id);
      return json(request, 200, { ok: true, execution: e ? JSON.parse(e.executionJson) : null });
    }
    try {
      const body = await readJson(request);
      const e = normalizeExecution(body, session.workspace, id);
      await (await executionTable()).upsertEntity(e, "Replace");
      return json(request, 200, { ok: true, execution: JSON.parse(e.executionJson) });
    } catch (error) { return json(request, error.statusCode || 500, { ok: false, error: error.message || "execution_save_failed" }); }
  }
});

module.exports = {
  safeTableName, workspace, sha, safeEqual, signDriverToken, verifyDriverToken,
  normalizeBooking, publicBooking, fullBooking, normalizeManifest, normalizeExecution, readJson
};
