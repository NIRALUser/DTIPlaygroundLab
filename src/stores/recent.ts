// Recently opened folders (and files), per kind ('qc', 'batch', ...), kept in the browser's localStorage.
//
//   const recent = useRecentStore();
//   recent.add('qc', '/data/out');        // most recent first, de-duplicated, at most RECENT_MAX per kind
//   recent.get('qc')                       // -> ['/data/out', ...]
//   recent.remove('qc', '/data/out'); recent.clear('qc');
//
// The list operations are pure functions (pushRecent, removeRecent, parseRecent) so that they can be tested.
import { defineStore } from 'pinia';

export const RECENT_MAX = 10;
export const RECENT_STORAGE_KEY = 'dtiplayground.recent';
// folders where a selection was made in the server file browser
export const RECENT_FILES_KIND = 'files';

export type RecentLists = Record<string, string[]>;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

// '/a/b/' -> '/a/b' (the root stays '/'), surrounding blanks removed
export function normalizeRecentPath(path: string): string {
  const p = String(path ?? '').trim();
  if (!p) return '';
  const stripped = p.replace(/\/+$/, '');
  return stripped || '/';
}

// *list* with *path* first: a copy, without the other occurrences of the path, at most *max* entries.
export function pushRecent(list: string[], path: string, max = RECENT_MAX): string[] {
  const p = normalizeRecentPath(path);
  if (!p) return [...list];
  return [p, ...list.filter((x) => normalizeRecentPath(x) !== p)].slice(0, Math.max(0, max));
}

export function removeRecent(list: string[], path: string): string[] {
  const p = normalizeRecentPath(path);
  return list.filter((x) => normalizeRecentPath(x) !== p);
}

// The stored lists; anything malformed is dropped (non-string entries, duplicates, lists beyond *max*).
export function parseRecent(text: string | null, max = RECENT_MAX): RecentLists {
  if (!text) return {};
  let data: unknown;
  try { data = JSON.parse(text); } catch (e) { return {}; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const out: RecentLists = {};
  for (const [kind, list] of Object.entries(data as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    let clean: string[] = [];
    for (const item of [...list].reverse()) if (typeof item === 'string') clean = pushRecent(clean, item, max);
    if (clean.length) out[kind] = clean;
  }
  return out;
}

function browserStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch (e) {
    return null; // storage disabled
  }
}

let storageOverride: StorageLike | null | undefined;
// Tests: use this storage instead of localStorage (undefined: back to localStorage).
export function setRecentStorage(storage: StorageLike | null | undefined) {
  storageOverride = storage;
}
const storage = () => (storageOverride !== undefined ? storageOverride : browserStorage());

function load(): RecentLists {
  try { return parseRecent(storage()?.getItem(RECENT_STORAGE_KEY) ?? null); } catch (e) { return {}; }
}

export const useRecentStore = defineStore('recentFolders', {
  state: () => ({ lists: load() as RecentLists }),
  getters: {
    get: (state) => (kind: string): string[] => state.lists[kind] ?? [],
  },
  actions: {
    add(kind: string, path: string) {
      if (!normalizeRecentPath(path)) return;
      this.lists = { ...this.lists, [kind]: pushRecent(this.lists[kind] ?? [], path) };
      this.save();
    },
    remove(kind: string, path: string) {
      this.lists = { ...this.lists, [kind]: removeRecent(this.lists[kind] ?? [], path) };
      this.save();
    },
    clear(kind: string) {
      const next = { ...this.lists };
      delete next[kind];
      this.lists = next;
      this.save();
    },
    // re-read the storage (another browser tab may have changed it)
    reload() {
      this.lists = load();
    },
    save() {
      try { storage()?.setItem(RECENT_STORAGE_KEY, JSON.stringify(this.lists)); } catch (e) { /* full or disabled */ }
    },
  },
});
