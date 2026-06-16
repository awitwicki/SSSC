// Engine-independent session cache — no Node fs, no SQLite.
// The store (persistence layer) is injected: { read(key)->string|null, write(key,string) }.

import { sha256hex } from "./Sha256.js";

/**
 * makeSessionId(rFilter, gFilter, bFilter, lp1, lp2, cameraLabel) -> 8-char hex string
 *
 * Stable, deterministic session identifier derived from filter/camera configuration.
 * Ported from reference/sssc_upstream.py lines 406-443.
 * Builds a canonical JSON array key and takes the first 8 hex chars of its SHA-256.
 */
export function makeSessionId(rFilter, gFilter, bFilter, lp1, lp2, cameraLabel = "") {
  const parts = [rFilter, gFilter, bFilter, lp1, lp2, String(cameraLabel).trim()];
  const key = "[" + parts.map((s) => JSON.stringify(s)).join(", ") + "]"; // matches Python json.dumps default separators
  return sha256hex(key).slice(0, 8);
}

/**
 * SessionCache — JSON-backed cache for SystemResponse objects.
 *
 * Persistence is fully delegated to the injected store, making this
 * engine-independent (Node, PixInsight V8, or any in-memory test store).
 */
export class SessionCache {
  /**
   * @param {{ read(key: string): string|null, write(key: string, value: string): void }} store
   */
  constructor(store) {
    this._store = store;
  }

  /** Persist a SystemResponse. Multiple saves for the same session_id are appended. */
  save(sr) {
    const key = sr.session_id;
    const raw = this._store.read(key);
    const arr = raw !== null ? JSON.parse(raw) : [];
    arr.push(sr);
    this._store.write(key, JSON.stringify(arr));
  }

  /**
   * Return the entry with the newest ISO timestamp for the given sessionId.
   * Falls back to the last-appended entry on ties or missing timestamps.
   * Returns null if no entries exist.
   */
  loadLatest(sessionId) {
    const arr = this.loadAll(sessionId);
    if (arr.length === 0) return null;
    // String comparison works correctly for ISO 8601 timestamps.
    let best = arr[0];
    for (let i = 1; i < arr.length; i++) {
      const ts = arr[i].timestamp ?? "";
      const bestTs = best.timestamp ?? "";
      if (ts >= bestTs) best = arr[i];
    }
    return best;
  }

  /** Return all stored entries for the given sessionId (or [] if none). */
  loadAll(sessionId) {
    const raw = this._store.read(sessionId);
    if (raw === null) return [];
    return JSON.parse(raw);
  }

  /** Return the number of stored entries for the given sessionId. */
  sessionCount(sessionId) {
    return this.loadAll(sessionId).length;
  }
}

// Dual-export shim for CommonJS environments (e.g. PixInsight's require())
if (typeof module !== "undefined" && module.exports) {
  module.exports = { makeSessionId, SessionCache };
}
