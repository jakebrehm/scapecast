import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Grid,
  Icon,
  Image,
  Keyboard,
  LaunchProps,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReactNode, useEffect, useState } from "react";
import { MetricProfile, PlayerProfile, SkillProfile } from "./components/player-profiles";
import { formatNumber, timeAgo } from "./lib/format";
import { HttpError } from "./lib/http";
import { isSaved, recordRecent, removeRecent, toggleSaved, usePlayerLists } from "./lib/players";
import { accountBadgeUrl, COMBAT_ICON_URL, metricIconUrl, metricName, skillIconUrl, skillName } from "./lib/skills";
import { SpriteSource, usePixelSprites } from "./lib/use-sprites";
import { getGains, getPlayer, Player, PlayerGains, playerProfileUrl, updatePlayer } from "./lib/wom";

type Props = LaunchProps<{ arguments: Arguments.LookupPlayer }>;

type Category = "all" | "skills" | "bosses" | "activities";
const CATEGORIES: Record<Category, string> = {
  all: "Everything",
  skills: "Skills",
  bosses: "Bosses",
  activities: "Activities",
};

const PLACEHOLDER = "sprite-placeholder.png";

/** One tile of the grid, and the profile page it opens. */
type Tile = {
  id: string;
  title: string;
  subtitle: string;
  /** Pixel-art image to upscale, or a vector icon for tiles without one. */
  sprite?: SpriteSource;
  icon?: Image.ImageLike;
  /** Shown in the tile's corner, e.g. a green arrow for XP gained this week. */
  accessory?: Grid.Item.Accessory;
  profile: ReactNode;
};

/**
 * Opens the typed username or the default one straight away; with neither, shows the player picker (saved and
 * recently viewed players).
 */
export default function LookUpPlayer(props: Props) {
  const { defaultUsername } = getPreferenceValues<Preferences.LookupPlayer>();
  const username = (props.arguments.username || defaultUsername || "").trim();
  return username ? <PlayerGrid username={username} /> : <PlayerPicker />;
}

/**
 * A player's hiscores as a grid, like the in-game skills tab: an overview, then skills, bosses and activities.
 * Enter opens a profile page for the tile.
 */
function PlayerGrid({ username }: { username: string }) {
  const preferences = getPreferenceValues<Preferences.LookupPlayer>();
  const columns = Number(preferences.columns) || 6;
  const { lists } = usePlayerLists();
  const [category, setCategory] = useState<Category>("all");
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

  const reload = () => setReloadKey((k) => k + 1);

  // Remember players that load, under their own capitalization, for the picker's Recent section.
  const displayName = player.data?.displayName;
  useEffect(() => {
    if (displayName) void recordRecent(displayName);
  }, [displayName]);

  const name = displayName ?? username;
  const saved = isSaved(lists, name);

  // Shared by every tile and profile page.
  const actions = (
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
          title={saved ? "Remove from Saved Players" : "Save Player"}
          icon={saved ? Icon.StarDisabled : Icon.Star}
          shortcut={Keyboard.Shortcut.Common.Pin}
          onAction={() => toggleSavedWithToast(name)}
        />
        <Action.Push
          title="Look up Another Player"
          icon={Icon.MagnifyingGlass}
          shortcut={{ modifiers: ["cmd"], key: "l" }}
          target={<PlayerPicker />}
        />
        <Action
          title="Reload"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={reload}
        />
      </ActionPanel.Section>
    </>
  );

  const sections = player.data?.latestSnapshot ? buildSections(player.data, gains.data, actions) : undefined;
  const allTiles = sections ? Object.values(sections).flat() : [];
  const sprites = usePixelSprites(allTiles.flatMap((tile) => (tile.sprite ? [tile.sprite] : [])));

  if (!sections) {
    const notTracked = player.error instanceof HttpError && player.error.status === 404;
    return (
      <Grid isLoading={player.isLoading}>
        {!player.isLoading && (
          <Grid.EmptyView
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
                <Action.Push title="Look up Another Player" icon={Icon.MagnifyingGlass} target={<PlayerPicker />} />
                <Action title="Reload" icon={Icon.ArrowClockwise} onAction={reload} />
              </ActionPanel>
            }
          />
        )}
      </Grid>
    );
  }

  const shown = (key: Category) => category === "all" || category === key;

  return (
    <Grid
      columns={columns}
      inset={Grid.Inset.Small}
      isLoading={player.isLoading || gains.isLoading}
      navigationTitle={player.data!.displayName}
      searchBarPlaceholder="Filter skills, bosses and activities..."
      searchBarAccessory={
        <Grid.Dropdown tooltip="Show" value={category} onChange={(value) => setCategory(value as Category)}>
          {(Object.keys(CATEGORIES) as Category[]).map((key) => (
            <Grid.Dropdown.Item key={key} value={key} title={CATEGORIES[key]} />
          ))}
        </Grid.Dropdown>
      }
    >
      {category === "all" && (
        <TileSection title="Overview" tiles={sections.overview} sprites={sprites} actions={actions} />
      )}
      {shown("skills") && <TileSection title="Skills" tiles={sections.skills} sprites={sprites} actions={actions} />}
      {shown("bosses") && (
        <TileSection
          title="Bosses"
          subtitle={sections.bosses.length ? `${sections.bosses.length} killed` : "None killed yet"}
          tiles={sections.bosses}
          sprites={sprites}
          actions={actions}
        />
      )}
      {shown("activities") && (
        <TileSection title="Activities" tiles={sections.activities} sprites={sprites} actions={actions} />
      )}
    </Grid>
  );
}

/** Saved and recently viewed players; typing a name offers to look it up. */
function PlayerPicker() {
  const [searchText, setSearchText] = useState("");
  const { lists, isLoading } = usePlayerLists();
  const typed = searchText.trim();
  const matches = (n: string) => n.toLowerCase().includes(typed.toLowerCase());

  const saved = (lists?.saved ?? []).filter(matches);
  const recent = (lists?.recent ?? []).filter((p) => matches(p.name) && !isSaved(lists, p.name));
  const exact = [...saved, ...recent.map((p) => p.name)].some((n) => n.toLowerCase() === typed.toLowerCase());

  const playerItem = (name: string, accessory?: List.Item.Accessory) => {
    const isPlayerSaved = isSaved(lists, name);
    return (
      <List.Item
        key={name}
        title={name}
        icon={isPlayerSaved ? { source: Icon.Star, tintColor: Color.Yellow } : Icon.Person}
        accessories={accessory ? [accessory] : undefined}
        actions={
          <ActionPanel>
            <Action.Push title="Look up Player" icon={Icon.MagnifyingGlass} target={<PlayerGrid username={name} />} />
            <Action
              title={isPlayerSaved ? "Remove from Saved Players" : "Save Player"}
              icon={isPlayerSaved ? Icon.StarDisabled : Icon.Star}
              shortcut={Keyboard.Shortcut.Common.Pin}
              onAction={() => toggleSavedWithToast(name)}
            />
            {!isPlayerSaved && (
              <Action
                title="Remove from Recent"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => removeRecent(name)}
              />
            )}
            <Action.OpenInBrowser title="Open on Wise Old Man" url={playerProfileUrl(name)} />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Type a username, or pick a player below..."
      navigationTitle="Look up OSRS Player"
    >
      {typed && !exact && (
        <List.Section title="Look Up">
          <List.Item
            title={typed}
            subtitle="Look up this player"
            icon={Icon.MagnifyingGlass}
            actions={
              <ActionPanel>
                <Action.Push title="Look up Player" target={<PlayerGrid username={typed} />} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title="Saved">{saved.map((name) => playerItem(name))}</List.Section>
      <List.Section title="Recent">
        {recent.map((p) => playerItem(p.name, { text: timeAgo(p.viewedAt / 1000), tooltip: "Last viewed" }))}
      </List.Section>
      {!typed && saved.length === 0 && recent.length === 0 && (
        <List.EmptyView
          icon={Icon.Person}
          title="Which player?"
          description="Type a username to look them up. Players you view show up here, and you can save favorites. Set your own username in the extension's settings to open straight to your stats."
          actions={
            <ActionPanel>
              <Action title="Set Your Username" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

async function toggleSavedWithToast(name: string) {
  const nowSaved = await toggleSaved(name);
  await showToast({
    style: Toast.Style.Success,
    title: nowSaved ? "Player saved" : "Removed from saved players",
    message: name,
  });
}

function TileSection({
  title,
  subtitle,
  tiles,
  sprites,
  actions,
}: {
  title: string;
  subtitle?: string;
  tiles: Tile[];
  sprites: Record<string, string | null>;
  actions: ReactNode;
}) {
  return (
    <Grid.Section title={title} subtitle={subtitle}>
      {tiles.map((tile) => (
        <Grid.Item
          key={tile.id}
          title={tile.title}
          subtitle={tile.subtitle}
          content={tile.sprite ? { source: sprites[tile.sprite.key] ?? PLACEHOLDER } : (tile.icon ?? Icon.Circle)}
          accessory={tile.accessory}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                <Action.Push title="Show Profile" icon={Icon.Sidebar} target={tile.profile} />
              </ActionPanel.Section>
              {actions}
            </ActionPanel>
          }
        />
      ))}
    </Grid.Section>
  );
}

/** The tiles for each section; every profile page gets the grid's shared actions. */
function buildSections(player: Player, gains: PlayerGains | undefined, actions: ReactNode) {
  const data = player.latestSnapshot!.data;
  const week = gains?.data;
  const playerProfile = <PlayerProfile player={player} gains={gains} actions={actions} />;
  const collections = data.activities.collections_logged?.score ?? -1;
  const badge = accountBadgeUrl(player.type);

  const overview: Tile[] = [
    {
      id: "player",
      title: player.displayName,
      subtitle:
        player.type === "regular" ? "Profile" : player.type === "ultimate" ? "Ultimate" : capitalize(player.type),
      sprite: badge ? { key: `badge-${player.type}`, url: badge } : undefined,
      icon: { source: Icon.Person, tintColor: Color.SecondaryText },
      profile: playerProfile,
    },
    {
      id: "total",
      title: "Total Level",
      subtitle: formatNumber(data.skills.overall.level),
      sprite: { key: "skill-overall", url: skillIconUrl("overall") },
      accessory: weeklyAccessory(week?.skills.overall?.experience.gained, "XP"),
      profile: playerProfile,
    },
    {
      id: "combat",
      title: "Combat Level",
      subtitle: String(player.combatLevel),
      sprite: { key: "icon-combat", url: COMBAT_ICON_URL },
      profile: playerProfile,
    },
  ];

  const skills: Tile[] = Object.values(data.skills)
    .filter((skill) => skill.metric !== "overall")
    .map((skill) => ({
      id: skill.metric,
      title: skillName(skill.metric),
      subtitle: String(skill.level),
      sprite: { key: `skill-${skill.metric}`, url: skillIconUrl(skill.metric) },
      accessory: weeklyAccessory(week?.skills[skill.metric]?.experience.gained, "XP"),
      profile: <SkillProfile skill={skill} gains={gains} actions={actions} />,
    }));

  const bosses: Tile[] = Object.values(data.bosses)
    .filter((boss) => boss.kills > 0)
    .sort((a, b) => b.kills - a.kills)
    .map((boss) => {
      const sprite = metricSprite(boss.metric);
      return {
        id: boss.metric,
        title: metricName(boss.metric),
        subtitle: `${formatNumber(boss.kills)} kc`,
        sprite,
        accessory: weeklyAccessory(week?.bosses[boss.metric]?.kills.gained, "kills"),
        profile: <MetricProfile value={boss} gains={gains} icon={sprite} actions={actions} />,
      };
    });

  const activities: Tile[] = Object.values(data.activities)
    .filter((activity) => activity.score > 0)
    .map((activity) => {
      const sprite = metricSprite(activity.metric);
      return {
        id: activity.metric,
        title: metricName(activity.metric),
        subtitle: formatNumber(activity.score),
        sprite,
        accessory: weeklyAccessory(week?.activities[activity.metric]?.score.gained, "gained"),
        profile: <MetricProfile value={activity} gains={gains} icon={sprite} actions={actions} />,
      };
    });

  // Shown in the overview as a tile too, since it's one of the headline numbers.
  if (collections >= 0) {
    const logged = activities.find((tile) => tile.id === "collections_logged");
    if (logged) overview.push({ ...logged, id: "overview-collections" });
  }

  return { overview, skills, bosses, activities };
}

/** A boss or activity icon from Wise Old Man, upscaled and cached on disk like the other sprites. */
function metricSprite(metric: string): SpriteSource {
  return { key: `metric-${metric}`, url: metricIconUrl(metric) };
}

/** A small green arrow in the tile's corner when something was gained this week, with the amount on hover. */
function weeklyAccessory(gained: number | undefined, unit: string): Grid.Item.Accessory | undefined {
  if (!gained || gained <= 0) return undefined;
  return {
    icon: { source: Icon.ArrowUp, tintColor: Color.Green },
    tooltip: `+${formatNumber(gained)} ${unit} this week`,
  };
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}
