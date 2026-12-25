import { findItem, geTax, get24hPrices, getItems, getLatestPrices, itemPricesUrl, itemWikiUrl } from "../lib/prices";

type Input = {
  /** The item's name, as the player would write it, e.g. "Abyssal whip", "shark" or "Saradomin brew(4)". An item ID also works. */
  item: string;
};

const NATURE_RUNE_ID = "561";

/**
 * Live Grand Exchange prices and trading facts for one Old School RuneScape item, from the OSRS Wiki's real-time
 * prices. Call it once per item when comparing several.
 */
export default async function tool(input: Input) {
  const [items, latest, day] = await Promise.all([getItems(), getLatestPrices(), get24hPrices()]);
  const item = findItem(items, input.item);
  if (!item) {
    throw new Error(`No tradeable item matches "${input.item}". It may be untradeable, or the name may be misspelled.`);
  }

  const price = latest[item.id];
  const average = day[item.id];
  const natureRune = latest[NATURE_RUNE_ID]?.high ?? null;
  const buy = price?.high ?? null;
  const sell = price?.low ?? null;

  return {
    name: item.name,
    id: item.id,
    examine: item.examine,
    members: item.members,
    prices: {
      unit: "gp",
      instantBuyPrice: buy,
      lastInstantBuy: isoTime(price?.highTime),
      instantSellPrice: sell,
      lastInstantSell: isoTime(price?.lowTime),
      margin: buy != null && sell != null ? buy - sell : null,
      marginAfterTax: buy != null && sell != null ? buy - geTax(buy) - sell : null,
      averageBuyPriceLast24h: average?.avgHighPrice ?? null,
      averageSellPriceLast24h: average?.avgLowPrice ?? null,
      volumeTradedLast24h: average ? average.highPriceVolume + average.lowPriceVolume : null,
    },
    buyLimitPer4Hours: item.limit ?? null,
    highAlchValue: item.highalch ?? null,
    highAlchProfit:
      item.highalch != null && buy != null && natureRune != null ? item.highalch - buy - natureRune : null,
    links: { wiki: itemWikiUrl(item), prices: itemPricesUrl(item) },
  };
}

function isoTime(unixSeconds: number | null | undefined): string | null {
  return unixSeconds ? new Date(unixSeconds * 1000).toISOString() : null;
}
