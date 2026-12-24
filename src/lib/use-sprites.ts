import { useEffect, useRef, useState } from "react";
import { Item } from "./prices";
import { getSprite } from "./sprites";

/** At most this many sprite downloads at once, to be gentle with the wiki when a page of new items appears. */
const CONCURRENCY = 4;

/**
 * Enlarged sprites (file URLs) for a set of items, keyed by item id. Items appear in the result as their sprites
 * finish; already-made sprites come from disk almost instantly. Null means the sprite couldn't be made.
 */
export function useSprites(items: Item[]): Record<number, string | null> {
  const [sprites, setSprites] = useState<Record<number, string | null>>({});
  const known = useRef(new Set<number>());
  const ids = items.map((item) => item.id).join(",");

  useEffect(() => {
    let cancelled = false;
    const queue = items.filter((item) => !known.current.has(item.id));

    async function worker() {
      for (let item = queue.shift(); item && !cancelled; item = queue.shift()) {
        const url = await getSprite(item);
        if (cancelled) return;
        known.current.add(item.id);
        setSprites((current) => ({ ...current, [item.id]: url }));
      }
    }

    void Promise.all(Array.from({ length: CONCURRENCY }, worker));
    return () => {
      cancelled = true;
    };
    // Keyed on `ids`, not `items`: the caller passes a new array on every render.
  }, [ids]);

  return sprites;
}
