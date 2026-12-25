import { Cache } from "@raycast/api";
import { cachedJson, HOUR } from "./http";

const WIKI_API = "https://oldschool.runescape.wiki/api.php";

// Search results per query, kept for a day. Oldest queries are evicted first once the cache is full.
const searchCache = new Cache({ namespace: "wiki-search", capacity: 2 * 1024 * 1024 });

export type WikiPage = {
  title: string;
  url: string;
  /** Where the search matched in the article, as markdown with the matching words in bold. */
  snippet: string;
  /** The article's opening, as plain text (a few hundred characters). */
  intro: string;
  image?: { url: string; width: number; height: number };
};

type SearchResponse = {
  query?: {
    pages?: {
      title: string;
      index: number;
      fullurl: string;
      snippet?: string;
      extract?: string;
      thumbnail?: { source: string; width: number; height: number };
    }[];
  };
};

/**
 * Full-text search of the wiki's articles, in one request: the wiki's search engine ranks the pages (it also matches
 * partial words and titles), and each page comes with its image, an intro and the snippet that matched.
 */
export function searchWiki(query: string): Promise<WikiPage[]> {
  const q = query.trim();
  if (!q) return Promise.resolve([]);

  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    generator: "search",
    gsrsearch: q,
    gsrlimit: "20",
    gsrnamespace: "0",
    gsrprop: "snippet",
    prop: "pageimages|extracts|info",
    piprop: "thumbnail",
    pithumbsize: "320",
    pilimit: "20",
    exintro: "1",
    explaintext: "1",
    exchars: "500",
    exlimit: "20",
    inprop: "url",
  });

  return cachedJson<WikiPage[]>(`search2:${q.toLowerCase()}`, `${WIKI_API}?${params}`, {
    ttl: 24 * HOUR,
    cache: searchCache,
    // Keep only what's shown, in the search engine's order (the API returns pages unordered, with an index).
    transform: (raw) =>
      [...((raw as SearchResponse).query?.pages ?? [])]
        .sort((a, b) => a.index - b.index)
        .map((page): WikiPage => ({
          title: page.title,
          url: page.fullurl,
          snippet: snippetToMarkdown(page.snippet ?? ""),
          intro: (page.extract ?? "").trim(),
          image: page.thumbnail
            ? { url: page.thumbnail.source, width: page.thumbnail.width, height: page.thumbnail.height }
            : undefined,
        })),
  });
}

/** Escape text so markdown shows it as written. */
export function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_[\]#|<>])/g, "\\$1");
}

/** The search API's HTML snippet (matches wrapped in <span class="searchmatch">) as markdown with bold matches. */
function snippetToMarkdown(html: string): string {
  return html
    .split(/(<span class="searchmatch">.*?<\/span>)/)
    .map((part) => {
      const match = part.match(/^<span class="searchmatch">(.*?)<\/span>$/);
      const text = escapeMarkdown(decodeEntities((match ? match[1] : part).replace(/<[^>]+>/g, "")));
      return match ? `**${text}**` : text;
    })
    .join("")
    .replace(/\*\*\s*\*\*/g, " ") // join adjacent bold words: "**poison** **immunity**" -> "**poison immunity**"
    .trim();
}

function decodeEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/** The most article text handed to Raycast AI at once; long guides are cut off here. */
const MAX_ARTICLE_CHARS = 12_000;

export type WikiArticle = { title: string; url: string; text: string; truncated: boolean };

/** A whole article as plain text (following redirects), for Raycast AI to read. Undefined if there's no such page. */
export async function getWikiArticle(title: string): Promise<WikiArticle | undefined> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    redirects: "1",
    prop: "extracts|info",
    explaintext: "1",
    inprop: "url",
    titles: title.trim(),
  });
  type Response = { query?: { pages?: { title: string; missing?: boolean; extract?: string; fullurl?: string }[] } };
  // Only the trimmed article is cached, not the whole response.
  const article = await cachedJson<WikiArticle | null>(
    `article:${title.trim().toLowerCase()}`,
    `${WIKI_API}?${params}`,
    {
      ttl: 24 * HOUR,
      cache: searchCache,
      transform: (raw) => {
        const page = (raw as Response).query?.pages?.[0];
        if (!page || page.missing || !page.extract) return null;
        return {
          title: page.title,
          url:
            page.fullurl ?? `https://oldschool.runescape.wiki/w/${encodeURIComponent(page.title.replace(/ /g, "_"))}`,
          text: page.extract.slice(0, MAX_ARTICLE_CHARS),
          truncated: page.extract.length > MAX_ARTICLE_CHARS,
        } satisfies WikiArticle;
      },
    },
  );
  return article ?? undefined;
}
