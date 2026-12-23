import { Action, ActionPanel, Color, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { formatGp, formatGpShort, formatPercent } from "../lib/format";
import {
  findItem,
  getItems,
  getLatestPrices,
  getTimeseries,
  Item,
  itemIconUrl,
  itemPricesUrl,
  Timestep,
} from "../lib/prices";
import { getSprite } from "../lib/sprites";

/**
 * The buy price of each configured item and its change over the chosen time range, shown in the chosen layout:
 * - icon: a Widget.Gauges ring card, each item's sprite inside a ring with its name, price and change beside it.
 * - tiles / rows: a Widget.List, each item with its sprite, name, price and change.
 * - chart: a Widget.Charts card, each item with a line chart of its price.
 * Raycast decides the card's size and arrangement; the widget only picks the template.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ITEMS = 12; // the most any widget template shows

type Settings = Preferences.Widgets.ItemPrice;
type RangeKey = Settings["range"];

/** The /timeseries step for each range: fine enough to show movement, with no more points than the card can use. */
const RANGES: Record<RangeKey, { days: number; step: Timestep; label: string }> = {
  "1d": { days: 1, step: "1h", label: "24h" },
  "7d": { days: 7, step: "1h", label: "7d" },
  "30d": { days: 30, step: "6h", label: "30d" },
  "1y": { days: 365, step: "24h", label: "1y" },
};

type ItemData = {
  item: Item;
  /** Enlarged sprite (file URL), or null if it couldn't be made. */
  sprite: string | null;
  buy: number | null;
  sell: number | null;
  change: number | null;
  points: Widget.Charts.Point[];
};

type WidgetData = { entries: ItemData[]; notFound: string[]; start: number };

async function loadData(itemsSetting: string, rangeKey: RangeKey): Promise<WidgetData> {
  const range = RANGES[rangeKey] ?? RANGES["1d"];
  const [allItems, latest] = await Promise.all([getItems(), getLatestPrices()]);

  const items: Item[] = [];
  const notFound: string[] = [];
  for (const query of itemsSetting
    .split(",")
    .map((q) => q.trim())
    .filter(Boolean)) {
    const item = findItem(allItems, query);
    if (!item) notFound.push(query);
    else if (!items.some((i) => i.id === item.id)) items.push(item);
  }

  const start = Date.now() - range.days * DAY_MS;
  const entries = await Promise.all(
    items.slice(0, MAX_ITEMS).map(async (item): Promise<ItemData> => {
      const [series, sprite] = await Promise.all([getTimeseries(item.id, range.step).catch(() => []), getSprite(item)]);
      // Skip periods with no buys rather than breaking the line: rarely traded items have many.
      const points = series
        .filter((p) => p.timestamp * 1000 >= start && p.avgHighPrice != null)
        .map((p) => ({ time: p.timestamp * 1000, value: p.avgHighPrice }));
      const buy = latest[item.id]?.high ?? null;
      const first = points[0]?.value ?? null;
      const change = buy != null && first ? ((buy - first) / first) * 100 : null;
      return { item, sprite, buy, sell: latest[item.id]?.low ?? null, change, points };
    }),
  );
  return { entries, notFound, start };
}

export default function ItemPriceWidget() {
  const { items, range, layout } = getPreferenceValues<Settings>();
  const rangeKey = range ?? "1d";
  const { data, isLoading, error, revalidate } = usePromise(loadData, [items, rangeKey], {
    onError: () => undefined, // no failure toast from a background card; the empty state says what went wrong
  });

  // Raycast keeps a visible widget running, so refresh it while it's on screen. The cache keeps this cheap.
  useEffect(() => {
    const timer = setInterval(revalidate, 60 * 1000);
    return () => clearInterval(timer);
  }, [revalidate]);

  const rangeLabel = (RANGES[rangeKey] ?? RANGES["1d"]).label;
  const entries = data?.entries ?? [];
  const loading = isLoading && !data;

  const emptyState =
    data && entries.length === 0 ? (
      <Widget.EmptyState
        title="No items to show"
        subtitle={
          data.notFound.length
            ? `Couldn't find: ${data.notFound.join(", ")}. Check the item names in Widget Settings.`
            : "Add item names or IDs in Widget Settings."
        }
      />
    ) : !data && error ? (
      <Widget.EmptyState title="Couldn't load prices" subtitle={error.message} />
    ) : null;

  if (layout === "icon") {
    // A ring with an icon puts the icon in the ring on the left, with the value on top beside it and the subtitle
    // under it; the title is only shown on hover. So the name goes in the value, and price and change in the subtitle.
    return (
      <Widget.Gauges isLoading={loading} variant={Widget.Gauges.Variant.Ring}>
        {entries.map((entry) => (
          <Widget.Gauges.Item
            key={entry.item.id}
            id={String(entry.item.id)}
            title={entry.item.name}
            value={entry.item.name}
            subtitle={`${formatGpShort(entry.buy)} · ${formatPercent(entry.change)}`}
            icon={spriteIcon(entry)}
            fraction={rangePosition(entry)}
            color={changeColor(entry.change)}
            tooltip={`${priceTooltip(entry)}. The ring shows where the price sits between its ${rangeLabel} low and high.`}
            actions={<ItemActions entry={entry} />}
          />
        ))}
        {emptyState}
      </Widget.Gauges>
    );
  }

  if (layout === "chart") {
    return (
      <Widget.Charts isLoading={loading}>
        {entries.map((entry) => (
          <Widget.Charts.Item
            key={entry.item.id}
            id={String(entry.item.id)}
            title={entry.item.name}
            points={entry.points}
            start={data?.start}
            end={Date.now()}
            color={changeColor(entry.change)}
            accessories={[
              { icon: spriteIcon(entry), text: formatGpShort(entry.buy), tooltip: priceTooltip(entry) },
              changeAccessory(entry.change, rangeLabel),
            ]}
            actions={<ItemActions entry={entry} />}
          />
        ))}
        {emptyState}
      </Widget.Charts>
    );
  }

  return (
    <Widget.List isLoading={loading} layout={layout === "rows" ? Widget.List.Layout.Rows : Widget.List.Layout.Tiles}>
      {entries.map((entry) => (
        <Widget.List.Item
          key={entry.item.id}
          id={String(entry.item.id)}
          icon={{ value: spriteIcon(entry), tooltip: priceTooltip(entry) }}
          title={entry.item.name}
          subtitle={formatGpShort(entry.buy)}
          accessories={[changeAccessory(entry.change, rangeLabel)]}
          actions={<ItemActions entry={entry} />}
        />
      ))}
      {emptyState}
    </Widget.List>
  );
}

function ItemActions({ entry: { item, buy } }: { entry: ItemData }) {
  return (
    <ActionPanel>
      <Action
        title="Open in Search OSRS Grand Exchange"
        onAction={() =>
          launchCommand({ name: "search-grand-exchange", type: LaunchType.UserInitiated, fallbackText: item.name })
        }
      />
      <Action.OpenInBrowser title="Open on Prices Site" url={itemPricesUrl(item)} />
      {buy != null && <Action.CopyToClipboard title="Copy Buy Price" content={String(buy)} />}
    </ActionPanel>
  );
}

/** The enlarged sprite stays sharp at any icon size; the wiki's small sprite is the fallback. */
function spriteIcon({ item, sprite }: ItemData) {
  return { source: sprite ?? itemIconUrl(item), fallback: Icon.Coins };
}

function priceTooltip({ item, buy, sell }: ItemData): string {
  return `${item.name}: buy ${formatGp(buy)} · sell ${formatGp(sell)}`;
}

/** Where the buy price sits between the range's lowest and highest average price: 0 at the low, 1 at the high. */
function rangePosition({ buy, points }: ItemData): number | undefined {
  const values = points.map((p) => p.value).filter((v): v is number => v != null);
  if (buy == null || values.length < 2) return undefined;
  const low = Math.min(...values, buy);
  const high = Math.max(...values, buy);
  return high === low ? 1 : (buy - low) / (high - low);
}

function changeColor(change: number | null) {
  return change == null ? undefined : change >= 0 ? Color.Green : Color.Red;
}

function changeAccessory(change: number | null, rangeLabel: string): Widget.Accessory {
  return { text: { value: formatPercent(change), color: changeColor(change) }, tooltip: `Change over ${rangeLabel}` };
}
