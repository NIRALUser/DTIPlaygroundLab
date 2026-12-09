// Cached folder listings of the file browser, and what a path is (folder, file, missing).
//
// The backend (GET /api/v1/files) lists a folder as '..' plus its entries; a missing folder, a file, an unreadable
// folder and an empty folder all list as '..' alone. So an empty listing is told apart by looking the name up in
// the parent's listing (probe).
import { normalizePath, parentOf, baseName } from './paths';
import type { FileEntry } from './entries';

export type Lister = (path: string) => Promise<FileEntry[]>; // throws when the server answers with an error

export type Probe =
  | { kind: 'dir'; path: string; entries: FileEntry[] }
  | { kind: 'file'; path: string; parent: string; name: string; entries: FileEntry[] } // entries: the parent's
  | { kind: 'missing'; path: string };

export class DirCache {
  private cache = new Map<string, { at: number; entries: FileEntry[] }>();
  private pending = new Map<string, Promise<FileEntry[]>>();

  constructor(private lister: Lister, private ttlMs = 30_000, private now: () => number = () => Date.now(),
    private maxEntries = 300) {}

  // Entries of a folder ('..' removed). fresh: ask the server even if cached.
  async list(path: string, fresh = false): Promise<FileEntry[]> {
    const p = normalizePath(path);
    const hit = this.cache.get(p);
    if (!fresh && hit && this.now() - hit.at < this.ttlMs) return hit.entries;
    const running = this.pending.get(p);
    if (running && !fresh) return running;
    const req = this.lister(p).then((entries) => {
      const clean = entries.filter((e) => e && e.name !== '..');
      this.cache.delete(p);
      this.cache.set(p, { at: this.now(), entries: clean });
      if (this.cache.size > this.maxEntries) this.cache.delete(this.cache.keys().next().value as string);
      return clean;
    }).finally(() => {
      if (this.pending.get(p) === req) this.pending.delete(p);
    });
    this.pending.set(p, req);
    return req;
  }

  // Cached entries, without asking the server (undefined if not cached or expired).
  peek(path: string): FileEntry[] | undefined {
    const hit = this.cache.get(normalizePath(path));
    return hit && this.now() - hit.at < this.ttlMs ? hit.entries : undefined;
  }

  invalidate(path?: string) {
    if (path === undefined) this.cache.clear(); else this.cache.delete(normalizePath(path));
  }

  // What *path* is. fresh: list the path itself afresh (the parent may come from the cache).
  async probe(path: string, fresh = false): Promise<Probe> {
    const p = normalizePath(path);
    const entries = await this.list(p, fresh);
    if (entries.length > 0 || p === '/') return { kind: 'dir', path: p, entries };
    const parent = parentOf(p);
    const name = baseName(p);
    let siblings: FileEntry[];
    try { siblings = await this.list(parent); } catch (e) { return { kind: 'missing', path: p }; }
    const hit = siblings.find((e) => e.name === name);
    if (!hit) return { kind: 'missing', path: p };
    return hit.is_dir ? { kind: 'dir', path: p, entries } : { kind: 'file', path: p, parent, name, entries: siblings };
  }

  // True if the folder exists (listable or empty).
  async isFolder(path: string): Promise<boolean> {
    try { return (await this.probe(path)).kind === 'dir'; } catch (e) { return false; }
  }
}

// Message of a failed listing request (the backend's {msg} envelope, or the error).
export function errorText(e: any): string {
  return e?.response?.data?.msg || e?.response?.data?.detail || e?.message || String(e);
}
