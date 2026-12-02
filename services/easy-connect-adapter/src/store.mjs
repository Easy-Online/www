import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { buildEntityLinkCandidate, mergeEntityLink } from "./entity-links.mjs";

const EMPTY = { events: [], entityLinks: [], projections: [], processedIds: [], updatedAt: null };

export class EventStore {
  constructor(file = "") {
    this.file = file;
    this.memory = structuredClone(EMPTY);
    this.writeChain = Promise.resolve();
  }

  async read() {
    if (!this.file) return structuredClone(this.memory);
    try {
      return JSON.parse(await readFile(this.file, "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") return structuredClone(EMPTY);
      throw error;
    }
  }

  async transaction(mutator) {
    const operation = this.writeChain.catch(() => undefined).then(async () => {
      const state = await this.read();
      const next = await mutator(state) || state;
      next.updatedAt = new Date().toISOString();
      if (this.file) {
        await mkdir(dirname(this.file), { recursive: true });
        await writeFile(this.file, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
      } else {
        this.memory = structuredClone(next);
      }
      return structuredClone(next);
    });
    this.writeChain = operation.then(() => undefined, () => undefined);
    return operation;
  }

  async addEvent(event, dedupeId) {
    let duplicate = false;
    const state = await this.transaction(current => {
      current.events ||= [];
      current.processedIds ||= [];
      if (dedupeId && current.processedIds.includes(dedupeId)) {
        duplicate = true;
        return current;
      }
      current.events.unshift(event);
      const candidate = buildEntityLinkCandidate(event);
      if (candidate) {
        current.entityLinks ||= [];
        const index = current.entityLinks.findIndex(link => link.id === candidate.id);
        const existing = index >= 0 ? current.entityLinks[index] : null;
        const merged = mergeEntityLink(existing, candidate);
        if (index >= 0) current.entityLinks[index] = merged;
        else current.entityLinks.unshift(merged);
        current.entityLinks = current.entityLinks.slice(0, 1000);
      }
      current.events = current.events.slice(0, 500);
      if (dedupeId) {
        current.processedIds.unshift(dedupeId);
        current.processedIds = current.processedIds.slice(0, 2000);
      }
      return current;
    });
    return { duplicate, state };
  }

  async listProjections({ sessionId = "", limit = 100 } = {}) {
    const state = await this.read();
    const now = Date.now();
    return (state.projections || [])
      .filter(projection => isProjectionVisible(projection, sessionId, now))
      .sort((a, b) => String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")))
      .slice(0, Math.min(Math.max(Number(limit) || 100, 1), 200))
      .map(projection => structuredClone(projection));
  }

  async claimProjection({ id, sessionId, leaseMinutes = 15 }) {
    if (!id || !sessionId) throw badRequest("id and sessionId are required");
    let claimed = null;
    await this.transaction(current => {
      current.projections ||= [];
      const index = current.projections.findIndex(item => item.id === id);
      if (index < 0) throw notFound("Projection not found");
      const projection = current.projections[index];
      assertProjectionClaimable(projection, sessionId);
      const now = new Date();
      projection.status = "claimed";
      projection.claim = {
        sessionId,
        claimedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + Math.max(Number(leaseMinutes) || 15, 1) * 60000).toISOString()
      };
      projection.updatedAt = now.toISOString();
      claimed = structuredClone(projection);
      return current;
    });
    return claimed;
  }

  async releaseProjection({ id, sessionId }) {
    if (!id || !sessionId) throw badRequest("id and sessionId are required");
    let released = null;
    await this.transaction(current => {
      const projection = (current.projections || []).find(item => item.id === id);
      if (!projection) throw notFound("Projection not found");
      assertClaimOwner(projection, sessionId);
      projection.status = "ready";
      projection.claim = null;
      projection.updatedAt = new Date().toISOString();
      released = structuredClone(projection);
      return current;
    });
    return released;
  }

  async completeProjection({ id, sessionId, easyFileId, module }) {
    if (!id || !sessionId || !easyFileId || !module) throw badRequest("id, sessionId, easyFileId and module are required");
    let completed = null;
    await this.transaction(current => {
      current.projections ||= [];
      current.entityLinks ||= [];
      const projection = current.projections.find(item => item.id === id);
      if (!projection) throw notFound("Projection not found");

      if (projection.status === "completed") {
        assertMatchingCompletion(projection, sessionId, easyFileId, module);
      } else {
        assertClaimOwner(projection, sessionId);
        projection.status = "completed";
        projection.claim = null;
        projection.completed = {
          sessionId,
          module: String(module),
          easyFileId: String(easyFileId),
          completedAt: new Date().toISOString()
        };
        projection.updatedAt = projection.completed.completedAt;
      }

      const link = current.entityLinks.find(item => item.id === projection.sourceLinkId);
      if (!link) throw notFound("Projection entity link not found");
      link.targets ||= {};
      link.approvals ||= {};
      link.targets.easyFile = { id: String(easyFileId), module: String(module) };
      link.approvals.easyFile = {
        status: "claimed",
        approvedBy: "easyfile-session",
        approvedAt: projection.completed.completedAt
      };
      link.updatedAt = projection.completed.completedAt;
      completed = structuredClone(projection);
      return current;
    });
    return completed;
  }

  async controlPlaneSnapshot() {
    const state = await this.read();
    return buildSnapshot(state.events || [], state.entityLinks || [], state.projections || []);
  }

  async updateEntityLinkTarget({ id, provider, target, approvedBy = "operator" }) {
    validateTargetProvider(provider);
    let updated = null;
    await this.transaction(current => {
      current.entityLinks ||= [];
      const index = current.entityLinks.findIndex(link => link.id === id);
      if (index < 0) throw notFound("Entity link not found");
      const link = current.entityLinks[index];
      link.targets ||= {};
      link.approvals ||= {};
      link.targets[provider] = target && target.id ? {
        id: String(target.id),
        ...(target.number ? { number: String(target.number) } : {})
      } : null;
      link.approvals[provider] = {
        status: target && target.id ? "approved" : "cleared",
        approvedAt: new Date().toISOString(),
        approvedBy
      };
      link.updatedAt = new Date().toISOString();
      updated = structuredClone(link);
      return current;
    });
    return updated;
  }

  async retryEvent({ id }) {
    let event = null;
    await this.transaction(current => {
      const index = (current.events || []).findIndex(item => item.id === id);
      if (index < 0) throw notFound("Event not found");
      if (!["failed", "retrying", "dead-lettered"].includes(current.events[index].status)) {
        throw conflict("Only failed, retrying or dead-lettered events can be retried");
      }
      current.events[index] = {
        ...current.events[index],
        status: "pending",
        error: null,
        processing: { retryRequestedAt: new Date().toISOString(), queued: false },
        updated: new Date().toISOString()
      };
      event = structuredClone(current.events[index]);
      return current;
    });
    return { queued: false, event };
  }

  async status() {
    const state = await this.read();
    const records = state.events || [];
    return {
      records,
      updatedAt: state.updatedAt,
      counts: {
        success: records.filter(x => x.status === "success").length,
        pending: records.filter(x => x.status === "pending").length,
        failed: records.filter(x => x.status === "failed").length
      }
    };
  }
}

function buildSnapshot(events, mappings, projections) {
  const unresolved = mappings.filter(link => !isMappingResolved(link));
  return {
    backend: "local",
    generatedAt: new Date().toISOString(),
    counts: {
      mappings: mappings.length,
      unresolved: unresolved.length,
      projections: projections.length,
      failed: events.filter(event => event.status === "failed").length,
      deadLettered: events.filter(event => event.status === "dead-lettered").length,
      retrying: events.filter(event => event.status === "retrying").length
    },
    mappings: mappings.slice(0, 200),
    projections: projections.slice(0, 200),
    exceptions: events.filter(event => ["failed", "dead-lettered", "retrying"].includes(event.status)).slice(0, 200)
  };
}

function validateTargetProvider(provider) {
  if (!["easyFile", "dynamics365", "businessCentral", "businessCentralCustomer"].includes(provider)) {
    const error = new Error("Unsupported mapping target");
    error.statusCode = 400;
    throw error;
  }
}

function notFound(message) {
  const error = new Error(message);
  error.statusCode = 404;
  return error;
}

function isMappingResolved(link) {
  const targets = link?.targets || {};
  const type = String(link?.source?.entityType || "").toLowerCase();
  if (type === "customer") return Boolean(targets.easyFile && targets.dynamics365 && targets.businessCentralCustomer);
  if (type === "order") return Boolean(targets.easyFile && targets.businessCentral);
  if (type === "product") return Boolean(targets.easyFile && targets.businessCentral);
  return Boolean(targets.easyFile);
}

function conflict(message) {
  const error = new Error(message);
  error.statusCode = 409;
  return error;
}

function isProjectionVisible(projection, sessionId, now = Date.now()) {
  if (!projection || projection.status === "completed") return false;
  if (projection.status === "ready") return true;
  if (projection.status !== "claimed") return false;
  const expiresAt = Date.parse(projection.claim?.expiresAt || "");
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return true;
  return Boolean(sessionId && projection.claim?.sessionId === sessionId);
}

function assertProjectionClaimable(projection, sessionId) {
  if (projection.status === "completed") throw conflict("Projection is already completed");
  if (projection.status === "ready") return;
  if (projection.status !== "claimed") throw conflict("Projection is not claimable");
  const expiresAt = Date.parse(projection.claim?.expiresAt || "");
  const expired = !Number.isFinite(expiresAt) || expiresAt <= Date.now();
  const sameSession = projection.claim?.sessionId === sessionId;
  if (!expired && !sameSession) throw conflict("Projection is currently claimed by another session");
}

function assertClaimOwner(projection, sessionId) {
  if (projection.status !== "claimed" || projection.claim?.sessionId !== sessionId) {
    throw conflict("Projection is not claimed by this session");
  }
  const expiresAt = Date.parse(projection.claim?.expiresAt || "");
  if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) {
    throw conflict("Projection claim has expired");
  }
}

function assertMatchingCompletion(projection, sessionId, easyFileId, module) {
  const completed = projection?.completed;
  if (!completed ||
      completed.sessionId !== String(sessionId) ||
      completed.easyFileId !== String(easyFileId) ||
      completed.module !== String(module)) {
    throw conflict("Projection was already completed with different acknowledgement details");
  }
}
