// Pure helpers of src/components/LogText.vue (live run log): splitting, filtering and classifying log lines.
// The patterns are those of the QC log view (src/components/qc/LogView.vue).

export const PROBLEM_PATTERN = /error|warning|exception|traceback|failed/i;
const ERROR_PATTERN = /error|exception|traceback|failed/i;
const WARNING_PATTERN = /warning/i;
// eslint-disable-next-line no-control-regex
const ANSI_PATTERN = /\x1b\[[0-9;]*[A-Za-z]/g;

export type LineLevel = 'error' | 'warning' | '';

export interface LogLine {
  n: number;        // 1-based line number in the whole text
  text: string;
  level: LineLevel;
}

export interface LogFilter {
  search?: string;       // case-insensitive substring
  problemsOnly?: boolean; // only error / warning lines
  maxLines?: number;      // only the last maxLines of the result (Infinity: all)
}

export interface FilteredLog {
  lines: LogLine[];
  total: number;     // lines of the text
  matched: number;   // lines passing the filter (before maxLines)
  truncated: boolean; // matched > lines.length
}

export function lineLevel(line: string): LineLevel {
  if (ERROR_PATTERN.test(line)) return 'error';
  if (WARNING_PATTERN.test(line)) return 'warning';
  return '';
}

// Lines of the text, without ANSI colour codes; a final newline does not make an empty last line.
export function splitLogLines(text: string): string[] {
  if (!text) return [];
  const lines = text.replace(ANSI_PATTERN, '').split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export function filterLogLines(text: string, filter: LogFilter = {}): FilteredLog {
  const all = splitLogLines(text);
  const s = (filter.search || '').trim().toLowerCase();
  const matching: LogLine[] = [];
  all.forEach((t, i) => {
    if (s && !t.toLowerCase().includes(s)) return;
    if (filter.problemsOnly && !PROBLEM_PATTERN.test(t)) return;
    matching.push({ n: i + 1, text: t, level: lineLevel(t) });
  });
  const max = filter.maxLines ?? Infinity;
  const lines = matching.length > max ? matching.slice(matching.length - max) : matching;
  return { lines, total: all.length, matched: matching.length, truncated: lines.length < matching.length };
}

export interface TextPart { text: string; match: boolean }

// The line cut into the parts that match search (case-insensitive) and the others, for highlighting.
export function highlightParts(line: string, search: string | null | undefined): TextPart[] {
  const s = (search || '').trim().toLowerCase();
  if (!s) return [{ text: line, match: false }];
  const lower = line.toLowerCase();
  const parts: TextPart[] = [];
  let pos = 0;
  for (;;) {
    const i = lower.indexOf(s, pos);
    if (i < 0) break;
    if (i > pos) parts.push({ text: line.slice(pos, i), match: false });
    parts.push({ text: line.slice(i, i + s.length), match: true });
    pos = i + s.length;
  }
  if (pos < line.length || parts.length === 0) parts.push({ text: line.slice(pos), match: false });
  return parts;
}

export function countProblems(text: string): { errors: number; warnings: number } {
  let errors = 0;
  let warnings = 0;
  for (const l of splitLogLines(text)) {
    const level = lineLevel(l);
    if (level === 'error') errors += 1;
    else if (level === 'warning') warnings += 1;
  }
  return { errors, warnings };
}

// Whether a scrolled element shows its end (within tolerance pixels): new text then keeps it scrolled to the end.
export function isAtBottom(scrollTop: number, clientHeight: number, scrollHeight: number, tolerance = 24): boolean {
  return scrollHeight - (scrollTop + clientHeight) <= tolerance;
}
