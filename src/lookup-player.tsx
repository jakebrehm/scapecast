import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Image,
  Keyboard,
  LaunchProps,
  List,
  openCommandPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { formatNumber, timeAgo } from "./lib/format";
import { HttpError } from "./lib/http";
import { levelProgress, metricName, progressBar, skillIconUrl, skillName } from "./lib/skills";
import {
  ActivityValue,
  BossValue,
  getGains,
  getPlayer,
  Player,
  PlayerGains,
  playerProfileUrl,
  SkillValue,
  updatePlayer,
} from "./lib/wom";

type Props = LaunchProps<{ arguments: Arguments.LookupPlayer }>;

export default function LookUpPlayer(props: Props) {
  const { defaultUsername } = getPreferenceValues<Preferences.LookupPlayer>();
  const username = (props.arguments.username || defaultUsername || "").trim();
  const [showingDetail, setShowingDetail] = useState(true);
  // Bumping this re-runs the fetches with force = true, bypassing the cache.
  const [reloadKey, setReloadKey] = useState(0);

  const player = usePromise((name: string, key: number) => getPlayer(name, key > 0), [username, reloadKey], {
    execute: username.length > 0,
    onError: () => undefined, // shown in the empty view instead of a toast
  });
  const gains = usePromise((name: string, key: number) => getGains(name, "week", key > 0), [username, reloadKey], {
    execute: player.data != null,
    onError: () => undefined, // gains are optional extras
  });

  async function update() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Updating from the hiscores..." });
    try {
      await updatePlayer(username); // writes the fresh player into the cache
      await getGains(username, "week", true);
      player.revalidate();
      gains.revalidate();
      toast.style = Toast.Style.Success;
      toast.title = "Player updated";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't update player";
      toast.message =
        error instanceof HttpError && error.status === 429
          ? "Wise Old Man limits how often players can be updated. Try again later."
          : error instanceof HttpError && error.status === 400
            ? "That player wasn't found on the official hiscores."
            : String(error);
    }
  }

  const commonActions = (
    <>
      <ActionPanel.Section>
        <Action
          title="Update from Hiscores"
          icon={Icon.Download}
          shortcut={{ modifiers: ["cmd"], key: "u" }}
          onAction={update}
        />
        <Action.OpenInBrowser
          title="Open on Wise Old Man"
          url={playerProfileUrl(username)}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title={showingDetail ? "Hide Details" : "Show Details"}
          icon={Icon.Sidebar}
          shortcut={{ modifiers: ["cmd"], key: "d" }}
          onAction={() => setShowingDetail((s) => !s)}
        />
        <Action
          title="Reload"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => setReloadKey((k) => k + 1)}
        />
      </ActionPanel.Section>
    </>
  );

  if (!username) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Person}
          title="Which player?"
          description="Type a username after the command name, or set a default username in the command's settings."
          actions={
            <ActionPanel>
              <Action title="Set Default Username" icon={Icon.Gear} onAction={openCommandPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const data = player.data?.latestSnapshot?.data;
  if (!player.data || !data) {
    const notTracked = player.error instanceof HttpError && player.error.status === 404;
    return (
      <List isLoading={player.isLoading}>
        {!player.isLoading && (
          <List.EmptyView
            icon={notTracked ? Icon.MagnifyingGlass : Icon.Warning}
            title={notTracked ? `${username} isn't tracked on Wise Old Man yet` : "Couldn't load player"}
            description={
              notTracked
                ? "Press Enter to start tracking them. Wise Old Man will read their stats from the official hiscores."
                : player.error?.message
            }
            actions={
              <ActionPanel>
                <Action
                  title={notTracked ? "Track on Wise Old Man" : "Update from Hiscores"}
                  icon={Icon.Download}
                  onAction={update}
                />
                <Action title="Reload" icon={Icon.ArrowClockwise} onAction={() => setReloadKey((k) => k + 1)} />
              </ActionPanel>
            }
          />
        )}
      </List>
    );
  }

  const p = player.data;
  const skills = Object.values(data.skills).filter((s) => s.metric !== "overall");
  const bosses = Object.values(data.bosses)
    .filter((b) => b.kills > 0)
    .sort((a, b) => b.kills - a.kills);
  const activities = Object.values(data.activities).filter((a) => a.score > 0);
  const weekGains = gains.data?.data;

  return (
    <List
      isLoading={player.isLoading || gains.isLoading}
      isShowingDetail={showingDetail}
      navigationTitle={p.displayName}
      searchBarPlaceholder="Filter skills, bosses and activities..."
    >
      <List.Section title="Player">
        <List.Item
          title={p.displayName}
          icon={accountIcon(p)}
          accessories={showingDetail ? undefined : [{ text: `Total ${formatNumber(data.skills.overall.level)}` }]}
          detail={<List.Item.Detail markdown={overviewMarkdown(p, gains.data)} />}
          actions={<ActionPanel>{commonActions}</ActionPanel>}
        />
      </List.Section>

      <List.Section title="Skills">
        {skills.map((skill) => {
          const gained = weekGains?.skills[skill.metric]?.experience.gained ?? 0;
          return (
            <List.Item
              key={skill.metric}
              title={skillName(skill.metric)}
              icon={skillIconUrl(skill.metric)}
              accessories={[
                ...(!showingDetail && gained > 0
                  ? [{ text: { value: `+${compact(gained)} xp`, color: Color.Green }, tooltip: "Gained this week" }]
                  : []),
                { text: String(skill.level) },
              ]}
              detail={<List.Item.Detail markdown={skillMarkdown(skill, gains.data)} />}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <Action.OpenInBrowser
                      title="Open Skill on Wiki"
                      url={`https://oldschool.runescape.wiki/w/${skillName(skill.metric)}`}
                    />
                    <Action.CopyToClipboard title="Copy XP" content={String(Math.max(0, skill.experience))} />
                  </ActionPanel.Section>
                  {commonActions}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>

      {bosses.length > 0 && (
        <List.Section title="Bosses" subtitle={`${bosses.length} killed`}>
          {bosses.map((boss) => (
            <List.Item
              key={boss.metric}
              title={metricName(boss.metric)}
              icon={Icon.Bolt}
              accessories={[{ text: formatNumber(boss.kills), tooltip: "Kill count" }]}
              detail={<List.Item.Detail markdown={bossMarkdown(boss, gains.data)} />}
              actions={<ActionPanel>{commonActions}</ActionPanel>}
            />
          ))}
        </List.Section>
      )}

      {activities.length > 0 && (
        <List.Section title="Activities">
          {activities.map((activity) => (
            <List.Item
              key={activity.metric}
              title={metricName(activity.metric)}
              icon={activityIcon(activity.metric)}
              accessories={[{ text: formatNumber(activity.score) }]}
              detail={<List.Item.Detail markdown={activityMarkdown(activity, gains.data)} />}
              actions={<ActionPanel>{commonActions}</ActionPanel>}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

// ---------- Detail markdown ----------

const ACCOUNT_TYPES: Record<Player["type"], string> = {
  unknown: "Unknown account type",
  regular: "Regular",
  ironman: "Ironman",
  hardcore: "Hardcore Ironman",
  ultimate: "Ultimate Ironman",
};

const BUILDS: Record<Player["build"], string> = {
  main: "Main",
  f2p: "Free-to-play",
  lvl3: "Level 3",
  zerker: "Zerker",
  def1: "1 Defence pure",
  hp10: "10 Hitpoints pure",
  f2p_lvl3: "Free-to-play level 3",
};

function overviewMarkdown(p: Player, gains: PlayerGains | undefined): string {
  const data = p.latestSnapshot!.data;
  const overall = data.skills.overall;
  const week = gains?.data;
  const updated = p.updatedAt ? timeAgo(Date.parse(p.updatedAt) / 1000) : "never";
  const status = p.status === "active" ? "" : ` · **${capitalize(p.status)}**`;

  let weekTable = "_No changes recorded this week._";
  if (week) {
    const xp = week.skills.overall?.experience.gained ?? 0;
    const levels = week.skills.overall?.level.gained ?? 0;
    const top = Object.values(week.skills)
      .filter((s) => s.metric !== "overall" && s.experience.gained > 0)
      .sort((a, b) => b.experience.gained - a.experience.gained)
      .slice(0, 3)
      .map((s) => `${skillName(s.metric)} (+${compact(s.experience.gained)})`)
      .join(", ");
    const kills = Object.values(week.bosses).reduce((sum, b) => sum + Math.max(0, b.kills.gained), 0);
    if (xp > 0 || kills > 0) {
      weekTable = table("This week", [
        ["XP gained", `+${formatNumber(xp)}`],
        ["Levels gained", `+${levels}`],
        ["Most trained", top || "—"],
        ["Boss kills", `+${formatNumber(kills)}`],
        ["Efficient hours gained", `+${(week.computed.ehp?.value.gained ?? 0).toFixed(1)}`],
      ]);
    }
  }

  const collections = data.activities.collections_logged?.score ?? -1;
  return [
    `# ${p.displayName}`,
    `## Total level ${formatNumber(overall.level)}  ·  Combat ${p.combatLevel}`,
    `${ACCOUNT_TYPES[p.type]} · ${BUILDS[p.build]}${status} · Updated ${updated}`,
    "---",
    weekTable,
    table("Account", [
      ["Total XP", formatNumber(overall.experience)],
      ["Overall rank", rank(overall.rank)],
      ["Efficient hours played", `${formatNumber(Math.round(p.ehp))} (${rank(data.computed.ehp?.rank ?? -1)})`],
      ["Efficient hours bossed", `${formatNumber(Math.round(p.ehb))} (${rank(data.computed.ehb?.rank ?? -1)})`],
      ["Time to max", p.ttm > 0 ? `${formatNumber(Math.ceil(p.ttm))} efficient hours` : "Maxed"],
      ["Collections logged", collections >= 0 ? formatNumber(collections) : "—"],
      ["Tracked since", new Date(p.registeredAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })],
    ]),
  ].join("\n\n");
}

function skillMarkdown(skill: SkillValue, gains: PlayerGains | undefined): string {
  const gained = gains?.data.skills[skill.metric];
  const lines = [`## ${skillName(skill.metric)}`, `# Level ${skill.level}`];

  if (skill.experience < 0) {
    lines.push("_Not ranked on the hiscores yet._");
  } else {
    lines.push(`${formatNumber(skill.experience)} XP · ${rank(skill.rank)}`);
    const progress = levelProgress(skill.level, skill.experience);
    lines.push(
      `**${progress.target}:** ${(progress.fraction * 100).toFixed(1)}%`,
      "`" + progressBar(progress.fraction) + "`",
      progress.remaining > 0 ? `${formatNumber(progress.remaining)} XP to go` : "Complete",
    );
  }

  lines.push(
    "---",
    table("This week", [
      ["XP gained", `+${formatNumber(gained?.experience.gained ?? 0)}`],
      ["Levels gained", `+${gained?.level.gained ?? 0}`],
      ["Rank change", rankChange(gained?.rank)],
      ["Efficient hours", formatHours(skill.ehp)],
    ]),
  );
  return lines.join("\n\n");
}

function bossMarkdown(boss: BossValue, gains: PlayerGains | undefined): string {
  const gained = gains?.data.bosses[boss.metric];
  return [
    `## ${metricName(boss.metric)}`,
    `# ${formatNumber(boss.kills)} kills`,
    rank(boss.rank),
    "---",
    table("This week", [
      ["Kills", `+${formatNumber(Math.max(0, gained?.kills.gained ?? 0))}`],
      ["Rank change", rankChange(gained?.rank)],
      ["Efficient hours bossed", formatHours(boss.ehb)],
    ]),
  ].join("\n\n");
}

function activityMarkdown(activity: ActivityValue, gains: PlayerGains | undefined): string {
  const gained = gains?.data.activities[activity.metric];
  return [
    `## ${metricName(activity.metric)}`,
    `# ${formatNumber(activity.score)}`,
    rank(activity.rank),
    "---",
    table("This week", [
      ["Gained", `+${formatNumber(Math.max(0, gained?.score.gained ?? 0))}`],
      ["Rank change", rankChange(gained?.rank)],
    ]),
  ].join("\n\n");
}

// ---------- Helpers ----------

function accountIcon(p: Player): Image.ImageLike {
  const badge = { ironman: "Ironman", hardcore: "Hardcore_ironman", ultimate: "Ultimate_ironman" }[
    p.type as "ironman" | "hardcore" | "ultimate"
  ];
  return badge ? `https://oldschool.runescape.wiki/images/${badge}_chat_badge.png` : Icon.Person;
}

function activityIcon(metric: string): Image.ImageLike {
  if (metric.startsWith("clue_scrolls")) return Icon.Map;
  if (metric === "collections_logged") return Icon.Book;
  return Icon.Trophy;
}

/** Rows must be on consecutive lines; a blank line would end the table. */
function table(heading: string, rows: [string, string][]): string {
  return [`| ${heading} | |`, "| :-- | --: |", ...rows.map(([label, value]) => `| ${label} | ${value} |`)].join("\n");
}

function rank(value: number): string {
  return value > 0 ? `Rank ${formatNumber(value)}` : "Unranked";
}

/** A lower rank number is better, so a falling rank is shown as an improvement. */
function rankChange(delta: { gained: number; start: number; end: number } | undefined): string {
  if (!delta || delta.start <= 0 || delta.end <= 0 || delta.gained === 0) return "—";
  const places = formatNumber(Math.abs(delta.gained));
  return delta.gained < 0 ? `▲ ${places}` : `▼ ${places}`;
}

function formatHours(hours: number): string {
  return hours > 0 ? hours.toLocaleString("en-US", { maximumFractionDigits: 1 }) : "—";
}

/** Short number, e.g. 1.2M, 450K. */
function compact(value: number): string {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}
