import { getSelectedText } from "@raycast/api";
import { useEffect, useRef, useState } from "react";

/** Longest selection used as a search; anything longer is probably not an item or page name. */
const MAX_LENGTH = 60;

/**
 * Search text state that starts from, in order: text passed in by another command or widget (`fallbackText`), or the
 * text selected in the app you were using when you opened the command. A selection only fills the search if you
 * haven't started typing, and only if it looks like a name: one short line.
 */
export function useInitialSearch(fallbackText?: string | null): [string, (text: string) => void] {
  const [query, setQuery] = useState(fallbackText ?? "");
  const typed = useRef(false);

  useEffect(() => {
    if (fallbackText) return;
    getSelectedText()
      .then((text) => {
        const selection = text.trim();
        if (!typed.current && selection && selection.length <= MAX_LENGTH && !selection.includes("\n")) {
          setQuery(selection);
        }
      })
      .catch(() => undefined); // nothing selected, or Raycast can't read the selection in that app
  }, []);

  const onChange = (text: string) => {
    if (text !== query) typed.current = true;
    setQuery(text);
  };
  return [query, onChange];
}
