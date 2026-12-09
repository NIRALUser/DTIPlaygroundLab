// Read-only access to files on the DTIPlayground server through the existing API
// (/api/v1/files, /api/v1/files/get-text-whole, /api/v1/files/get-text, /api/v1/download).
// Every helper takes absolute server paths.
import yaml from 'js-yaml';
import { useClientStore } from 'src/stores/dtiplayground';
import { parseTable, guessDelimiter, Table } from 'src/utils/table';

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

// ---------------------------------------------------------------- large files
// Large files are never read whole: /api/v1/download serves byte ranges (HTTP Range, werkzeug send_file), so the
// beginning or the end of a file can be read, or the file streamed and processed piece by piece.

export interface TextPart {
  text: string;
  truncated: boolean; // the file has more than the text
  totalBytes: number | null;
}

function totalFromContentRange(value: string | null): number | null {
  const m = /\/(\d+)\s*$/.exec(value || '');
  return m ? Number(m[1]) : null;
}

// Size of a file in bytes (HEAD request, or a one-byte range), null if it can't be found.
export async function fileSize(path: string): Promise<number | null> {
  const url = await fileUrl(path);
  try {
    const res = await fetch(url, { method: 'HEAD' });
    const n = res.ok ? Number(res.headers.get('content-length')) : NaN;
    if (res.ok && Number.isFinite(n) && res.headers.get('content-length') !== null) return n;
  } catch (e) { /* fall back to a range request */ }
  try {
    const res = await fetch(url, { headers: { Range: 'bytes=0-0' } });
    const total = res.status === 206 ? totalFromContentRange(res.headers.get('content-range')) : null;
    if (res.body) await res.body.cancel().catch(() => undefined);
    return total;
  } catch (e) {
    return null;
  }
}

// At most maxBytes bytes of the response body (stops reading there even if the server ignored the range).
async function readBytes(res: Response, maxBytes: number): Promise<{ bytes: Uint8Array; more: boolean }> {
  if (!res.body) {
    const all = new Uint8Array(await res.arrayBuffer());
    return { bytes: all.subarray(0, maxBytes), more: all.length > maxBytes };
  }
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  let more = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (n + value.length > maxBytes) { parts.push(value.subarray(0, maxBytes - n)); n = maxBytes; more = true; break; }
    parts.push(value);
    n += value.length;
  }
  if (more) await reader.cancel().catch(() => undefined);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return { bytes: out, more };
}

// The text of a ranged response: content total, and whether the range is the whole file.
async function rangedText(path: string, range: string, maxBytes: number) {
  const res = await fetch(await fileUrl(path), { headers: { Range: range } });
  if (res.status === 416) { // range not satisfiable: an empty file
    if (res.body) await res.body.cancel().catch(() => undefined);
    return { text: '', received: 0, total: totalFromContentRange(res.headers.get('content-range')) ?? 0, ranged: true, more: false };
  }
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  const total = res.status === 206 ? totalFromContentRange(res.headers.get('content-range'))
    : (res.headers.get('content-length') !== null ? Number(res.headers.get('content-length')) : null);
  const { bytes, more } = await readBytes(res, maxBytes);
  return { text: new TextDecoder('utf-8').decode(bytes), received: bytes.length, total, ranged: res.status === 206, more };
}

// Drop the last line if it is incomplete (cut by the byte range).
export function dropPartialLastLine(text: string): string {
  const i = text.lastIndexOf('\n');
  return i < 0 ? '' : text.slice(0, i + 1);
}

// Beginning of a file, at most maxBytes, ending with a complete line when the file is longer.
export async function readHead(path: string, maxBytes = 2 * 1024 * 1024): Promise<TextPart> {
  const r = await rangedText(path, `bytes=0-${maxBytes - 1}`, maxBytes);
  const truncated = r.more || (r.total !== null && r.received < r.total);
  return { text: truncated ? dropPartialLastLine(r.text) : r.text, truncated, totalBytes: r.total };
}

// End of a file, at most maxBytes, starting with a complete line when the file is longer.
export async function readTail(path: string, maxBytes = 512 * 1024): Promise<TextPart> {
  const r = await rangedText(path, `bytes=-${maxBytes}`, maxBytes);
  if (!r.ranged && r.more) throw new Error(`${path}: the server sent the file from the beginning (no byte ranges)`);
  const truncated = r.total !== null && r.received < r.total;
  return { text: truncated ? r.text.slice(r.text.indexOf('\n') + 1) : r.text, truncated, totalBytes: r.total };
}

// Incremental parser of delimited text (same rules as parseDelimited: double-quoted fields with "" escapes and
// embedded delimiters/newlines, CRLF, blank lines dropped) fed with chunks that may split lines, fields or quotes.
export class DelimitedStreamParser {
  private field = '';
  private record: string[] = [];
  private inQuotes = false;
  private afterQuote = false; // a quote inside a quoted field: escape ("") or end of the field, decided by the next char
  private skipLF = false; // a CR was the end of the record: skip the LF that follows
  private special: RegExp;

  constructor(private delimiter: string) {
    const d = delimiter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    this.special = new RegExp(`[${d}\n\r"]`, 'g');
  }

  push(text: string): string[][] {
    const out: string[][] = [];
    let i = 0;
    const n = text.length;
    while (i < n) {
      if (this.skipLF) { this.skipLF = false; if (text[i] === '\n') { i += 1; continue; } }
      if (this.afterQuote) {
        this.afterQuote = false;
        if (text[i] === '"') { this.field += '"'; i += 1; continue; }
        this.inQuotes = false;
      }
      if (this.inQuotes) {
        const q = text.indexOf('"', i);
        if (q < 0) { this.field += text.slice(i); break; }
        this.field += text.slice(i, q);
        this.afterQuote = true;
        i = q + 1;
        continue;
      }
      this.special.lastIndex = i;
      const m = this.special.exec(text);
      if (!m) { this.field += text.slice(i); break; }
      const j = m.index;
      const c = text[j];
      if (c === '"') {
        if (this.field === '' && j === i) { this.inQuotes = true; i = j + 1; continue; }
        this.field += text.slice(i, j + 1); // a quote inside an unquoted field is kept
        i = j + 1;
        continue;
      }
      this.field += text.slice(i, j);
      i = j + 1;
      if (c === this.delimiter) {
        this.record.push(this.field); this.field = '';
      } else {
        if (c === '\r') this.skipLF = true;
        this.record.push(this.field); this.field = '';
        if (!(this.record.length === 1 && this.record[0].trim() === '')) out.push(this.record);
        this.record = [];
      }
    }
    return out;
  }

  end(): string[][] {
    if (this.afterQuote) { this.afterQuote = false; this.inQuotes = false; }
    if (this.field !== '' || this.record.length > 0) {
      this.record.push(this.field);
      const r = this.record;
      this.field = ''; this.record = [];
      if (!(r.length === 1 && r[0].trim() === '')) return [r];
    }
    return [];
  }
}

// Column names of a header record (as parseTable: blanks named column_<i>, duplicates suffixed).
export function headerColumns(record: string[]): string[] {
  const seen: Record<string, number> = {};
  return record.map((name, i) => {
    let c = name.trim() || `column_${i + 1}`;
    if (seen[c] !== undefined) { seen[c] += 1; c = `${c}_${seen[c]}`; } else { seen[c] = 0; }
    return c;
  });
}

export interface StreamOptions {
  signal?: AbortSignal;
  onProgress?: (bytes: number, totalBytes: number | null) => void;
  chunkRows?: number; // rows per onRows call
}

// Bytes of a file, chunk by chunk, decoded as UTF-8 text (multi-byte characters split by chunks are kept whole).
async function streamText(path: string, onText: (text: string) => void, options: StreamOptions = {}): Promise<{ bytes: number; totalBytes: number | null }> {
  const res = await fetch(await fileUrl(path), { signal: options.signal });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  const total = res.headers.get('content-length') !== null ? Number(res.headers.get('content-length')) : null;
  const decoder = new TextDecoder('utf-8');
  let bytes = 0;
  if (!res.body) {
    const t = await res.text();
    onText(t);
    options.onProgress?.(t.length, total);
    return { bytes: t.length, totalBytes: total };
  }
  const reader = res.body.getReader();
  for (;;) {
    if (options.signal?.aborted) { await reader.cancel().catch(() => undefined); throw new Error('aborted'); }
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    onText(decoder.decode(value, { stream: true }));
    options.onProgress?.(bytes, total);
  }
  onText(decoder.decode());
  return { bytes, totalBytes: total };
}

// Lines of a text file in batches (line ends removed; a line split by chunks is delivered whole).
export async function streamLines(path: string, onLines: (lines: string[]) => void, options: StreamOptions = {}) {
  let rest = '';
  const r = await streamText(path, (text) => {
    const parts = (rest + text).split(/\r?\n/);
    rest = parts.pop() as string;
    if (parts.length) onLines(parts);
  }, options);
  if (rest) onLines([rest]);
  return r;
}

// Rows of a CSV/TSV file in batches of about chunkRows rows, the header (first record) giving the column names.
// Only the batch being delivered is kept in memory.
export async function streamTable(path: string, onRows: (rows: Record<string, string>[], columns: string[]) => void,
  options: StreamOptions = {}): Promise<{ columns: string[]; rows: number; bytes: number; totalBytes: number | null }> {
  const chunkRows = options.chunkRows ?? 5000;
  let parser: DelimitedStreamParser | null = null;
  let columns: string[] | null = null;
  let batch: Record<string, string>[] = [];
  let count = 0;
  const take = (records: string[][]) => {
    for (const rec of records) {
      if (!columns) { columns = headerColumns(rec); continue; }
      const row: Record<string, string> = {};
      columns.forEach((c, i) => { row[c] = rec[i] ?? ''; });
      batch.push(row);
      count += 1;
      if (batch.length >= chunkRows) { onRows(batch, columns); batch = []; }
    }
  };
  const r = await streamText(path, (text) => {
    if (!parser) {
      if (!text) return;
      parser = new DelimitedStreamParser(guessDelimiter(text, path));
    }
    take(parser.push(text));
  }, options);
  if (parser) take((parser as DelimitedStreamParser).end());
  if (batch.length && columns) onRows(batch, columns);
  return { columns: columns || [], rows: count, bytes: r.bytes, totalBytes: r.totalBytes };
}
