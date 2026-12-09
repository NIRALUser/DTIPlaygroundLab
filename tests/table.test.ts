import { describe, it, expect } from 'vitest';
import { parseDelimited, parseTable, guessDelimiter, toNumber } from 'src/utils/table';

describe('parseDelimited', () => {
  it('handles quotes, escaped quotes, embedded delimiters and newlines', () => {
    const text = 'a,b,c\n"x,1","say ""hi""","line1\nline2"\n';
    expect(parseDelimited(text, ',')).toEqual([['a', 'b', 'c'], ['x,1', 'say "hi"', 'line1\nline2']]);
  });
  it('handles CRLF and drops blank lines', () => {
    expect(parseDelimited('a\tb\r\n1\t2\r\n\r\n', '\t')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('keeps a last line without newline', () => {
    expect(parseDelimited('a,b\n1,2', ',')).toEqual([['a', 'b'], ['1', '2']]);
  });
});

describe('parseTable', () => {
  it('uses the extension for the delimiter and pads short rows', () => {
    const t = parseTable('id\tFA\tMD\ns1\t0.4\n', '/x/EDDY_QC.tsv');
    expect(t.columns).toEqual(['id', 'FA', 'MD']);
    expect(t.rows).toEqual([{ id: 's1', FA: '0.4', MD: '' }]);
  });
  it('renames duplicate and empty headers', () => {
    expect(parseTable('a,a,\n1,2,3', 'x.csv').columns).toEqual(['a', 'a_1', 'column_3']);
  });
  it('guesses the delimiter without an extension', () => {
    expect(guessDelimiter('a\tb\tc\n')).toBe('\t');
    expect(guessDelimiter('a,b\n')).toBe(',');
  });
});

describe('toNumber', () => {
  it('parses numbers and treats NaN/blank as missing', () => {
    expect(toNumber('3.5e-3')).toBeCloseTo(0.0035);
    expect(toNumber(' 2 ')).toBe(2);
    expect(toNumber('nan')).toBeNull();
    expect(toNumber('')).toBeNull();
    expect(toNumber('abc')).toBeNull();
  });
});
