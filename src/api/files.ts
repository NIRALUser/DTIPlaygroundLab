// Read-only access to files on the DTIPlayground server through the existing API
// (/api/v1/files, /api/v1/files/get-text-whole, /api/v1/files/get-text, /api/v1/download).
// Every helper takes absolute server paths.
import yaml from 'js-yaml';
import { useClientStore } from 'src/stores/dtiplayground';
import { parseTable, Table } from 'src/utils/table';

export interface DirEntry {
  name: string;
  path: string;
  is_dir: boolean;
}

async function client() {
  return useClientStore().client;
}

// Join path segments with single slashes ("/a/", "b" -> "/a/b").
export function joinPath(...parts: string[]): string {
  const joined = parts.filter((p) => p !== undefined && p !== null && p !== '').join('/');
  return joined.replace(/\/{2,}/g, '/');
}

// Entries of a folder (the '..' entry the API adds is removed). Throws if the folder can't be listed.
export async function listDir(path: string): Promise<DirEntry[]> {
  const c = await client();
  const res: any = await c.listFiles(path);
  const entries: any[] = Array.isArray(res?.data) ? res.data : [];
  return entries
    .filter((e) => e && e.name !== '..')
    .map((e) => ({ name: e.name, path: e.path, is_dir: !!e.is_dir }));
}

// listDir that returns [] instead of throwing (missing folder, no permission).
export async function listDirOrEmpty(path: string): Promise<DirEntry[]> {
  try { return await listDir(path); } catch (e) { return []; }
}

export async function readText(path: string): Promise<string> {
  const c = await client();
  const res: any = await c.getTextWholeFile(path);
  return typeof res?.data === 'string' ? res.data : '';
}

// Text, or null if the file can't be read (missing, not text).
export async function readTextOrNull(path: string): Promise<string | null> {
  try { return await readText(path); } catch (e) { return null; }
}

export async function readTable(path: string): Promise<Table> {
  return parseTable(await readText(path), path);
}

export async function readYaml<T = any>(path: string): Promise<T> {
  return yaml.safeLoad(await readText(path)) as T;
}

export async function readJson<T = any>(path: string): Promise<T> {
  return JSON.parse(await readText(path)) as T;
}

// URL that serves the raw file (images, VTK, ...). Usable as <img src> or with fetch().
// The server sends it as an attachment, which <img> and fetch() ignore.
export async function fileUrl(path: string): Promise<string> {
  const c = await client();
  const base = (c.serverURL || '/').replace(/\/+$/, '');
  return `${base}/api/v1/download?path=${encodeURIComponent(path)}`;
}

// Recursively find files under root whose name matches pattern, up to maxDepth folder levels.
// Folders whose name matches skip are not entered.
export async function findFiles(root: string, pattern: RegExp, maxDepth = 3, skip: RegExp = /^\./): Promise<DirEntry[]> {
  const found: DirEntry[] = [];
  async function walk(dir: string, depth: number) {
    const entries = await listDirOrEmpty(dir);
    for (const e of entries) {
      if (e.is_dir) {
        if (depth < maxDepth && !skip.test(e.name)) await walk(e.path, depth + 1);
      } else if (pattern.test(e.name)) {
        found.push(e);
      }
    }
  }
  await walk(root, 0);
  return found;
}
