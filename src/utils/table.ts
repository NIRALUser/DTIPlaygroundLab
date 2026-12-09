// Parsing of the delimited text tables the DTIPlayground tools write (CSV and TSV).

export interface Table {
  columns: string[];
  rows: Record<string, string>[];
}

// Split delimited text into records, honouring double-quoted fields ("a,b", "say ""hi""", embedded newlines).
export function parseDelimited(text: string, delimiter: string): string[][] {
  const records: string[][] = [];
  let field = '';
  let record: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; } else { inQuotes = false; }
      } else {
        field += c;
      }
    } else if (c === '"' && field === '') {
      inQuotes = true;
    } else if (c === delimiter) {
      record.push(field); field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      record.push(field); field = '';
      records.push(record); record = [];
    } else {
      field += c;
    }
  }
  if (field !== '' || record.length > 0) { record.push(field); records.push(record); }
  // drop blank lines
  return records.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

// Delimiter from the file name (.tsv / .tab -> tab), otherwise from the first line.
export function guessDelimiter(text: string, path = ''): string {
  if (/\.(tsv|tab)$/i.test(path)) return '\t';
  if (/\.csv$/i.test(path)) return ',';
  const first = text.split(/\r?\n/, 1)[0] || '';
  return (first.split('\t').length > first.split(',').length) ? '\t' : ',';
}

// First record is the header. Short rows are padded with '', duplicate header names get a suffix.
export function parseTable(text: string, path = '', delimiter?: string): Table {
  const records = parseDelimited(text, delimiter ?? guessDelimiter(text, path));
  if (records.length === 0) return { columns: [], rows: [] };
  const seen: Record<string, number> = {};
  const columns = records[0].map((name, i) => {
    let n = name.trim() || `column_${i + 1}`;
    if (seen[n] !== undefined) { seen[n] += 1; n = `${n}_${seen[n]}`; } else { seen[n] = 0; }
    return n;
  });
  const rows = records.slice(1).map((r) => {
    const row: Record<string, string> = {};
    columns.forEach((c, i) => { row[c] = r[i] ?? ''; });
    return row;
  });
  return { columns, rows };
}

// Numeric value of a table cell, or null for blanks / non-numbers ('nan', 'NA', '').
export function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (s === '' || /^(nan|na|n\/a|none|null)$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
