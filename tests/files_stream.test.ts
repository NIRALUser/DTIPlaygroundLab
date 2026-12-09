import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';

vi.mock('src/stores/dtiplayground', () => ({ useClientStore: () => ({ client: Promise.resolve({ serverURL: 'http://srv' }) }) }));

import { DelimitedStreamParser, readHead, readTail, streamTable, streamLines, fileSize, dropPartialLastLine } from 'src/api/files';
import { parseDelimited, parseTable } from 'src/utils/table';
import { TableSummarizer, summarizeTable } from 'src/qc/summarize';
import { profileQcByTract, countBy } from 'src/qc/parsers';

const enc = new TextEncoder();
const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./fixtures/qc/${name}`, import.meta.url)), 'utf8');

// Response whose body arrives in chunks of *size* bytes
function chunked(bytes: Uint8Array, size: number, init: ResponseInit = {}) {
  let o = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) { if (o >= bytes.length) { c.close(); return; } c.enqueue(bytes.slice(o, o + size)); o += size; },
  });
  return new Response(body, init);
}

// fetch of a fake server file honouring Range (bytes=a-b and bytes=-n) and HEAD
function serve(content: string, chunk = 7) {
  const bytes = enc.encode(content);
  const calls: { url: string; range: string | null; method: string }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const range = (init.headers as Record<string, string> | undefined)?.Range ?? null;
    const method = init.method || 'GET';
    calls.push({ url, range, method });
    if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'Content-Length': String(bytes.length) } });
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range) as RegExpExecArray;
      let a: number; let b: number;
      if (m[1] === '') { a = Math.max(0, bytes.length - Number(m[2])); b = bytes.length - 1; } else { a = Number(m[1]); b = Math.min(Number(m[2]), bytes.length - 1); }
      return chunked(bytes.slice(a, b + 1), chunk, { status: 206, headers: { 'Content-Range': `bytes ${a}-${b}/${bytes.length}` } });
    }
    return chunked(bytes, chunk, { status: 200, headers: { 'Content-Length': String(bytes.length) } });
  }));
  return calls;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('DelimitedStreamParser', () => {
  const text = 'a,b,c\r\n1,"x,""q""\ny",3\n\n"",plain"quote,\r\n4,5,6';
  it('gives the records of parseDelimited for every split of the text', () => {
    const expected = parseDelimited(text, ',');
    for (let cut = 0; cut <= text.length; cut += 1) {
      for (let cut2 = cut; cut2 <= text.length; cut2 += 3) {
        const p = new DelimitedStreamParser(',');
        const got = [...p.push(text.slice(0, cut)), ...p.push(text.slice(cut, cut2)), ...p.push(text.slice(cut2)), ...p.end()];
        expect(got).toEqual(expected);
      }
    }
  });
  it('splits one character at a time (quoted field and escaped quote across chunks)', () => {
    const p = new DelimitedStreamParser('\t');
    const t = 'h1\th2\n"a\tb""\nc"\t2\n';
    const got = [...t].flatMap((c) => p.push(c)).concat(p.end());
    expect(got).toEqual([['h1', 'h2'], ['a\tb"\nc', '2']]);
  });
});

describe('ranged reads', () => {
  const content = 'col1,col2\nr1,1\nr2,2\nr3,3\n';
  it('readHead drops the partial last line', async () => {
    const calls = serve(content);
    const h = await readHead('/d/t.csv', 18); // 'col1,col2\nr1,1\nr2,' -> cut in line r2
    expect(calls[0]).toMatchObject({ url: 'http://srv/api/v1/download?path=%2Fd%2Ft.csv', range: 'bytes=0-17' });
    expect(h).toEqual({ text: 'col1,col2\nr1,1\n', truncated: true, totalBytes: content.length });
    expect(dropPartialLastLine('abc')).toBe('');
  });
  it('readHead of a small file is the whole file', async () => {
    serve(content);
    expect(await readHead('/d/t.csv', 1000)).toEqual({ text: content, truncated: false, totalBytes: content.length });
  });
  it('readTail drops the leading partial line', async () => {
    const calls = serve(content);
    const t = await readTail('/d/t.csv', 7); // '2\nr3,3\n'
    expect(calls[0].range).toBe('bytes=-7');
    expect(t).toEqual({ text: 'r3,3\n', truncated: true, totalBytes: content.length });
  });
  it('fileSize from HEAD', async () => {
    serve(content);
    expect(await fileSize('/d/t.csv')).toBe(content.length);
  });
});

describe('streaming', () => {
  it('streamTable keeps multi-byte characters and quoted fields split by chunks', async () => {
    const text = 'name\tnote\nµm\t"a\nb"\nß\tx\n';
    serve(text, 1); // one byte per chunk: µ and ß are split
    const rows: Record<string, string>[] = [];
    const progress: number[] = [];
    const r = await streamTable('/d/t.tsv', (batch, cols) => { expect(cols).toEqual(['name', 'note']); rows.push(...batch); },
      { chunkRows: 1, onProgress: (b) => progress.push(b) });
    expect(rows).toEqual(parseTable(text, 't.tsv').rows);
    expect(r).toMatchObject({ columns: ['name', 'note'], rows: 2, bytes: enc.encode(text).length });
    expect(progress[progress.length - 1]).toBe(enc.encode(text).length);
  });
  it('streamLines delivers whole lines', async () => {
    serve('l1\r\nline 2\nl3', 3);
    const lines: string[] = [];
    await streamLines('/d/log.txt', (ls) => lines.push(...ls));
    expect(lines).toEqual(['l1', 'line 2', 'l3']);
  });
  it('stops when aborted', async () => {
    serve(fixture('profile_qc_mean.csv'), 50);
    const ac = new AbortController();
    ac.abort();
    await expect(streamTable('/d/p.csv', () => undefined, { signal: ac.signal })).rejects.toThrow();
  });
  it('streamed profile_qc summary equals the summary of the whole table', async () => {
    const text = fixture('profile_qc_mean.csv');
    serve(text, 37);
    const s = new TableSummarizer(2);
    await streamTable('/d/profile_qc_mean.csv', (rows, cols) => s.add(rows, cols), { chunkRows: 3 });
    const res = s.result();
    const table = parseTable(text, 'p.csv');
    expect(res.rows).toBe(table.rows.length);
    expect(res.tracts).toEqual(profileQcByTract(table));
    expect(res.flagColumns).toEqual(['is_value_outlier', 'is_shape_outlier', 'is_outlier']);
    expect(res.flaggedRows).toBe(3);
    expect(res.flagged.rows).toHaveLength(2); // capped
    expect(res.flaggedCapped).toBe(true);
    expect(res.reasons).toBeNull();
  });
  it('counts the excluded cases per reason', () => {
    const t = parseTable(fixture('excluded_cases.csv'), 'e.csv');
    expect(summarizeTable(t).reasons).toEqual(countBy(t, 'reason'));
    expect(summarizeTable(t).tracts).toBeNull();
  });
});
