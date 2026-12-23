import { Cache } from "@raycast/api";

/**
 * The OSRS Wiki requires a descriptive User-Agent on every API request:
 * https://oldschool.runescape.wiki/w/RuneScape:Real-time_Prices#Please_set_a_descriptive_User-Agent!
 */
export const USER_AGENT = "Scapecast Raycast extension - https://www.raycast.com/jakebrehm/scapecast";

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;

type CacheEntry<T> = { fetchedAt: number; data: T };

export type CachedJsonOptions = {
  /** How long a cached response is considered fresh. */
  ttl: number;
  /** Skip the freshness check and fetch (the result is still written back to the cache). */
  force?: boolean;
  /** Cache instance to store in. Defaults to the shared extension cache. */
  cache?: Cache;
  /** Optionally shrink/reshape the response before it is cached. */
  transform?: (raw: unknown) => unknown;
};

const defaultCache = new Cache({ capacity: 10 * 1024 * 1024 });

/**
 * Fetch JSON through a persistent TTL cache (Raycast's on-disk Cache, shared across commands and launches).
 *
 * - Fresh cache hit: returned without any network request.
 * - Stale or missing: fetched, then cached.
 * - Network failure with a stale entry available: the stale data is returned instead of throwing.
 */
export async function cachedJson<T>(key: string, url: string, options: CachedJsonOptions): Promise<T> {
  const cache = options.cache ?? defaultCache;
  const cached = readEntry<T>(cache, key);

  if (cached && !options.force && Date.now() - cached.fetchedAt < options.ttl) {
    return cached.data;
  }

  try {
    const response = await wikiFetch(url, "application/json");
    const raw: unknown = await response.json();
    const data = (options.transform ? options.transform(raw) : raw) as T;
    cache.set(key, JSON.stringify({ fetchedAt: Date.now(), data } satisfies CacheEntry<T>));
    return data;
  } catch (error) {
    if (cached) {
      console.warn(`Using stale cache for ${key}:`, error);
      return cached.data;
    }
    throw error;
  }
}

/** fetch() with the required User-Agent; throws on non-2xx responses. */
export async function wikiFetch(url: string, accept = "*/*"): Promise<Response> {
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: accept } });
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status} ${response.statusText}`);
  }
  return response;
}

function readEntry<T>(cache: Cache, key: string): CacheEntry<T> | undefined {
  const value = cache.get(key);
  if (!value) return undefined;
  try {
    return JSON.parse(value) as CacheEntry<T>;
  } catch {
    cache.remove(key);
    return undefined;
  }
}
