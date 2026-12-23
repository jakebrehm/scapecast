import { Action, ActionPanel, Color, Icon, Image, Keyboard, LaunchProps, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { PriceHistory } from "./components/price-history";
import { formatGp, formatGpShort, formatGpSigned, formatNumber, timeAgo } from "./lib/format";
import { getSprite, spriteMarkdown } from "./lib/sprites";
import {
  AveragePrice,
  geTax,
  get24hPrices,
  getItems,
  getLatestPrices,
  Item,
  itemIconUrl,
  itemPricesUrl,
  itemWikiUrl,
  LatestPrice,
  searchItems,
} from "./lib/prices";

const NATURE_RUNE_ID = "561";

export default function SearchGrandExchange(props: LaunchProps) {
  // fallbackText pre-fills the search, e.g. when opened from the Item Price widget.
  const [query, setQuery] = useState(props.fallbackText ?? "");
  const [showingDetail, setShowingDetail] = useState(true);
  // Bumping this re-runs the price fetches with force = true, bypassing the cache.
  const [refreshKey, setRefreshKey] = useState(0);

  const items = usePromise(getItems);
  const latest = usePromise((key: number) => getLatestPrices(key > 0), [refreshKey]);
  const day = usePromise((key: number) => get24hPrices(key > 0), [refreshKey]);

  const results = useMemo(() => searchItems(items.data ?? [], query), [items.data, query]);

  // Only the selected item's enlarged sprite is loaded; it is cached on disk after the first view.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedItem = results.find((item) => String(item.id) === selectedId) ?? results[0];
  const sprite = usePromise(
    async (item?: Item) => (item ? { id: item.id, sprite: await getSprite(item) } : undefined),
    [selectedItem],
    { execute: showingDetail && selectedItem != null },
  );
  const natureRunePrice = latest.data?.[NATURE_RUNE_ID]?.high ?? null;
  const refresh = () => setRefreshKey((k) => k + 1);

  return (
    <List
      isLoading={items.isLoading || latest.isLoading || day.isLoading || sprite.isLoading}
      filtering={false}
      throttle
      searchText={query}
      onSearchTextChange={setQuery}
      onSelectionChange={setSelectedId}
      searchBarPlaceholder="Search Grand Exchange items..."
      isShowingDetail={showingDetail && results.length > 0}
    >
      {query.trim() === "" ? (
        <List.EmptyView icon={Icon.Coins} title="Search for an item" description="Prices from the OSRS Wiki" />
      ) : (
        results.map((item) => (
          <ItemListItem
            key={item.id}
            item={item}
            latest={latest.data?.[item.id]}
            day={day.data?.[item.id]}
            sprite={sprite.data?.id === item.id ? sprite.data.sprite : undefined}
            natureRunePrice={natureRunePrice}
            showingDetail={showingDetail}
            onToggleDetail={() => setShowingDetail((s) => !s)}
            onRefresh={refresh}
          />
        ))
      )}
    </List>
  );
}

type ItemListItemProps = {
  item: Item;
  latest?: LatestPrice;
  day?: AveragePrice;
  /** Enlarged sprite: undefined while loading, null if unavailable. */
  sprite?: string | null;
  natureRunePrice: number | null;
  showingDetail: boolean;
  onToggleDetail: () => void;
  onRefresh: () => void;
};

function ItemListItem({
  item,
  latest,
  day,
  sprite,
  natureRunePrice,
  showingDetail,
  onToggleDetail,
  onRefresh,
}: ItemListItemProps) {
  const high = latest?.high ?? null;
  const low = latest?.low ?? null;

  return (
    <List.Item
      id={String(item.id)}
      title={item.name}
      icon={{ source: itemIconUrl(item), fallback: Icon.Coins, mask: Image.Mask.RoundedRectangle }}
      accessories={
        showingDetail
          ? undefined
          : [
              { text: { value: formatGpShort(high), color: Color.Green }, tooltip: `Instant buy: ${formatGp(high)}` },
              { text: { value: formatGpShort(low), color: Color.Orange }, tooltip: `Instant sell: ${formatGp(low)}` },
            ]
      }
      detail={<ItemDetail item={item} latest={latest} day={day} sprite={sprite} natureRunePrice={natureRunePrice} />}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.Push
              title="Show Price History"
              icon={Icon.LineChart}
              target={<PriceHistory item={item} latest={latest} />}
            />
            <Action.OpenInBrowser title="Open on Wiki" url={itemWikiUrl(item)} />
            <Action.OpenInBrowser
              title="Open on Prices Site"
              url={itemPricesUrl(item)}
              shortcut={Keyboard.Shortcut.Common.OpenWith}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            {high != null && (
              <Action.CopyToClipboard
                title="Copy Buy Price"
                content={String(high)}
                shortcut={{ modifiers: ["cmd"], key: "b" }}
              />
            )}
            {low != null && (
              <Action.CopyToClipboard
                title="Copy Sell Price"
                content={String(low)}
                shortcut={{ modifiers: ["cmd", "shift"], key: "b" }}
              />
            )}
            <Action.CopyToClipboard title="Copy Item ID" content={String(item.id)} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title={showingDetail ? "Hide Details" : "Show Details"}
              icon={Icon.Sidebar}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onAction={onToggleDetail}
            />
            <Action
              title="Refresh Prices"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function ItemDetail(props: Omit<ItemListItemProps, "showingDetail" | "onToggleDetail" | "onRefresh">) {
  // Everything is in one markdown column: no metadata panel competing for space with the prices.
  return <List.Item.Detail markdown={itemMarkdown(props)} />;
}

/** Sprite and prices up top; the secondary stats below in compact tables. */
function itemMarkdown({
  item,
  latest,
  day,
  sprite,
  natureRunePrice,
}: Omit<ItemListItemProps, "showingDetail" | "onToggleDetail" | "onRefresh">): string {
  const high = latest?.high ?? null;
  const low = latest?.low ?? null;
  const margin = high != null && low != null ? high - low : null;
  const marginAfterTax = high != null && low != null ? high - geTax(high) - low : null;
  const alchProfit =
    item.highalch != null && high != null && natureRunePrice != null ? item.highalch - high - natureRunePrice : null;
  const volume = day ? day.highPriceVolume + day.lowPriceVolume : null;

  const table = (heading: string, rows: [string, string][]) =>
    [`| ${heading} | |`, "| :-- | --: |", ...rows.map(([label, value]) => `| ${label} | ${value} |`)].join("\n");

  return [
    spriteMarkdown(sprite, item.name),
    // One heading for both prices: markdown has no way to tighten the margins between two separate headings.
    `## Buy ${formatGp(high)}  ·  Sell ${formatGp(low)}`,
    `Bought ${timeAgo(latest?.highTime)} · Sold ${timeAgo(latest?.lowTime)}`,
    "---",
    table("Flipping", [
      ["Margin", formatGp(margin)],
      ["Margin after tax", formatGpSigned(marginAfterTax)],
      ["Buy limit", item.limit != null ? `${formatNumber(item.limit)} per 4h` : "Unknown"],
    ]),
    table("Last 24 hours", [
      ["Average buy", formatGp(day?.avgHighPrice)],
      ["Average sell", formatGp(day?.avgLowPrice)],
      ["Volume traded", formatNumber(volume)],
    ]),
    table("Alching", [
      ["High alch", formatGp(item.highalch)],
      ["Profit (after nature rune)", formatGpSigned(alchProfit)],
    ]),
    [item.members ? "Members item" : "Free-to-play item", item.examine ? `*${item.examine}*` : ""]
      .filter(Boolean)
      .join(" · "),
  ].join("\n\n");
}
