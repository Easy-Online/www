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

export function corsHeaders(origin, allowedOrigins = []) {
  if (!origin) return {};
  const allowed = allowedOrigins.includes("*") || allowedOrigins.includes(origin);
  if (!allowed) return {};
  return {
    "access-control-allow-origin": allowedOrigins.includes("*") ? "*" : origin,
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,authorization,x-easy-connect-key",
    "vary": "Origin"
  };
}

export function redact(value) {
  if (!value) return "";
  const text = String(value);
  if (text.length <= 8) return "***";
  return text.slice(0, 4) + "…" + text.slice(-4);
}
