import { useEffect, useRef, useState } from "react";
import { Item, itemIconUrl } from "./prices";
import { getPixelSprite } from "./sprites";

/** At most this many sprite downloads at once, to be gentle with the wiki when a page of new images appears. */
const CONCURRENCY = 4;

export type SpriteSource = { key: string; url: string };

/**
 * Enlarged sprites (file URLs) for a set of images, keyed by sprite key. Entries appear in the result as their
 * sprites finish; already-made sprites come from disk almost instantly. Null means the sprite couldn't be made.
 */
export function usePixelSprites(sources: SpriteSource[]): Record<string, string | null> {
  const [sprites, setSprites] = useState<Record<string, string | null>>({});
  const known = useRef(new Set<string>());
  const keys = sources.map((source) => source.key).join(",");

  useEffect(() => {
    let cancelled = false;
    const queue = sources.filter((source) => !known.current.has(source.key));

    async function worker() {
      for (let source = queue.shift(); source && !cancelled; source = queue.shift()) {
        const url = await getPixelSprite(source.key, source.url);
        if (cancelled) return;
        known.current.add(source.key);
        setSprites((current) => ({ ...current, [source.key]: url }));
      }
    }

    void Promise.all(Array.from({ length: CONCURRENCY }, worker));
    return () => {
      cancelled = true;
    };
    // Keyed on `keys`, not `sources`: the caller passes a new array on every render.
  }, [keys]);

  return sprites;
}

/** Enlarged item sprites, keyed by item id. */
export function useSprites(items: Item[]): Record<string, string | null> {
  return usePixelSprites(items.map((item) => ({ key: String(item.id), url: itemIconUrl(item) })));
}
