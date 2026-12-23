/** Full gp amount with separators, e.g. "1,234,567 gp". */
export function formatGp(value: number | null | undefined): string {
  if (value == null) return "—";
  return `${value.toLocaleString("en-US")} gp`;
}

/** Full gp amount with an explicit sign, e.g. "+1,234 gp" or "-56 gp". */
export function formatGpSigned(value: number | null | undefined): string {
  if (value == null) return "—";
  return `${value > 0 ? "+" : ""}${formatGp(value)}`;
}

/** Short gp amount in OSRS style, e.g. 950, 12.5K, 1.23M, 2.1B. */
export function formatGpShort(value: number | null | undefined): string {
  if (value == null) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}${trim(abs / 1e9, 2)}B`;
  if (abs >= 1e6) return `${sign}${trim(abs / 1e6, 2)}M`;
  if (abs >= 1e4) return `${sign}${trim(abs / 1e3, 1)}K`;
  return value.toLocaleString("en-US");
}

export function formatNumber(value: number | null | undefined): string {
  return value == null ? "—" : value.toLocaleString("en-US");
}

export function formatPercent(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}%`;
}

/** "just now", "5m ago", "3h ago", "2d ago" from unix seconds. */
export function timeAgo(unixSeconds: number | null | undefined): string {
  if (!unixSeconds) return "never";
  const seconds = Math.max(0, Math.floor(Date.now() / 1000 - unixSeconds));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/** Text sparkline, e.g. "▁▂▄▆█▇▅". */
export function sparkline(values: number[]): string {
  if (values.length === 0) return "";
  const bars = "▁▂▃▄▅▆▇█";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  return values.map((v) => bars[Math.round(((v - min) / range) * (bars.length - 1))]).join("");
}

function trim(value: number, digits: number): string {
  return value.toFixed(digits).replace(/\.?0+$/, "");
}
