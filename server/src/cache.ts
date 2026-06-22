import NodeCache from 'node-cache';
import { log } from "./logger";

const cache = new NodeCache({ stdTTL: 0 });

/**
 * Pending-promise map: ensures concurrent calls with the same key share
 * a single execution. Once the promise resolves, the entry is deleted so
 * that a subsequent cache-miss creates a fresh promise.
 */
const pending = new Map<string, Promise<unknown>>();

export async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get<T>(key);
  if (hit !== undefined) {
    log("debug", "cache", { key, event: "hit" });
    return hit;
  }

  // Coalesce concurrent misses for the same key
  const existing = pending.get(key) as Promise<T> | undefined;
  if (existing) {
    log("debug", "cache", { key, event: "coalesce" });
    return existing;
  }

  log("debug", "cache", { key, event: "miss" });

  const promise = fn().then((result) => {
    cache.set(key, result);
    pending.delete(key);
    log("debug", "cache", { key, event: "stored" });
    return result;
  }).catch((err) => {
    pending.delete(key);
    throw err;
  });

  pending.set(key, promise);
  return promise;
}

export function clearCache(): void {
  cache.flushAll();
}
