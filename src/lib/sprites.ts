import { environment } from "@raycast/api";
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PNG } from "pngjs";
import { apiFetch } from "./http";
import { Item, itemIconUrl } from "./prices";

/**
 * Crisp, enlarged pixel-art sprites: item inventory sprites, and other small wiki images such as skill icons.
 *
 * Raycast smooths images it scales up, which blurs pixel art. Instead, the source image is upscaled here with
 * nearest-neighbour by a whole-number factor, centred on a fixed-size square canvas, and saved to disk. Every
 * sprite (and the placeholder shown while one loads) is the same size, so the layout never shifts.
 * Each file is a few KB; the folder is capped at MAX_FILES, dropping the least recently viewed.
 */

/** Canvas size in pixels. Shown at half this size, so it stays sharp on Retina screens. */
const CANVAS_PX = 256;
const DISPLAY_PX = CANVAS_PX / 2;
const MAX_FILES = 500;
const SPRITE_DIR = join(environment.supportPath, "sprites");
const PLACEHOLDER_PATH = join(environment.assetsPath, "sprite-placeholder.png");

const inFlight = new Map<string, Promise<string | null>>();

/** file:// URL of the enlarged sprite for an item, from disk if already made. Null if it can't be fetched. */
export function getSprite(item: Item): Promise<string | null> {
  return getPixelSprite(String(item.id), itemIconUrl(item));
}

/**
 * file:// URL of an enlarged copy of any small pixel-art image, such as a skill icon, saved under `key`.
 * Keys must be unique per image and safe as file names; item sprites use their numeric ID.
 */
export function getPixelSprite(key: string, sourceUrl: string): Promise<string | null> {
  let pending = inFlight.get(key);
  if (!pending) {
    pending = loadSprite(key, sourceUrl).finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  return pending;
}

/** Markdown image for a sprite URL, or for the same-sized placeholder when there is none (yet). */
export function spriteMarkdown(url: string | null | undefined, alt: string): string {
  const source = url ?? fileUrl(PLACEHOLDER_PATH);
  return `![${alt.replace(/[[\]]/g, "")}](${source}?raycast-width=${DISPLAY_PX}&raycast-height=${DISPLAY_PX})`;
}

async function loadSprite(key: string, sourceUrl: string): Promise<string | null> {
  const path = join(SPRITE_DIR, `${key}.png`);
  try {
    if (existsSync(path)) {
      const now = new Date();
      await utimes(path, now, now); // mark as recently used for pruning
    } else {
      const source = Buffer.from(await (await apiFetch(sourceUrl, { accept: "image/png" })).arrayBuffer());
      await mkdir(SPRITE_DIR, { recursive: true });
      // Write then rename, so a half-written file is never read.
      const tmp = `${path}.${process.pid}.tmp`;
      await writeFile(tmp, upscale(source));
      await rename(tmp, path);
      void prune();
    }
    return fileUrl(path);
  } catch (error) {
    console.warn(`Could not load sprite ${key} from ${sourceUrl}:`, error);
    return null;
  }
}

/** Nearest-neighbour upscale by the largest whole-number factor that fits, centred on the square canvas. */
function upscale(source: Buffer): Buffer {
  const src = PNG.sync.read(source); // always decoded to 8-bit RGBA, whatever the input format
  const factor = Math.max(1, Math.floor(CANVAS_PX / Math.max(src.width, src.height)));
  const out = new PNG({ width: CANVAS_PX, height: CANVAS_PX }); // starts fully transparent
  const offsetX = Math.floor((CANVAS_PX - src.width * factor) / 2);
  const offsetY = Math.floor((CANVAS_PX - src.height * factor) / 2);

  for (let y = 0; y < src.height * factor; y++) {
    const srcRow = Math.floor(y / factor) * src.width;
    const outRow = (offsetY + y) * CANVAS_PX + offsetX;
    for (let x = 0; x < src.width * factor; x++) {
      const from = (srcRow + Math.floor(x / factor)) * 4;
      src.data.copy(out.data, (outRow + x) * 4, from, from + 4);
    }
  }
  return PNG.sync.write(out);
}

/** Delete the least recently viewed sprites once there are more than MAX_FILES. */
async function prune(): Promise<void> {
  try {
    const names = (await readdir(SPRITE_DIR)).filter((n) => n.endsWith(".png"));
    if (names.length <= MAX_FILES) return;
    const files = await Promise.all(
      names.map(async (name) => ({
        path: join(SPRITE_DIR, name),
        mtime: (await stat(join(SPRITE_DIR, name))).mtimeMs,
      })),
    );
    files.sort((a, b) => a.mtime - b.mtime);
    await Promise.all(files.slice(0, files.length - MAX_FILES).map((f) => unlink(f.path)));
  } catch (error) {
    console.warn("Could not prune sprite cache:", error);
  }
}

function fileUrl(path: string): string {
  return `file://${encodeURI(path)}`;
}
