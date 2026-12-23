import { Action, ActionPanel, Cache, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { cachedJson, HOUR } from "./lib/http";

const WIKI_API = "https://oldschool.runescape.wiki/api.php";

// Search results per query, kept for a day. Oldest queries are evicted first once the cache is full.
const searchCache = new Cache({ namespace: "wiki-search", capacity: 1024 * 1024 });

// MediaWiki opensearch returns [query, titles[], descriptions[], urls[]].
type OpenSearchResponse = [string, string[], string[], string[]];

type WikiResult = { title: string; url: string };

async function searchWiki(query: string): Promise<WikiResult[]> {
  const q = query.trim();
  if (!q) return [];
  const params = new URLSearchParams({ action: "opensearch", search: q, limit: "20", namespace: "0", format: "json" });
  return cachedJson<WikiResult[]>(`search:${q.toLowerCase()}`, `${WIKI_API}?${params}`, {
    ttl: 24 * HOUR,
    cache: searchCache,
    transform: (raw) => {
      const [, titles, , urls] = raw as OpenSearchResponse;
      return titles.map((title, i) => ({ title, url: urls[i] }));
    },
  });
}

export default function SearchWiki() {
  const [query, setQuery] = useState("");
  const { data, isLoading } = usePromise(searchWiki, [query]);
  const results = query.trim() ? (data ?? []) : [];

  return (
    <List isLoading={isLoading} onSearchTextChange={setQuery} searchBarPlaceholder="Search the OSRS Wiki..." throttle>
      {query.trim() === "" ? (
        <List.EmptyView icon={Icon.Book} title="Search the Old School RuneScape Wiki" />
      ) : (
        results.map((result) => (
          <List.Item
            key={result.url}
            icon={Icon.Document}
            title={result.title}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser url={result.url} />
                <Action.CopyToClipboard title="Copy URL" content={result.url} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
