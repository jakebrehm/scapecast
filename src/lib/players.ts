import { LocalStorage } from "@raycast/api";
import { useEffect, useState } from "react";

/**
 * Saved and recently viewed players, in Raycast's LocalStorage. Kept in one module-level store so every open view
 * (the picker and any player grids pushed on top of it) sees changes straight away.
 */

export type RecentPlayer = { name: string; viewedAt: number };
export type PlayerLists = { saved: string[]; recent: RecentPlayer[] };

const STORAGE_KEY = "player-lists";
const MAX_RECENT = 15;

let current: PlayerLists | undefined;
const listeners = new Set<(lists: PlayerLists) => void>();

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function load(): Promise<PlayerLists> {
  if (!current) {
    const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
    try {
      current = raw ? (JSON.parse(raw) as PlayerLists) : { saved: [], recent: [] };
    } catch {
      current = { saved: [], recent: [] };
    }
  }
  return current;
}

async function change(update: (lists: PlayerLists) => PlayerLists): Promise<void> {
  const next = update(await load());
  current = next;
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  listeners.forEach((listener) => listener(next));
}

/** Move a player to the top of the recent list (by display name, so it keeps the player's own capitalization). */
export function recordRecent(name: string): Promise<void> {
  return change((lists) => ({
    ...lists,
    recent: [{ name, viewedAt: Date.now() }, ...lists.recent.filter((p) => !same(p.name, name))].slice(0, MAX_RECENT),
  }));
}

export function removeRecent(name: string): Promise<void> {
  return change((lists) => ({ ...lists, recent: lists.recent.filter((p) => !same(p.name, name)) }));
}

/** Save a player, or unsave them if they're already saved. Returns whether they're saved now. */
export async function toggleSaved(name: string): Promise<boolean> {
  const isSaved = (await load()).saved.some((n) => same(n, name));
  await change((lists) => ({
    ...lists,
    saved: isSaved ? lists.saved.filter((n) => !same(n, name)) : [...lists.saved, name],
  }));
  return !isSaved;
}

export function isSaved(lists: PlayerLists | undefined, name: string): boolean {
  return lists?.saved.some((n) => same(n, name)) ?? false;
}

export function usePlayerLists(): { lists: PlayerLists | undefined; isLoading: boolean } {
  const [lists, setLists] = useState<PlayerLists | undefined>(current);
  useEffect(() => {
    void load().then(setLists);
    listeners.add(setLists);
    return () => {
      listeners.delete(setLists);
    };
  }, []);
  return { lists, isLoading: lists == null };
}
