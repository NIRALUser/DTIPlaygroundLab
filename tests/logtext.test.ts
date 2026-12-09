import { describe, it, expect } from 'vitest';
import { countProblems, filterLogLines, highlightParts, isAtBottom, lineLevel, splitLogLines } from 'src/pipeline/logLines';

const LOG = 'start\nWARNING: low b0\nmodule A done\nERROR in module B\nTraceback (most recent call last)\nend\n';

describe('log lines', () => {
  it('splits, without a trailing empty line or ANSI codes', () => {
    expect(splitLogLines('')).toEqual([]);
    expect(splitLogLines('a\r\nb\n')).toEqual(['a', 'b']);
    expect(splitLogLines('\x1b[32mok\x1b[0m')).toEqual(['ok']);
  });
  it('classifies problem lines', () => {
    expect(lineLevel('ERROR x')).toBe('error');
    expect(lineLevel('Task failed')).toBe('error');
    expect(lineLevel('Warning: y')).toBe('warning');
    expect(lineLevel('fine')).toBe('');
    expect(countProblems(LOG)).toEqual({ errors: 2, warnings: 1 });
  });
  it('filters by text and problems, keeping line numbers', () => {
    const all = filterLogLines(LOG);
    expect(all).toMatchObject({ total: 6, matched: 6, truncated: false });
    const s = filterLogLines(LOG, { search: 'MODULE' });
    expect(s.lines.map((l) => l.n)).toEqual([3, 4]);
    expect(s.lines[1].level).toBe('error');
    const p = filterLogLines(LOG, { problemsOnly: true });
    expect(p.lines.map((l) => l.n)).toEqual([2, 4, 5]);
    expect(filterLogLines(LOG, { problemsOnly: true, search: 'module' }).lines.map((l) => l.n)).toEqual([4]);
  });
  it('keeps the last maxLines', () => {
    const r = filterLogLines(LOG, { maxLines: 2 });
    expect(r.lines.map((l) => l.text)).toEqual(['Traceback (most recent call last)', 'end']);
    expect(r).toMatchObject({ truncated: true, matched: 6 });
  });
  it('cuts lines for highlighting', () => {
    expect(highlightParts('abcABCd', 'bc')).toEqual([
      { text: 'a', match: false }, { text: 'bc', match: true }, { text: 'A', match: false }, { text: 'BC', match: true },
      { text: 'd', match: false }]);
    expect(highlightParts('xyz', '')).toEqual([{ text: 'xyz', match: false }]);
    expect(highlightParts('ab', 'ab')).toEqual([{ text: 'ab', match: true }]);
    expect(highlightParts('', 'q')).toEqual([{ text: '', match: false }]);
  });
  it('detects the scroll end', () => {
    expect(isAtBottom(900, 100, 1000)).toBe(true);
    expect(isAtBottom(880, 100, 1000)).toBe(true);
    expect(isAtBottom(500, 100, 1000)).toBe(false);
  });
});
