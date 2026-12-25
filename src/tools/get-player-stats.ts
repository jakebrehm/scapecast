import { getPreferenceValues } from "@raycast/api";
import { HttpError } from "../lib/http";
import { metricName, skillName } from "../lib/skills";
import { getGains, getPlayer, playerProfileUrl } from "../lib/wom";

type Input = {
  /**
   * The player's RuneScape username. Leave it empty when the user asks about their own account ("my stats", "my
   * Slayer level"); their username from the extension's settings is used then.
   */
  username?: string;
};

/**
 * An Old School RuneScape player's levels, XP, ranks, boss kill counts, activity scores (clue scrolls, collection log
 * and so on) and this week's gains, from Wise Old Man. Reads what Wise Old Man already has; it doesn't trigger an
 * update from the hiscores, so check `lastUpdated` for how fresh it is.
 */
export default async function tool(input: Input) {
  const username = (input.username || getPreferenceValues<Preferences>().defaultUsername || "").trim();
  if (!username) {
    throw new Error(
      "No username given, and the user hasn't set their own username in the Scapecast extension's settings.",
    );
  }

  let player;
  try {
    player = await getPlayer(username);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) {
      throw new Error(
        `"${username}" isn't tracked on Wise Old Man. The user can start tracking them from the Look up OSRS Player command.`,
      );
    }
    throw error;
  }
  const data = player.latestSnapshot?.data;
  if (!data) throw new Error(`Wise Old Man has no stats for "${username}" yet.`);
  const week = await getGains(username, "week").catch(() => undefined);

  const ranked = (rank: number) => (rank > 0 ? rank : null); // -1 means unranked

  return {
    name: player.displayName,
    accountType: player.type,
    build: player.build,
    status: player.status,
    combatLevel: player.combatLevel,
    totalLevel: data.skills.overall.level,
    totalXp: data.skills.overall.experience,
    overallRank: ranked(data.skills.overall.rank),
    efficientHoursPlayed: Math.round(player.ehp),
    efficientHoursBossed: Math.round(player.ehb),
    efficientHoursToMax: player.ttm > 0 ? Math.ceil(player.ttm) : 0,
    skills: Object.fromEntries(
      Object.values(data.skills)
        .filter((s) => s.metric !== "overall")
        .map((s) => [skillName(s.metric), { level: s.level, xp: Math.max(0, s.experience), rank: ranked(s.rank) }]),
    ),
    bossKillCounts: Object.fromEntries(
      Object.values(data.bosses)
        .filter((b) => b.kills > 0)
        .map((b) => [metricName(b.metric), { kills: b.kills, rank: ranked(b.rank) }]),
    ),
    activities: Object.fromEntries(
      Object.values(data.activities)
        .filter((a) => a.score > 0)
        .map((a) => [metricName(a.metric), { score: a.score, rank: ranked(a.rank) }]),
    ),
    gainedThisWeek: week
      ? {
          xp: week.data.skills.overall?.experience.gained ?? 0,
          levels: week.data.skills.overall?.level.gained ?? 0,
          xpBySkill: Object.fromEntries(
            Object.values(week.data.skills)
              .filter((s) => s.metric !== "overall" && s.experience.gained > 0)
              .map((s) => [skillName(s.metric), s.experience.gained]),
          ),
          bossKills: Object.fromEntries(
            Object.values(week.data.bosses)
              .filter((b) => b.kills.gained > 0)
              .map((b) => [metricName(b.metric), b.kills.gained]),
          ),
        }
      : null,
    lastUpdated: player.updatedAt,
    profileUrl: playerProfileUrl(player.username),
  };
}
