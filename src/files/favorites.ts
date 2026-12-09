// Favorite folders and files of the file browser, kept in the browser's localStorage. Pure functions (the Pinia store
// is src/stores/favorites.ts).
//
// Storage: FAVORITES_STORAGE_KEY holds {version: 1, items: [{path, name, is_dir}]}.
// Before, the file dialog kept the entries dragged into its favorites panel under LEGACY_FAVORITES_KEY
// ('favoriteFiles') as a plain array of listing entries {path, is_dir, name, is_real} (a dragged '..' entry has the
// name '..' and the parent folder's path). parseFavorites reads both; the legacy key is read once (when the new key
// does not exist yet) and left in place, so that an older version of the app still finds its list.
import { baseName, normalizePath } from './paths';

export const FAVORITES_STORAGE_KEY = 'dtiplayground.favorites';
export const LEGACY_FAVORITES_KEY = 'favoriteFiles';
export const FAVORITES_MAX = 200;

export interface Favorite { path: string; name: string; is_dir: boolean }

// One stored entry -> a favorite (null if unusable). Strings are taken as folders.
export function toFavorite(x: unknown): Favorite | null {
  if (typeof x === 'string') {
    const p = x.trim();
    return p.startsWith('/') ? { path: normalizePath(p), name: baseName(p), is_dir: true } : null;
  }
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (typeof o.path !== 'string' || !o.path.trim().startsWith('/')) return null;
  const path = normalizePath(o.path);
  const raw = typeof o.name === 'string' ? o.name.trim() : '';
  const name = raw && raw !== '..' && raw !== '.' ? raw : baseName(path);
  // the legacy '..' entry is always a folder; a missing flag means a folder too
  return { path, name, is_dir: raw === '..' ? true : o.is_dir === undefined ? true : !!o.is_dir };
}

// A stored list (new or legacy format) -> favorites, de-duplicated by path (first kept), capped.
export function parseFavorites(text: string | null | undefined): Favorite[] {
  if (!text) return [];
  let data: unknown;
  try { data = JSON.parse(text); } catch (e) { return []; }
  const list = Array.isArray(data) ? data
    : data && typeof data === 'object' && Array.isArray((data as any).items) ? (data as any).items : [];
  const out: Favorite[] = [];
  const seen = new Set<string>();
  for (const x of list) {
    const f = toFavorite(x);
    if (!f || seen.has(f.path)) continue;
    seen.add(f.path);
    out.push(f);
    if (out.length >= FAVORITES_MAX) break;
  }
  return out;
}

export function serializeFavorites(list: Favorite[]): string {
  return JSON.stringify({ version: 1, items: list.map(({ path, name, is_dir }) => ({ path, name, is_dir })) });
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

// The favorites in *storage*: the new key, or else the legacy one (migrated: written to the new key).
export function loadFavorites(storage: StorageLike | null): Favorite[] {
  if (!storage) return [];
  try {
    const current = storage.getItem(FAVORITES_STORAGE_KEY);
    if (current !== null) return parseFavorites(current);
    const legacy = storage.getItem(LEGACY_FAVORITES_KEY);
    const list = parseFavorites(legacy);
    if (legacy !== null) storage.setItem(FAVORITES_STORAGE_KEY, serializeFavorites(list));
    return list;
  } catch (e) {
    return [];
  }
}

export function hasFavorite(list: Favorite[], path: string): boolean {
  const p = normalizePath(path);
  return list.some((f) => f.path === p);
}

export function addFavorite(list: Favorite[], fav: { path: string; name?: string; is_dir: boolean }): Favorite[] {
  const f = toFavorite(fav);
  if (!f || hasFavorite(list, f.path)) return [...list];
  return [...list, f].slice(0, FAVORITES_MAX);
}

export function removeFavorite(list: Favorite[], path: string): Favorite[] {
  const p = normalizePath(path);
  return list.filter((f) => f.path !== p);
}
