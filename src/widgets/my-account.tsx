import {
  Action,
  ActionPanel,
  getPreferenceValues,
  launchCommand,
  LaunchType,
  openExtensionPreferences,
  Widget,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { formatNumber } from "../lib/format";
import { skillName } from "../lib/skills";
import { getGains, getPlayer, playerProfileUrl } from "../lib/wom";

/** The highest total level, with every skill (including Sailing) at 99. */
const MAX_TOTAL_LEVEL = 24 * 99;
const MAX_COMBAT_LEVEL = 126;

/**
 * Your account at a glance, for the username in the extension's settings: total and combat level, this week's XP and
 * most-trained skill, boss kills and collection log count. Only reads Wise Old Man's data (never asks it to update
 * from the hiscores), refreshing hourly in the background.
 */
export default function MyAccountWidget() {
  const username = (getPreferenceValues<Preferences>().defaultUsername ?? "").trim();
  const player = usePromise(getPlayer, [username], {
    execute: username.length > 0,
    onError: () => undefined, // the empty state says what went wrong
  });
  const gains = usePromise((name: string) => getGains(name, "week"), [username], {
    execute: player.data != null,
    onError: () => undefined,
  });

  // While the card is on screen, check for fresher data now and then. Cached, so this rarely makes a request.
  useEffect(() => {
    const timer = setInterval(
      () => {
        player.revalidate();
        gains.revalidate();
      },
      5 * 60 * 1000,
    );
    return () => clearInterval(timer);
  }, [player.revalidate, gains.revalidate]);

  const actions = (
    <ActionPanel>
      <Action
        title="Open in Look up OSRS Player"
        onAction={() =>
          launchCommand({ name: "lookup-player", type: LaunchType.UserInitiated, arguments: { username } })
        }
      />
      {username && <Action.OpenInBrowser title="Open on Wise Old Man" url={playerProfileUrl(username)} />}
      <Action title="Set Your Username" onAction={openExtensionPreferences} />
    </ActionPanel>
  );

  if (!username) {
    return (
      <Widget.Stats isLoading={false} actions={actions}>
        <Widget.EmptyState title="Set your username" subtitle="Add your RuneScape name in Scapecast's settings." />
      </Widget.Stats>
    );
  }

  const data = player.data?.latestSnapshot?.data;
  if (!player.data || !data) {
    return (
      <Widget.Stats isLoading={player.isLoading} actions={actions}>
        {!player.isLoading && (
          <Widget.EmptyState
            title={`Couldn't load ${username}`}
            subtitle={player.error?.message ?? "Wise Old Man has no stats for this player yet."}
          />
        )}
      </Widget.Stats>
    );
  }

  const week = gains.data?.data;
  const weekXp = week?.skills.overall?.experience.gained ?? 0;
  const topSkill = week
    ? Object.values(week.skills)
        .filter((s) => s.metric !== "overall" && s.experience.gained > 0)
        .sort((a, b) => b.experience.gained - a.experience.gained)[0]
    : undefined;
  const weekKills = week ? Object.values(week.bosses).reduce((sum, b) => sum + Math.max(0, b.kills.gained), 0) : 0;
  const collections = data.activities.collections_logged?.score ?? -1;
  const updated = player.data.updatedAt ? new Date(player.data.updatedAt).toLocaleString() : "never";

  // Most important first: narrow cards only show the first few.
  return (
    <Widget.Stats isLoading={false} actions={actions}>
      <Widget.Stats.Item
        title={`${player.data.displayName} · Total level`}
        value={formatNumber(data.skills.overall.level)}
        fraction={data.skills.overall.level / MAX_TOTAL_LEVEL}
        tooltip={`${formatNumber(data.skills.overall.experience)} XP. Last updated on Wise Old Man: ${updated}.`}
      />
      <Widget.Stats.Item title="XP this week" value={`+${compact(weekXp)}`} />
      <Widget.Stats.Item title="Boss kills this week" value={`+${formatNumber(weekKills)}`} />
      {collections >= 0 && <Widget.Stats.Item title="Collections logged" value={formatNumber(collections)} />}
      <Widget.Stats.Item
        title="Combat level"
        value={String(player.data.combatLevel)}
        fraction={player.data.combatLevel / MAX_COMBAT_LEVEL}
      />
      <Widget.Stats.Item
        title={topSkill ? `Most trained: ${skillName(topSkill.metric)}` : "Most trained this week"}
        value={topSkill ? `+${compact(topSkill.experience.gained)}` : "—"}
      />
    </Widget.Stats>
  );
}

/** Short number, e.g. 1.2M, 450K. */
function compact(value: number): string {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}
