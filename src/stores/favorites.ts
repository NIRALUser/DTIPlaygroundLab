// Favorite folders and files of the server file browser (see src/files/favorites.ts for the storage format and the
// migration of the old 'favoriteFiles' list).
import { defineStore } from 'pinia';
import {
  addFavorite, Favorite, FAVORITES_STORAGE_KEY, hasFavorite, loadFavorites, removeFavorite, serializeFavorites, StorageLike,
} from 'src/files/favorites';

function browserStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch (e) {
    return null;
  }
}

let storageOverride: StorageLike | null | undefined;
// Tests: use this storage instead of localStorage (undefined: back to localStorage).
export function setFavoritesStorage(storage: StorageLike | null | undefined) {
  storageOverride = storage;
}
const storage = () => (storageOverride !== undefined ? storageOverride : browserStorage());

export const useFavoritesStore = defineStore('fileFavorites', {
  state: () => ({ items: loadFavorites(storage()) as Favorite[] }),
  getters: {
    has: (state) => (path: string): boolean => hasFavorite(state.items, path),
  },
  actions: {
    add(fav: { path: string; name?: string; is_dir: boolean }) {
      this.items = addFavorite(this.items, fav);
      this.save();
    },
    remove(path: string) {
      this.items = removeFavorite(this.items, path);
      this.save();
    },
    toggle(fav: { path: string; name?: string; is_dir: boolean }) {
      if (this.has(fav.path)) this.remove(fav.path); else this.add(fav);
    },
    // re-read the storage (another tab may have changed it)
    reload() {
      this.items = loadFavorites(storage());
    },
    save() {
      try { storage()?.setItem(FAVORITES_STORAGE_KEY, serializeFavorites(this.items)); } catch (e) { /* full or disabled */ }
    },
  },
});
