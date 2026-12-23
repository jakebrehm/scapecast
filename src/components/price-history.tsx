import { Action, ActionPanel, Color, Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { formatGp, formatNumber, formatPercent, sparkline } from "../lib/format";
import { getSprite, spriteMarkdown } from "../lib/sprites";
import { getTimeseries, Item, itemPricesUrl, itemWikiUrl, LatestPrice, TimeseriesPoint } from "../lib/prices";

const DAY = 24 * 60 * 60;
const PERIODS: { label: string; days: number }[] = [
  { label: "1 day", days: 1 },
  { label: "7 days", days: 7 },
  { label: "30 days", days: 30 },
  { label: "90 days", days: 90 },
  { label: "1 year", days: 365 },
];

/** Daily price history (up to a year) built from the /timeseries 24h endpoint. */
export function PriceHistory({ item, latest }: { item: Item; latest?: LatestPrice }) {
  const { data: series, isLoading } = usePromise(getTimeseries, [item.id, "24h"]);
  const { data: sprite } = usePromise(getSprite, [item]);

  const points = (series ?? []).filter((p) => midPrice(p) != null);
  const current = latestMid(latest) ?? (points.length ? midPrice(points[points.length - 1]) : null);
  const now = Date.now() / 1000;

  const changes = PERIODS.map(({ label, days }) => {
    const then = pointNear(points, now - days * DAY);
    const thenPrice = then ? midPrice(then) : null;
    const change = current != null && thenPrice ? ((current - thenPrice) / thenPrice) * 100 : null;
    return { label, thenPrice, change };
  });

  const yearPrices = points.map((p) => midPrice(p) as number);
  const last30 = yearPrices.slice(-30);
  const weekly = yearPrices.filter((_, i) => (yearPrices.length - 1 - i) % 7 === 0);
  const yearHigh = yearPrices.length ? Math.max(...yearPrices) : null;
  const yearLow = yearPrices.length ? Math.min(...yearPrices) : null;
  const recentVolumes = points.slice(-30).map((p) => p.highPriceVolume + p.lowPriceVolume);
  const avgVolume = recentVolumes.length
    ? Math.round(recentVolumes.reduce((a, b) => a + b, 0) / recentVolumes.length)
    : null;

  const header = [spriteMarkdown(sprite, item.name), `# ${item.name}`, `## ${formatGp(current)}`]
    .filter(Boolean)
    .join("\n\n");

  const markdown = isLoading
    ? `${header}\n\nLoading price history...`
    : points.length === 0
      ? `${header}\n\nNo price history available.`
      : [
          header,
          `**Last 30 days** (daily)`,
          "```\n" + sparkline(last30) + "\n```",
          `**Last year** (weekly)`,
          "```\n" + sparkline(weekly) + "\n```",
          // Table rows must be on consecutive lines; a blank line between them ends the table.
          [
            "| Period | Price then | Change |",
            "| :-- | --: | --: |",
            ...changes.map((c) => `| ${c.label} | ${formatGp(c.thenPrice)} | ${formatPercent(c.change)} |`),
          ].join("\n"),
          "_Prices are the average of buy and sell prices for each day._",
        ].join("\n\n");

  return (
    <Detail
      navigationTitle={`${item.name} – Price History`}
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Current" text={formatGp(current)} />
          {changes.map((c) => (
            <Detail.Metadata.Label
              key={c.label}
              title={`${c.label} change`}
              text={{
                value: formatPercent(c.change),
                color: c.change == null ? Color.SecondaryText : c.change >= 0 ? Color.Green : Color.Red,
              }}
            />
          ))}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="1 year high" text={formatGp(yearHigh)} />
          <Detail.Metadata.Label title="1 year low" text={formatGp(yearLow)} />
          <Detail.Metadata.Label title="Avg daily volume (30d)" text={formatNumber(avgVolume)} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open on Prices Site" url={itemPricesUrl(item)} />
          <Action.OpenInBrowser title="Open on Wiki" url={itemWikiUrl(item)} />
        </ActionPanel>
      }
    />
  );
}

function midPrice(p: TimeseriesPoint): number | null {
  return average(p.avgHighPrice, p.avgLowPrice);
}

function latestMid(latest?: LatestPrice): number | null {
  return latest ? average(latest.high, latest.low) : null;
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
