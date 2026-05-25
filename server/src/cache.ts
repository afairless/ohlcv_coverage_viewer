import NodeCache from 'node-cache';

const cache = new NodeCache({ stdTTL: 0 });

export async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get<T>(key);
  if (hit !== undefined) return hit;
  const result = await fn();
  cache.set(key, result);
  return result;
}

export function clearCache(): void {
  cache.flushAll();
}
