import { Cache } from "@raycast/api";

/**
 * The OSRS Wiki and Wise Old Man both ask for a descriptive User-Agent with contact details on every request:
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
    const response = await apiFetch(url, { accept: "application/json" });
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

/** A non-2xx response, with its status so callers can tell e.g. "not found" from other failures. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    statusText: string,
  ) {
    super(`Request failed: ${status} ${statusText}`);
    this.name = "HttpError";
  }
}

/** fetch() with the required User-Agent; throws an HttpError on non-2xx responses. */
export async function apiFetch(
  url: string,
  { accept = "*/*", method = "GET" }: { accept?: string; method?: "GET" | "POST" } = {},
): Promise<Response> {
  const response = await fetch(url, { method, headers: { "User-Agent": USER_AGENT, Accept: accept } });
  if (!response.ok) {
    throw new HttpError(response.status, response.statusText);
  }
  return response;
}

/** Store data under a cachedJson key, e.g. a fresh result that came back from a POST. */
export function writeCache<T>(key: string, data: T, cache: Cache = defaultCache): void {
  cache.set(key, JSON.stringify({ fetchedAt: Date.now(), data } satisfies CacheEntry<T>));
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
