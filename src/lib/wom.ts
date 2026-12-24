import { Cache } from "@raycast/api";
import { apiFetch, cachedJson, MINUTE, writeCache } from "./http";

/**
 * Wise Old Man API: https://docs.wiseoldman.net/api
 * Without an API key the limits are 20 requests a minute and 500 an hour, so everything is cached.
 */
const WOM_API = "https://api.wiseoldman.net/v2";

export type PlayerType = "unknown" | "regular" | "ironman" | "hardcore" | "ultimate";
export type PlayerBuild = "main" | "f2p" | "lvl3" | "zerker" | "def1" | "hp10" | "f2p_lvl3";
export type PlayerStatus = "active" | "unranked" | "flagged" | "archived" | "banned";

/** Values the hiscores don't list (unranked, or below the threshold) come back as -1. */
export type SkillValue = { metric: string; experience: number; rank: number; level: number; ehp: number };
export type BossValue = { metric: string; kills: number; rank: number; ehb: number };
export type ActivityValue = { metric: string; score: number; rank: number };
export type ComputedValue = { metric: string; value: number; rank: number };

export type SnapshotData = {
  skills: Record<string, SkillValue>;
  bosses: Record<string, BossValue>;
  activities: Record<string, ActivityValue>;
  computed: Record<string, ComputedValue>;
};

export type Player = {
  id: number;
  username: string;
  displayName: string;
  type: PlayerType;
  build: PlayerBuild;
  status: PlayerStatus;
  country: string | null;
  exp: number;
  ehp: number;
  ehb: number;
  ttm: number;
  tt200m: number;
  registeredAt: string;
  updatedAt: string | null;
  lastChangedAt: string | null;
  combatLevel: number;
  latestSnapshot: { createdAt: string; data: SnapshotData } | null;
};

type Delta = { gained: number; start: number; end: number };

export type PlayerGains = {
  startsAt: string | null;
  endsAt: string | null;
  data: {
    skills: Record<string, { metric: string; experience: Delta; level: Delta; rank: Delta; ehp: Delta }>;
    bosses: Record<string, { metric: string; kills: Delta; rank: Delta; ehb: Delta }>;
    activities: Record<string, { metric: string; score: Delta; rank: Delta }>;
    computed: Record<string, { metric: string; value: Delta; rank: Delta }>;
  };
};

export type GainsPeriod = "day" | "week" | "month" | "year";

const womCache = new Cache({ namespace: "wom", capacity: 5 * 1024 * 1024 });

/** Wise Old Man only re-reads the hiscores when a player is updated, so its data changes slowly. */
const PLAYER_TTL = 10 * MINUTE;
const GAINS_TTL = 10 * MINUTE;

const playerKey = (username: string) => `player:${normalize(username)}`;

/** A tracked player's details and latest snapshot. Throws an HttpError with status 404 if WOM doesn't track them. */
export function getPlayer(username: string, force = false): Promise<Player> {
  return cachedJson<Player>(playerKey(username), `${WOM_API}/players/${encodeURIComponent(normalize(username))}`, {
    ttl: PLAYER_TTL,
    force,
    cache: womCache,
  });
}

export function getGains(username: string, period: GainsPeriod, force = false): Promise<PlayerGains> {
  const name = encodeURIComponent(normalize(username));
  return cachedJson<PlayerGains>(
    `gains:${normalize(username)}:${period}`,
    `${WOM_API}/players/${name}/gained?period=${period}`,
    { ttl: GAINS_TTL, force, cache: womCache },
  );
}

/**
 * Ask WOM to re-read the player from the official hiscores (and start tracking them if it wasn't).
 * WOM asks clients not to do this often, so it is only ever called from an explicit user action.
 */
export async function updatePlayer(username: string): Promise<Player> {
  const response = await apiFetch(`${WOM_API}/players/${encodeURIComponent(normalize(username))}`, {
    method: "POST",
    accept: "application/json",
  });
  const player = (await response.json()) as Player;
  writeCache(playerKey(username), player, womCache);
  return player;
}

export function playerProfileUrl(username: string): string {
  return `https://wiseoldman.net/players/${encodeURIComponent(normalize(username))}`;
}

/** WOM stores usernames in lowercase; it standardizes anything else about a name on its side. */
function normalize(username: string): string {
  return username.trim().toLowerCase();
}
