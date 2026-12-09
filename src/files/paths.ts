// Server path helpers of the file browser (POSIX paths of the DTIPlayground server). Pure functions.

// '/a//b/' -> '/a/b'; '' -> '/'; relative paths are made absolute ('a' -> '/a'); '.' and '..' segments resolved.
export function normalizePath(path: string | null | undefined): string {
  const p = String(path ?? '').trim();
  const out: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') { out.pop(); continue; }
    out.push(seg);
  }
  return '/' + out.join('/');
}

// Parent folder ('/a/b' -> '/a', '/a' -> '/', '/' -> '/').
export function parentOf(path: string): string {
  const p = normalizePath(path);
  const i = p.lastIndexOf('/');
  return i <= 0 ? '/' : p.slice(0, i);
}

// Last segment ('/a/b' -> 'b', '/' -> '/').
export function baseName(path: string): string {
  const p = normalizePath(path);
  return p === '/' ? '/' : p.slice(p.lastIndexOf('/') + 1);
}

export function joinPath(dir: string, name: string): string {
  return normalizePath(`${dir}/${name}`);
}

// True if *path* is *dir* or inside it.
export function isWithin(path: string, dir: string): boolean {
  const p = normalizePath(path);
  const d = normalizePath(dir);
  return d === '/' || p === d || p.startsWith(`${d}/`);
}

export interface Crumb { label: string; path: string }

// '/a/b' -> [{'/', '/'}, {'a', '/a'}, {'b', '/a/b'}]
export function breadcrumbs(path: string): Crumb[] {
  const p = normalizePath(path);
  const crumbs: Crumb[] = [{ label: '/', path: '/' }];
  let cur = '';
  for (const seg of p.split('/').filter(Boolean)) {
    cur += `/${seg}`;
    crumbs.push({ label: seg, path: cur });
  }
  return crumbs;
}

// Folders from *from* down to *to* (both included), or null if *to* is not within *from*. At most maxDepth entries
// (deeper paths are cut: the last ones are dropped).
export function pathChain(from: string, to: string, maxDepth = 40): string[] | null {
  const f = normalizePath(from);
  const t = normalizePath(to);
  if (!isWithin(t, f)) return null;
  const chain = [f];
  const rest = (f === '/' ? t.slice(1) : t.slice(f.length + 1)).split('/').filter(Boolean);
  let cur = f;
  for (const seg of rest) {
    if (chain.length >= maxDepth) break;
    cur = joinPath(cur, seg);
    chain.push(cur);
  }
  return chain;
}

// What a typed path completes: the folder to list and the prefix of the name being typed.
// '/a/b/fo' -> {dir: '/a/b', prefix: 'fo'}; '/a/b/' -> {dir: '/a/b', prefix: ''}
export function splitForCompletion(typed: string): { dir: string; prefix: string } {
  const t = String(typed ?? '').trim();
  const i = t.lastIndexOf('/');
  if (i < 0) return { dir: '/', prefix: t };
  return { dir: normalizePath(t.slice(0, i) || '/'), prefix: t.slice(i + 1) };
}

export interface NamedEntry { name: string; is_dir: boolean }

// Entries whose name starts with prefix: case-sensitive matches if any, otherwise case-insensitive ones; sorted
// (folders first, then by name). Hidden names only when the prefix starts with '.'.
export function completionCandidates<T extends NamedEntry>(entries: T[], prefix: string, dirsOnly = false): T[] {
  const pool = entries.filter((e) => e.name !== '..' && (!dirsOnly || e.is_dir)
    && (prefix.startsWith('.') || !e.name.startsWith('.')));
  let hits = pool.filter((e) => e.name.startsWith(prefix));
  if (!hits.length) {
    const lp = prefix.toLowerCase();
    hits = pool.filter((e) => e.name.toLowerCase().startsWith(lp));
  }
  return hits.sort((a, b) => (Number(b.is_dir) - Number(a.is_dir)) || compareNames(a.name, b.name));
}

// Longest common prefix of the names.
export function commonPrefix(names: string[]): string {
  if (!names.length) return '';
  let p = names[0];
  for (const n of names.slice(1)) {
    let i = 0;
    while (i < p.length && i < n.length && p[i] === n[i]) i += 1;
    p = p.slice(0, i);
    if (!p) break;
  }
  return p;
}

// Tab completion of a typed path: the completed text (a single folder hit gets a trailing '/'), and the candidates.
export function completePath<T extends NamedEntry>(typed: string, entries: T[], dirsOnly = false): { text: string; candidates: T[] } {
  const { dir, prefix } = splitForCompletion(typed);
  const candidates = completionCandidates(entries, prefix, dirsOnly);
  const base = dir === '/' ? '/' : `${dir}/`;
  if (candidates.length === 1) {
    const c = candidates[0];
    return { text: base + c.name + (c.is_dir ? '/' : ''), candidates };
  }
  if (candidates.length > 1) {
    const common = commonPrefix(candidates.map((c) => c.name));
    // case-insensitive hits may share no case-sensitive prefix longer than the typed one
    return { text: base + (common.length >= prefix.length ? common : prefix), candidates };
  }
  return { text: typed, candidates };
}

// Natural, case-insensitive name order ('file2' before 'file10').
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export function compareNames(a: string, b: string): number {
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}
