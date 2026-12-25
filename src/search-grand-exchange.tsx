import { Action, ActionPanel, getPreferenceValues, Grid, Icon, Keyboard, LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { ItemProfile } from "./components/item-profile";
import { useFavorites } from "./lib/favorites";
import { formatGp, formatGpShort } from "./lib/format";
import {
  AveragePrice,
  get24hPrices,
  getItems,
  getLatestPrices,
  Item,
  itemPricesUrl,
  itemWikiUrl,
  LatestPrice,
  searchItems,
} from "./lib/prices";
import { useInitialSearch } from "./lib/use-initial-search";
import { useSprites } from "./lib/use-sprites";

const NATURE_RUNE_ID = "561";
/**
 * Roughly how many items a page shows: each new item costs one small sprite download the first time it's shown.
 * The real limit is rounded up to whole rows for the chosen column count.
 */
const TARGET_RESULTS = 60;
const PLACEHOLDER = "sprite-placeholder.png";

type BrowseMode = "traded" | "valuable" | "alchs";

const BROWSE_MODES: Record<BrowseMode, { title: string; icon: Icon }> = {
  traded: { title: "Most Traded Today", icon: Icon.BarChart },
  valuable: { title: "Most Valuable", icon: Icon.Coins },
  alchs: { title: "Best High Alchs", icon: Icon.Wand },
};

/**
 * A grid of item sprites, like a Pokédex: browse popular items with the dropdown, or type to search every item.
 * Enter opens the item's profile.
 */
export default function SearchGrandExchange(props: LaunchProps) {
  // Pre-filled from the Item Price widget (fallbackText) or from text selected in the app you were using.
  const [query, setQuery] = useInitialSearch(props.fallbackText);
  const [mode, setMode] = useState<BrowseMode>("traded");
  // Bumping this re-runs the price fetches with force = true, bypassing the cache.
  const [refreshKey, setRefreshKey] = useState(0);
  const columns = Number(getPreferenceValues<Preferences.SearchGrandExchange>().columns) || 6;
  const maxResults = Math.ceil(TARGET_RESULTS / columns) * columns;
  const favorites = useFavorites();

  const items = usePromise(getItems);
  const latest = usePromise((key: number) => getLatestPrices(key > 0), [refreshKey]);
  const day = usePromise((key: number) => get24hPrices(key > 0), [refreshKey]);
  const natureRunePrice = latest.data?.[NATURE_RUNE_ID]?.high ?? null;

  const searching = query.trim().length > 0;

  const prices = useMemo<PriceData | undefined>(
    () => (latest.data && day.data ? { latest: latest.data, day: day.data, natureRunePrice } : undefined),
    [latest.data, day.data, natureRunePrice],
  );

  // Favorites come first, in the same order as the section below: search relevance while typing, otherwise the
  // browse mode's ranking. The main section leaves them out so none repeat.
  const favoriteItems = useMemo(() => {
    const byId = new Map((items.data ?? []).map((item) => [item.id, item]));
    const all = favorites.ids.map((id) => byId.get(id)).filter((item): item is Item => item != null);
    if (searching) return searchItems(all, query, all.length);
    return prices ? sortFavorites(all, mode, prices) : all;
  }, [items.data, favorites.ids, query, mode, prices]);

  const results = useMemo(() => {
    const all = (items.data ?? []).filter((item) => !favorites.ids.includes(item.id));
    if (searching) return searchItems(all, query, maxResults);
    return prices ? browse(all, mode, prices, columns, maxResults) : [];
  }, [items.data, prices, query, mode, favorites.ids, columns, maxResults]);

  const sprites = useSprites([...favoriteItems, ...results]);
  const refresh = () => setRefreshKey((k) => k + 1);

  const renderItem = (item: Item) => {
    const price = latest.data?.[item.id];
    return (
      <Grid.Item
        key={item.id}
        content={{
          value: { source: sprites[item.id] ?? PLACEHOLDER },
          tooltip: `${item.name}: buy ${formatGp(price?.high)} · sell ${formatGp(price?.low)}`,
        }}
        title={item.name}
        subtitle={formatGpShort(price?.high)}
        actions={
          <ItemActions
            item={item}
            latest={price}
            day={day.data?.[item.id]}
            natureRunePrice={natureRunePrice}
            isFavorite={favorites.isFavorite(item)}
            onToggleFavorite={() => favorites.toggle(item)}
            onRefresh={refresh}
          />
        }
      />
    );
  };

  return (
    <Grid
      columns={columns}
      inset={Grid.Inset.Small}
      filtering={false}
      throttle
      searchText={query}
      onSearchTextChange={setQuery}
      isLoading={items.isLoading || latest.isLoading || day.isLoading || favorites.isLoading}
      searchBarPlaceholder="Search Grand Exchange items..."
      searchBarAccessory={
        <Grid.Dropdown tooltip="Browse" value={mode} onChange={(value) => setMode(value as BrowseMode)}>
          {(Object.keys(BROWSE_MODES) as BrowseMode[]).map((key) => (
            <Grid.Dropdown.Item key={key} value={key} title={BROWSE_MODES[key].title} icon={BROWSE_MODES[key].icon} />
          ))}
        </Grid.Dropdown>
      }
    >
      {favoriteItems.length > 0 && (
        <Grid.Section title="Favorites">{favoriteItems.map((item) => renderItem(item))}</Grid.Section>
      )}
      <Grid.Section
        title={searching ? "Search Results" : BROWSE_MODES[mode].title}
        subtitle={searching ? undefined : "Type to search every item"}
      >
        {results.map((item) => renderItem(item))}
      </Grid.Section>
      {searching && results.length === 0 && favoriteItems.length === 0 && !items.isLoading && (
        <Grid.EmptyView icon={Icon.MagnifyingGlass} title="No matching items" />
      )}
    </Grid>
  );
}

type ItemActionsProps = {
  item: Item;
  latest?: LatestPrice;
  day?: AveragePrice;
  natureRunePrice: number | null;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onRefresh: () => void;
};

function ItemActions({
  item,
  latest,
  day,
  natureRunePrice,
  isFavorite,
  onToggleFavorite,
  onRefresh,
}: ItemActionsProps) {
  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.Push
          title="Show Item Profile"
          icon={Icon.Sidebar}
          target={
            <ItemProfile
              item={item}
              latest={latest}
              day={day}
              natureRunePrice={natureRunePrice}
              onRefresh={onRefresh}
            />
          }
        />
        <Action.OpenInBrowser title="Open on Wiki" url={itemWikiUrl(item)} />
        <Action.OpenInBrowser
          title="Open on Prices Site"
          url={itemPricesUrl(item)}
          shortcut={Keyboard.Shortcut.Common.OpenWith}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {latest?.high != null && (
          <Action.CopyToClipboard
            title="Copy Buy Price"
            content={String(latest.high)}
            shortcut={{ modifiers: ["cmd"], key: "b" }}
          />
        )}
        {latest?.low != null && (
          <Action.CopyToClipboard
            title="Copy Sell Price"
            content={String(latest.low)}
            shortcut={{ modifiers: ["cmd", "shift"], key: "b" }}
          />
        )}
        <Action.CopyToClipboard title="Copy Item ID" content={String(item.id)} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
          icon={isFavorite ? Icon.StarDisabled : Icon.Star}
          shortcut={Keyboard.Shortcut.Common.Pin}
          onAction={onToggleFavorite}
        />
        <Action
          title="Refresh Prices"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

type PriceData = {
  latest: Record<string, LatestPrice>;
  day: Record<string, AveragePrice>;
  natureRunePrice: number | null;
};

/** How highly an item ranks in a browse mode (higher first), or null if it doesn't belong in that list. */
function browseScore(item: Item, mode: BrowseMode, { latest, day, natureRunePrice }: PriceData): number | null {
  const price = latest[item.id];
  const avg = day[item.id];
  switch (mode) {
    case "traded":
      // Value traded in the last 24 hours, so a few expensive trades can rank above many cheap ones.
      return avg ? avg.highPriceVolume * (avg.avgHighPrice ?? 0) + avg.lowPriceVolume * (avg.avgLowPrice ?? 0) : null;
    case "valuable":
      return price?.high ?? null;
    case "alchs": {
      // Profit per cast at the instant-buy price, only for items that trade enough to actually buy.
      const volume = avg ? avg.highPriceVolume + avg.lowPriceVolume : 0;
      if (item.highalch == null || price?.high == null || natureRunePrice == null || volume < 1000) return null;
      const profit = item.highalch - price.high - natureRunePrice;
      return profit > 0 ? profit : null;
    }
  }
}

/**
 * The top items for a browse mode, from the bulk price data (no extra requests). When fewer than `limit` items
 * qualify, the lowest-ranked ones are dropped to end on a full row (unless that would leave less than one row).
 */
function browse(items: Item[], mode: BrowseMode, prices: PriceData, columns: number, limit: number): Item[] {
  const ranked = items
    .map((item) => ({ item, score: browseScore(item, mode, prices) }))
    .filter((entry): entry is { item: Item; score: number } => entry.score != null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.item);
  return ranked.length > columns ? ranked.slice(0, ranked.length - (ranked.length % columns)) : ranked;
}

/**
 * Favorites in a browse mode's order. Unlike browse(), none are left out: favorites that don't belong in the list
 * (e.g. not profitable to alch) go last, in the order they were added.
 */
function sortFavorites(items: Item[], mode: BrowseMode, prices: PriceData): Item[] {
  return items
    .map((item) => ({ item, score: browseScore(item, mode, prices) ?? -Infinity }))
    .sort((a, b) => b.score - a.score) // stable, so ties keep the order they were added
    .map((entry) => entry.item);
}
