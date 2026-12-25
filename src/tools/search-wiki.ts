import { searchWiki } from "../lib/wiki";

type Input = {
  /** What to search the OSRS Wiki for: a page name ("Zulrah") or keywords from the question ("zanaris access"). */
  query: string;
};

/**
 * Search the Old School RuneScape Wiki's articles. Returns the best matches with each page's opening paragraph.
 * Use read-wiki-page afterwards when the answer needs more than the opening.
 */
export default async function tool(input: Input) {
  const pages = await searchWiki(input.query);
  return pages.slice(0, 8).map((page) => ({
    title: page.title,
    url: page.url,
    intro: page.intro,
    // The snippet is markdown with escapes and bold; plain text is enough here.
    matchedText: page.snippet.replace(/\*\*/g, "").replace(/\\(.)/g, "$1"),
  }));
}
