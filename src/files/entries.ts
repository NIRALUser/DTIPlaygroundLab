// File list logic of the file browser: type classification (icon), extension matching, filtering, sorting and
// type-ahead. Pure functions.
import { compareNames } from './paths';

export interface FileEntry { name: string; path: string; is_dir: boolean }

export type FileKind = 'folder' | 'image' | 'fibers' | 'yaml' | 'table' | 'json' | 'text' | 'python' | 'markdown'
  | 'archive' | 'picture' | 'pdf' | 'file';

export interface KindInfo { icon: string; color: string; label: string }

export const KIND_INFO: Record<FileKind, KindInfo> = {
  folder: { icon: 'folder', color: 'amber-8', label: 'Folder' },
  image: { icon: 'view_in_ar', color: 'deep-purple-5', label: 'Image volume' },
  fibers: { icon: 'gesture', color: 'teal-6', label: 'Fibers / polydata' },
  yaml: { icon: 'tune', color: 'indigo-5', label: 'YAML' },
  table: { icon: 'table_chart', color: 'green-7', label: 'Table' },
  json: { icon: 'data_object', color: 'orange-8', label: 'JSON' },
  text: { icon: 'article', color: 'blue-grey-6', label: 'Text / log' },
  python: { icon: 'code', color: 'blue-7', label: 'Python' },
  markdown: { icon: 'notes', color: 'brown-5', label: 'Markdown' },
  archive: { icon: 'inventory_2', color: 'brown-6', label: 'Archive' },
  picture: { icon: 'image', color: 'pink-5', label: 'Picture' },
  pdf: { icon: 'picture_as_pdf', color: 'red-6', label: 'PDF' },
  file: { icon: 'description', color: 'grey-6', label: 'File' },
};

// longest suffixes first: '.nii.gz' before '.gz'
const SUFFIX_KINDS: [string, FileKind][] = [
  ['.nii.gz', 'image'], ['.nii', 'image'], ['.nrrd', 'image'], ['.nhdr', 'image'], ['.mha', 'image'], ['.mhd', 'image'],
  ['.vtk', 'fibers'], ['.vtp', 'fibers'],
  ['.yml', 'yaml'], ['.yaml', 'yaml'],
  ['.csv', 'table'], ['.tsv', 'table'],
  ['.json', 'json'],
  ['.log', 'text'], ['.txt', 'text'], ['.out', 'text'], ['.err', 'text'],
  ['.py', 'python'],
  ['.md', 'markdown'],
  ['.tar.gz', 'archive'], ['.tgz', 'archive'], ['.zip', 'archive'], ['.gz', 'archive'],
  ['.png', 'picture'], ['.jpg', 'picture'], ['.jpeg', 'picture'], ['.gif', 'picture'], ['.svg', 'picture'],
  ['.pdf', 'pdf'],
];

export function classify(entry: { name: string; is_dir: boolean }): FileKind {
  if (entry.is_dir) return 'folder';
  const n = entry.name.toLowerCase();
  for (const [suffix, kind] of SUFFIX_KINDS) if (n.endsWith(suffix)) return kind;
  return 'file';
}

// ['nrrd', '.NII.GZ'] -> ['.nrrd', '.nii.gz']; null for none (everything matches)
export function normalizeExtensions(exts: unknown[] | null | undefined): string[] | null {
  if (!exts || !exts.length) return null;
  return exts.map((e) => {
    const x = String(e).trim().toLowerCase();
    return x.startsWith('.') ? x : `.${x}`;
  });
}

// Folders always match; files match when they end with one of the extensions (or there are none).
export function matchesExtensions(entry: { name: string; is_dir: boolean }, exts: string[] | null): boolean {
  if (entry.is_dir || !exts) return true;
  const n = entry.name.toLowerCase();
  return exts.some((x) => n.endsWith(x));
}

export const isHidden = (name: string) => name.startsWith('.') && name !== '..';

export interface ViewOptions {
  filter?: string; // substring, case-insensitive
  showHidden?: boolean;
  extensions?: string[] | null; // normalized
  onlyMatching?: boolean; // drop files that do not match the extensions
  descending?: boolean;
}

export interface ViewEntry<T extends FileEntry = FileEntry> { entry: T; kind: FileKind; matches: boolean }

// The entries shown: filtered and sorted (folders first, then by name; descending reverses both groups' name order).
export function viewEntries<T extends FileEntry>(entries: T[], opts: ViewOptions = {}): ViewEntry<T>[] {
  const f = (opts.filter ?? '').trim().toLowerCase();
  const exts = opts.extensions ?? null;
  const out: ViewEntry<T>[] = [];
  for (const e of entries) {
    if (e.name === '..') continue;
    if (!opts.showHidden && isHidden(e.name)) continue;
    if (f && !e.name.toLowerCase().includes(f)) continue;
    const matches = matchesExtensions(e, exts);
    if (!matches && opts.onlyMatching) continue;
    out.push({ entry: e, kind: classify(e), matches });
  }
  const dir = opts.descending ? -1 : 1;
  out.sort((a, b) => (Number(b.entry.is_dir) - Number(a.entry.is_dir)) || dir * compareNames(a.entry.name, b.entry.name));
  return out;
}

// Index of the entry type-ahead jumps to for the typed text: the first name starting with it (case-insensitive),
// searched from *from* (wrapping around); -1 if none. Typing the same letter again moves to the next match.
export function typeAheadIndex(names: string[], typed: string, from = 0): number {
  const t = typed.toLowerCase();
  if (!t || !names.length) return -1;
  const repeat = t.length > 1 && [...t].every((c) => c === t[0]);
  const needle = repeat ? t[0] : t;
  const start = repeat || t.length === 1 ? from + 1 : from;
  for (let k = 0; k < names.length; k += 1) {
    const i = (((start + k) % names.length) + names.length) % names.length;
    if (names[i].toLowerCase().startsWith(needle)) return i;
  }
  return -1;
}
