import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyShopifyHmac(rawBody, headerValue, secret) {
  if (!secret || !headerValue) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("base64");
  const supplied = String(headerValue).trim();
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function verifyApiKey(request, expected) {
  if (!expected) return { ok: false, reason: "auth_not_configured" };
  const bearer = request.headers.get("authorization") || "";
  const explicit = request.headers.get("x-easy-connect-key") || "";
  const supplied = bearer.toLowerCase().startsWith("bearer ") ? bearer.slice(7).trim() : explicit.trim();
  if (!supplied) return { ok: false, reason: "missing_credentials" };
  const a = Buffer.from(String(expected));
  const b = Buffer.from(String(supplied));
  return { ok: a.length === b.length && timingSafeEqual(a, b), reason: "invalid_credentials" };
}

export function issueProjectionSessionTicket({ sessionId, secret, minutes = 60 }) {
  if (!sessionId || !secret) throw new Error("sessionId and secret are required");
  const payload = {
    sid: String(sessionId),
    exp: Date.now() + Math.max(Number(minutes) || 60, 1) * 60000
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(encoded).digest("base64url");
  return encoded + "." + signature;
}

export function verifyProjectionSessionTicket(request, secret, sessionId) {
  if (!secret) return { ok:false, reason:"auth_not_configured" };
  const ticket = String(request.headers.get("x-easyfile-sync-ticket") || "").trim();
  if (!ticket) return { ok:false, reason:"missing_credentials" };
  const [encoded, signature, extra] = ticket.split(".");
  if (!encoded || !signature || extra !== undefined) return { ok:false, reason:"invalid_credentials" };
  const expected = createHmac("sha256", secret).update(encoded).digest("base64url");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok:false, reason:"invalid_credentials" };
  let payload;
  try { payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")); }
  catch { return { ok:false, reason:"invalid_credentials" }; }
  if (!payload || payload.sid !== String(sessionId || "")) return { ok:false, reason:"invalid_credentials" };
  if (!Number.isFinite(Number(payload.exp)) || Number(payload.exp) <= Date.now()) return { ok:false, reason:"expired_credentials" };
  return { ok:true, payload };
}

export function corsHeaders(origin, allowedOrigins = []) {
  if (!origin) return {};
  const allowed = allowedOrigins.includes("*") || allowedOrigins.includes(origin);
  if (!allowed) return {};
  return {
    "access-control-allow-origin": allowedOrigins.includes("*") ? "*" : origin,
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,authorization,x-easy-connect-key,x-easyfile-session-id,x-easyfile-sync-ticket",
    "vary": "Origin"
  };
}

export function redact(value) {
  if (!value) return "";
  const text = String(value);
  if (text.length <= 8) return "***";
  return text.slice(0, 4) + "…" + text.slice(-4);
}
