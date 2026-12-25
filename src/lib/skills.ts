/** OSRS skill and hiscore helpers: XP table, display names and icons. */

const MAX_LEVEL = 99;
export const MAX_XP = 200_000_000;

/** XP needed for each level, index = level (1..126). The standard RuneScape formula. */
const XP_TABLE: number[] = (() => {
  const table = [0, 0];
  let points = 0;
  for (let level = 1; level < 126; level++) {
    points += Math.floor(level + 300 * Math.pow(2, level / 7));
    table.push(Math.floor(points / 4));
  }
  return table;
})();

export type LevelProgress = {
  /** What the progress is towards, e.g. "Level 72" or "200M XP". */
  target: string;
  /** XP still needed. */
  remaining: number;
  /** Fraction of the way from the current level to the target, 0..1. */
  fraction: number;
};

/** Progress to the next level, or to 200M XP once a skill is 99. */
export function levelProgress(level: number, xp: number): LevelProgress {
  if (level >= MAX_LEVEL) {
    const start = XP_TABLE[MAX_LEVEL];
    return {
      target: "200M XP",
      remaining: Math.max(0, MAX_XP - xp),
      fraction: Math.min(1, (xp - start) / (MAX_XP - start)),
    };
  }
  const start = XP_TABLE[level];
  const next = XP_TABLE[level + 1];
  return {
    target: `Level ${level + 1}`,
    remaining: Math.max(0, next - xp),
    fraction: Math.max(0, Math.min(1, (xp - start) / (next - start))),
  };
}

/** Text progress bar, e.g. "▰▰▰▰▰▱▱▱▱▱". */
export function progressBar(fraction: number, width = 20): string {
  const filled = Math.round(Math.max(0, Math.min(1, fraction)) * width);
  return "▰".repeat(filled) + "▱".repeat(width - filled);
}

/** In-game names where they differ from the WOM metric. */
const SKILL_NAMES: Record<string, string> = { overall: "Overall", runecrafting: "Runecraft" };

export function skillName(metric: string): string {
  return SKILL_NAMES[metric] ?? capitalize(metric);
}

export function skillIconUrl(metric: string): string {
  const file = metric === "overall" ? "Stats" : skillName(metric);
  return `https://oldschool.runescape.wiki/images/${file}_icon.png`;
}

/** Boss and activity names that title-casing the metric gets wrong. */
const METRIC_NAMES: Record<string, string> = {
  chambers_of_xeric_challenge_mode: "Chambers of Xeric (CM)",
  theatre_of_blood_hard_mode: "Theatre of Blood (HM)",
  tombs_of_amascut_expert: "Tombs of Amascut (Expert)",
  kreearra: "Kree'arra",
  kril_tsutsaroth: "K'ril Tsutsaroth",
  vetion: "Vet'ion",
  calvarion: "Calvar'ion",
  tztok_jad: "TzTok-Jad",
  tzkal_zuk: "TzKal-Zuk",
  phosanis_nightmare: "Phosani's Nightmare",
  doom_of_mokhaiotl: "Doom of Mokhaiotl",
  sol_heredit: "Sol Heredit",
  clue_scrolls_all: "Clue Scrolls (All)",
  clue_scrolls_beginner: "Clue Scrolls (Beginner)",
  clue_scrolls_easy: "Clue Scrolls (Easy)",
  clue_scrolls_medium: "Clue Scrolls (Medium)",
  clue_scrolls_hard: "Clue Scrolls (Hard)",
  clue_scrolls_elite: "Clue Scrolls (Elite)",
  clue_scrolls_master: "Clue Scrolls (Master)",
  bounty_hunter_hunter: "Bounty Hunter (Hunter)",
  bounty_hunter_rogue: "Bounty Hunter (Rogue)",
  pvp_arena: "PvP Arena",
  soul_wars_zeal: "Soul Wars Zeal",
  colosseum_glory: "Colosseum Glory",
  collections_logged: "Collections Logged",
};

const LOWERCASE_WORDS = new Set(["of", "the", "and"]);

/** Display name for a boss or activity metric, e.g. "theatre_of_blood" -> "Theatre of Blood". */
export function metricName(metric: string): string {
  if (METRIC_NAMES[metric]) return METRIC_NAMES[metric];
  return metric
    .split("_")
    .map((word, i) => (i > 0 && LOWERCASE_WORDS.has(word) ? word : capitalize(word)))
    .join(" ");
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

const WIKI_IMAGES = "https://oldschool.runescape.wiki/images";

/** A wiki image for an activity, where there's a fitting one. Bosses don't have icons yet. */
export function activityIconUrl(metric: string): string | undefined {
  if (metric === "collections_logged") return `${WIKI_IMAGES}/Collection_log.png`;
  if (metric === "clue_scrolls_all") return `${WIKI_IMAGES}/Clue_scroll.png`;
  const tier = metric.match(/^clue_scrolls_(beginner|easy|medium|hard|elite|master)$/)?.[1];
  return tier ? `${WIKI_IMAGES}/Clue_scroll_(${tier}).png` : undefined;
}

export const COMBAT_ICON_URL = `${WIKI_IMAGES}/Combat_icon.png`;

/** The wiki's chat badge for ironman account types. */
export function accountBadgeUrl(type: string): string | undefined {
  const badge = { ironman: "Ironman", hardcore: "Hardcore_ironman", ultimate: "Ultimate_ironman" }[type];
  return badge ? `${WIKI_IMAGES}/${badge}_chat_badge.png` : undefined;
}
