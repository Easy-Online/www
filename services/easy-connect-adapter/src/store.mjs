import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";\nimport { buildEntityLinkCandidate, mergeEntityLink } from "./entity-links.mjs";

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
