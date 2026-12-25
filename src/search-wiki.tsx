import { Action, ActionPanel, Icon, Image, LaunchProps, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { useInitialSearch } from "./lib/use-initial-search";
import { escapeMarkdown, searchWiki, WikiPage } from "./lib/wiki";

/** Tallest the page image is shown in the detail panel, in points. */
const IMAGE_HEIGHT = 140;

export default function SearchWiki(props: LaunchProps) {
  // Pre-filled from text selected in the app you were using, if any.
  const [query, setQuery] = useInitialSearch(props.fallbackText);
  const [showingDetail, setShowingDetail] = useState(true);
  const { data, isLoading } = usePromise(searchWiki, [query]);
  const results = query.trim() ? (data ?? []) : [];

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      throttle
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search the OSRS Wiki..."
      isShowingDetail={showingDetail && results.length > 0}
    >
      {query.trim() === "" ? (
        <List.EmptyView
          icon={Icon.Book}
          title="Search the Old School RuneScape Wiki"
          description="Searches article text, so questions like “how to get to zanaris” work too."
        />
      ) : (
        results.map((page) => (
          <List.Item
            key={page.url}
            title={page.title}
            icon={page.image ? { source: page.image.url, mask: Image.Mask.RoundedRectangle } : Icon.Document}
            detail={<List.Item.Detail markdown={pageMarkdown(page)} />}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.OpenInBrowser url={page.url} />
                  <Action.CopyToClipboard title="Copy URL" content={page.url} />
                  <Action.CopyToClipboard
                    title="Copy as Markdown Link"
                    content={`[${page.title}](${page.url})`}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </ActionPanel.Section>
                <Action
                  title={showingDetail ? "Hide Details" : "Show Details"}
                  icon={Icon.Sidebar}
                  shortcut={{ modifiers: ["cmd"], key: "d" }}
                  onAction={() => setShowingDetail((s) => !s)}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

/** Image, title, where the search matched, then the article's intro. */
function pageMarkdown(page: WikiPage): string {
  const image = page.image
    ? // Never enlarge small images (they'd blur); shrink tall ones to fit.
      `![${escapeMarkdown(page.title)}](${page.image.url}${page.image.url.includes("?") ? "&" : "?"}raycast-height=${Math.min(
        IMAGE_HEIGHT,
        page.image.height,
      )})`
    : "";
  const intro = page.intro
    .split(/\n+/)
    .map((paragraph) => escapeMarkdown(paragraph))
    .join("\n\n");

  return [
    image,
    `# ${escapeMarkdown(page.title)}`,
    page.snippet && !snippetInIntro(page) ? `> …${page.snippet}…` : "",
    intro,
    `[Read on the wiki →](${page.url})`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Whether the matched snippet is just part of the intro, which is shown anyway. */
function snippetInIntro(page: WikiPage): boolean {
  const plain = (text: string) => text.replace(/\\(.)/g, "$1").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  const snippet = plain(page.snippet);
  return snippet.length > 0 && plain(page.intro).includes(snippet.slice(0, 60));
}
