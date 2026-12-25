import { Clipboard, getSelectedText } from "@raycast/api";
import { useEffect, useRef, useState } from "react";

/** Longest selection used as a search; anything longer is probably not an item or page name. */
const MAX_LENGTH = 60;

/**
 * Search text state that starts from, in order: text passed in by another command or widget (`fallbackText`), or the
 * text selected in the app you were using when you opened the command. A selection only fills the search if you
 * haven't started typing, and only if it looks like a name: one short line.
 *
 * In some apps Raycast can't read the selection directly and copies it instead; when nothing is selected, that hands
 * back whatever is already on the clipboard. So a "selection" identical to the clipboard is ignored, since it's
 * probably stale. The catch: text that's selected and also just copied won't fill the search.
 */
export function useInitialSearch(fallbackText?: string | null): [string, (text: string) => void] {
  const [query, setQuery] = useState(fallbackText ?? "");
  const typed = useRef(false);

  useEffect(() => {
    if (fallbackText) return;
    // Read the clipboard first: Raycast's copy fallback briefly replaces it while reading the selection.
    Clipboard.readText()
      .catch(() => undefined)
      .then(async (clipboard) => [await getSelectedText(), clipboard] as const)
      .then(([text, clipboard]) => {
        const selection = text.trim();
        const looksLikeName = selection && selection.length <= MAX_LENGTH && !selection.includes("\n");
        if (!typed.current && looksLikeName && selection !== clipboard?.trim()) setQuery(selection);
      })
      .catch(() => undefined); // nothing selected, or Raycast can't read the selection in that app
  }, []);

  const onChange = (text: string) => {
    if (text !== query) typed.current = true;
    setQuery(text);
  };
  return [query, onChange];
}
