import { showToast, Toast } from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";
import { Item } from "./prices";

/** Favorite item IDs, in the order they were added. Kept in Raycast's LocalStorage, so they persist between launches. */
export function useFavorites() {
  const { value, setValue, isLoading } = useLocalStorage<number[]>("favorite-items", []);
  const ids = value ?? [];

  async function toggle(item: Item) {
    const isFavorite = ids.includes(item.id);
    await setValue(isFavorite ? ids.filter((id) => id !== item.id) : [...ids, item.id]);
    await showToast({
      style: Toast.Style.Success,
      title: isFavorite ? "Removed from favorites" : "Added to favorites",
      message: item.name,
    });
  }

  return { ids, isLoading, isFavorite: (item: Item) => ids.includes(item.id), toggle };
}
