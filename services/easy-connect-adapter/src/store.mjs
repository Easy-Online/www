import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { buildEntityLinkCandidate, mergeEntityLink } from "./entity-links.mjs";

const EMPTY = { events: [], entityLinks: [], processedIds: [], updatedAt: null };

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
    this.writeChain = this.writeChain.then(async () => {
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
    return this.writeChain;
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
  const unresolved = mappings.filter(link => {
    const targets = link.targets || {};
    return !targets.easyFile || !targets.dynamics365 || !targets.businessCentral;
  });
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
