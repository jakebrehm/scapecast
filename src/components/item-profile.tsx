import { Action, ActionPanel, Color, Detail, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { formatGp, formatGpSigned, formatNumber, formatPercent, sparkline, timeAgo } from "../lib/format";
import {
  AveragePrice,
  geTax,
  getTimeseries,
  Item,
  itemPricesUrl,
  itemWikiUrl,
  LatestPrice,
  TimeseriesPoint,
} from "../lib/prices";
import { getSprite, spriteMarkdown } from "../lib/sprites";

const DAY = 24 * 60 * 60;
const PERIODS: { label: string; days: number }[] = [
  { label: "1d", days: 1 },
  { label: "7d", days: 7 },
  { label: "30d", days: 30 },
  { label: "90d", days: 90 },
  { label: "1y", days: 365 },
];

type Props = {
  item: Item;
  latest?: LatestPrice;
  day?: AveragePrice;
  natureRunePrice: number | null;
  onRefresh?: () => void;
};

/**
 * An item's profile page, laid out like a Pokédex entry: the sprite, prices and price history on the left, and the
 * item's facts in the metadata sidebar on the right.
 */
export function ItemProfile({ item, latest, day, natureRunePrice, onRefresh }: Props) {
  const { data: series, isLoading } = usePromise(getTimeseries, [item.id, "24h"]);
  const { data: sprite } = usePromise(getSprite, [item]);

  const high = latest?.high ?? null;
  const low = latest?.low ?? null;
  const margin = high != null && low != null ? high - low : null;
  const marginAfterTax = high != null && low != null ? high - geTax(high) - low : null;
  const alchProfit =
    item.highalch != null && high != null && natureRunePrice != null ? item.highalch - high - natureRunePrice : null;
  const volume = day ? day.highPriceVolume + day.lowPriceVolume : null;

  // Daily history: the average of each day's buy and sell prices.
  const points = (series ?? []).filter((p) => midPrice(p) != null);
  const current = average(high, low) ?? (points.length ? midPrice(points[points.length - 1]) : null);
  const now = Date.now() / 1000;
  const changes = PERIODS.map(({ label, days }) => {
    const then = pointNear(points, now - days * DAY);
    const thenPrice = then ? midPrice(then) : null;
    return { label, change: current != null && thenPrice ? ((current - thenPrice) / thenPrice) * 100 : null };
  });
  const daily = points.map((p) => midPrice(p) as number);
  const weekly = daily.filter((_, i) => (daily.length - 1 - i) % 7 === 0);

  const markdown = [
    `# ${item.name}`,
    item.examine ? `*${item.examine}*` : "",
    spriteMarkdown(sprite, item.name),
    `## Buy ${formatGp(high)}  ·  Sell ${formatGp(low)}`,
    `Bought ${timeAgo(latest?.highTime)} · Sold ${timeAgo(latest?.lowTime)}`,
    "## Price History",
    isLoading
      ? "_Loading price history..._"
      : daily.length === 0
        ? "_No price history available._"
        : [
            "**Last 30 days**",
            "```\n" + sparkline(daily.slice(-30)) + "\n```",
            "**Last year**",
            "```\n" + sparkline(weekly) + "\n```",
            `1 year range: ${formatGp(Math.min(...daily))} – ${formatGp(Math.max(...daily))}`,
          ].join("\n\n"),
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle={`${item.name} | Grand Exchange`}
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Link title="OSRS Wiki" text={item.name} target={itemWikiUrl(item)} />
          <Detail.Metadata.Link title="Real-time Prices" text={`Item ${item.id}`} target={itemPricesUrl(item)} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.TagList title="Price Change">
            {changes.map((c) => (
              <Detail.Metadata.TagList.Item
                key={c.label}
                text={`${c.label} ${formatPercent(c.change)}`}
                color={c.change == null ? Color.SecondaryText : c.change >= 0 ? Color.Green : Color.Red}
              />
            ))}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Margin" text={formatGp(margin)} />
          <Detail.Metadata.Label title="Margin After Tax" text={coloredGp(marginAfterTax)} />
          <Detail.Metadata.Label
            title="Buy Limit"
            text={item.limit != null ? `${formatNumber(item.limit)} per 4h` : "Unknown"}
          />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="24h Average Buy" text={formatGp(day?.avgHighPrice)} />
          <Detail.Metadata.Label title="24h Average Sell" text={formatGp(day?.avgLowPrice)} />
          <Detail.Metadata.Label title="24h Volume" text={formatNumber(volume)} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="High Alch" text={formatGp(item.highalch)} />
          <Detail.Metadata.Label title="High Alch Profit" text={coloredGp(alchProfit)} />
          <Detail.Metadata.Label title="Low Alch" text={formatGp(item.lowalch)} />
          <Detail.Metadata.TagList title="Membership">
            <Detail.Metadata.TagList.Item
              text={item.members ? "Members" : "Free-to-play"}
              color={item.members ? Color.Yellow : Color.SecondaryText}
            />
          </Detail.Metadata.TagList>
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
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
          {onRefresh && (
            <Action title="Refresh Prices" shortcut={Keyboard.Shortcut.Common.Refresh} onAction={onRefresh} />
          )}
        </ActionPanel>
      }
    />
  );
}

function coloredGp(value: number | null) {
  if (value == null) return "—";
  return { value: formatGpSigned(value), color: value >= 0 ? Color.Green : Color.Red };
}

function midPrice(p: TimeseriesPoint): number | null {
  return average(p.avgHighPrice, p.avgLowPrice);
}

function average(a: number | null, b: number | null): number | null {
  if (a != null && b != null) return Math.round((a + b) / 2);
  return a ?? b ?? null;
}

/** The point closest to the target time, if one exists within two days of it. */
function pointNear(points: TimeseriesPoint[], target: number): TimeseriesPoint | undefined {
  let best: TimeseriesPoint | undefined;
  for (const p of points) {
    if (!best || Math.abs(p.timestamp - target) < Math.abs(best.timestamp - target)) best = p;
  }
  return best && Math.abs(best.timestamp - target) <= 2 * DAY ? best : undefined;
}
