import { createHash } from "node:crypto";

const LINKABLE = new Set(["Order", "Customer", "Product"]);

export function buildEntityLinkCandidate(event) {
  if (!event || event.provider !== "shopify" || !LINKABLE.has(event.entity)) return null;
  const sourceId = String(event.id || "").trim();
  const shopDomain = String(event.shopDomain || "").trim().toLowerCase();
  if (!sourceId || !shopDomain) return null;

  const entityType = event.entity.toLowerCase();
  const sourceKey = `shopify:${shopDomain}:${entityType}:${sourceId}`;
  return {
    id: "link-" + createHash("sha256").update(sourceKey).digest("hex"),
    documentType: "entity-link",
    partitionKey: `link:${shopDomain}`,
    source: {
      provider: "shopify",
      tenant: shopDomain,
      entityType,
      id: sourceId
    },
    targets: {
      easyFile: null,
      dynamics365: null,
      businessCentral: null
    },
    sourceKey,
    createdAt: event.updated || new Date().toISOString(),
    updatedAt: event.updated || new Date().toISOString()
  };
}

export function mergeEntityLink(existing, candidate) {
  if (!existing) return candidate;
  return {
    ...candidate,
    createdAt: existing.createdAt || candidate.createdAt,
    targets: {
      ...candidate.targets,
      ...(existing.targets || {})
    },
    approvals: {
      ...(candidate.approvals || {}),
      ...(existing.approvals || {})
    },
    updatedAt: candidate.updatedAt
  };
}
