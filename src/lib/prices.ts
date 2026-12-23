import { Cache } from "@raycast/api";
import { cachedJson, HOUR, MINUTE } from "./http";

/** OSRS Wiki real-time prices API: https://oldschool.runescape.wiki/w/RuneScape:Real-time_Prices */
const PRICES_API = "https://prices.runescape.wiki/api/v1/osrs";

export type Item = {
  id: number;
  name: string;
  examine?: string;
  members: boolean;
  limit?: number;
  value?: number;
  highalch?: number;
  lowalch?: number;
  icon: string;
};

/** Latest instant-buy (high) and instant-sell (low) prices. Times are unix seconds. */
export type LatestPrice = {
  high: number | null;
  highTime: number | null;
  low: number | null;
  lowTime: number | null;
};

export type AveragePrice = {
  avgHighPrice: number | null;
  highPriceVolume: number;
  avgLowPrice: number | null;
  lowPriceVolume: number;
};

export type TimeseriesPoint = AveragePrice & { timestamp: number };

export type Timestep = "5m" | "1h" | "6h" | "24h";

type DataResponse<T> = { data: T };

// Per-item timeseries get their own cache so many lookups can't evict the bulk data in the main cache.
const timeseriesCache = new Cache({ namespace: "timeseries", capacity: 5 * 1024 * 1024 });

/**
 * Cache lifetimes. The API refreshes /latest about once a minute and /mapping only changes when items are
 * added to the game. Bulk endpoints are preferred over per-item requests, as the wiki asks.
 */
const TTL = {
  mapping: 24 * HOUR,
  latest: 1 * MINUTE,
  volumes24h: 10 * MINUTE,
  timeseries: { "5m": 5 * MINUTE, "1h": 30 * MINUTE, "6h": 2 * HOUR, "24h": 6 * HOUR } satisfies Record<
    Timestep,
    number
  >,
};

/** Every tradeable item (~4,500 entries). */
export function getItems(force = false): Promise<Item[]> {
  return cachedJson<Item[]>("prices:mapping", `${PRICES_API}/mapping`, { ttl: TTL.mapping, force });
}

/** Latest prices for every item, keyed by item id. */
export async function getLatestPrices(force = false): Promise<Record<string, LatestPrice>> {
  const res = await cachedJson<DataResponse<Record<string, LatestPrice>>>("prices:latest", `${PRICES_API}/latest`, {
    ttl: TTL.latest,
    force,
  });
  return res.data;
}

/** 24-hour average prices and traded volumes for every item, keyed by item id. */
export async function get24hPrices(force = false): Promise<Record<string, AveragePrice>> {
  const res = await cachedJson<DataResponse<Record<string, AveragePrice>>>("prices:24h", `${PRICES_API}/24h`, {
    ttl: TTL.volumes24h,
    force,
  });
  return res.data;
}

/** Up to 365 data points of price history for one item. */
export async function getTimeseries(id: number, timestep: Timestep, force = false): Promise<TimeseriesPoint[]> {
  const res = await cachedJson<DataResponse<TimeseriesPoint[]>>(
    `timeseries:${id}:${timestep}`,
    `${PRICES_API}/timeseries?timestep=${timestep}&id=${id}`,
    { ttl: TTL.timeseries[timestep], force, cache: timeseriesCache },
  );
  return res.data;
}

export function itemIconUrl(item: Item): string {
  return `https://oldschool.runescape.wiki/images/${encodeURIComponent(item.icon.replace(/ /g, "_"))}`;
}

export function itemWikiUrl(item: Item): string {
  return `https://oldschool.runescape.wiki/w/Special:Lookup?type=item&id=${item.id}`;
}

export function itemPricesUrl(item: Item): string {
  return `https://prices.runescape.wiki/osrs/item/${item.id}`;
}

/**
 * GE tax paid by the seller: 2% of the sale price, rounded down, capped at 5M per item.
 * Items sold for under 50 gp pay no tax. (A handful of items, such as bonds, are exempt; that is ignored here.)
 */
export function geTax(price: number): number {
  if (price < 50) return 0;
  return Math.min(Math.floor(price * 0.02), 5_000_000);
}

/**
 * Rank items against a search query: exact name, then prefix, then word prefix, then substring.
 * Every word in the query must appear somewhere in the name.
 */
export function searchItems(items: Item[], query: string, limit = 100): Item[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/);

  const scored: { item: Item; score: number }[] = [];
  for (const item of items) {
    const name = item.name.toLowerCase();
    if (!words.every((w) => name.includes(w))) continue;

    let score: number;
    if (name === q) score = 0;
    else if (name.startsWith(q)) score = 1;
    else if (name.split(/[\s(-]+/).some((part) => part.startsWith(words[0]))) score = 2;
    else score = 3;
    scored.push({ item, score });
  }

  scored.sort((a, b) => a.score - b.score || a.item.name.length - b.item.name.length);
  return scored.slice(0, limit).map((s) => s.item);
}

/** Find one item by ID ("4151") or name: exact match (case ignored) first, then the best search match. */
export function findItem(items: Item[], query: string): Item | undefined {
  const q = query.trim();
  if (!q) return undefined;
  if (/^\d+$/.test(q)) return items.find((item) => item.id === Number(q));
  const lower = q.toLowerCase();
  return items.find((item) => item.name.toLowerCase() === lower) ?? searchItems(items, q, 1)[0];
}
