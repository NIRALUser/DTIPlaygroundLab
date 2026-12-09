// Summaries of QC tables computed batch by batch, so that a large file (profile_qc_<ref>.csv of a cohort is
// hundreds of MB) can be streamed without keeping its rows. Pure functions, no Vue.
import { Table } from 'src/utils/table';
import { flagColumns, isTrue, TractQc } from 'src/qc/parsers';

export interface TableSummary {
  columns: string[];
  rows: number;
  flagColumns: string[];
  flaggedRows: number; // rows with a flag column true
  tracts: TractQc[] | null; // profile_qc: decisions per tract (unique tract, subject_session)
  reasons: [string, number][] | null; // excluded_cases: rows per reason
  flagged: Table; // the flagged rows (at most maxFlagged)
  flaggedCapped: boolean;
}

export class TableSummarizer {
  private columns: string[] = [];
  private flags: string[] = [];
  private rows = 0;
  private flaggedCount = 0;
  private flagged: Record<string, string>[] = [];
  private capped = false;
  private groups = new Set<string>();
  private tracts = new Map<string, TractQc>();
  private reasons = new Map<string, number>();
  private isProfileQc = false;
  private hasReason = false;

  constructor(private maxFlagged = 50000) {}

  add(rows: Record<string, string>[], columns: string[]): void {
    if (!this.columns.length) {
      this.columns = columns;
      this.flags = flagColumns(columns);
      this.isProfileQc = ['tract', 'subject_session', 'is_outlier'].every((c) => columns.includes(c));
      this.hasReason = columns.includes('reason');
    }
    for (const r of rows) {
      this.rows += 1;
      if (this.flags.length && this.flags.some((c) => isTrue(r[c]))) {
        this.flaggedCount += 1;
        if (this.flagged.length < this.maxFlagged) this.flagged.push(r); else this.capped = true;
      }
      if (this.hasReason) this.reasons.set(r.reason ?? '', (this.reasons.get(r.reason ?? '') || 0) + 1);
      if (this.isProfileQc) {
        // one decision per (tract, subject_session), repeated on the rows of every metric
        const key = `${r.tract}\u0000${r.subject_session}`;
        if (this.groups.has(key)) continue;
        this.groups.add(key);
        let t = this.tracts.get(r.tract);
        if (!t) { t = { tract: r.tract, profiles: 0, value: 0, shape: 0, outliers: 0 }; this.tracts.set(r.tract, t); }
        t.profiles += 1;
        if (isTrue(r.is_value_outlier)) t.value += 1;
        if (isTrue(r.is_shape_outlier)) t.shape += 1;
        if (isTrue(r.is_outlier)) t.outliers += 1;
      }
    }
  }

  result(): TableSummary {
    return {
      columns: this.columns,
      rows: this.rows,
      flagColumns: this.flags,
      flaggedRows: this.flaggedCount,
      tracts: this.isProfileQc ? Array.from(this.tracts.values()).sort((a, b) => a.tract.localeCompare(b.tract)) : null,
      reasons: this.hasReason ? Array.from(this.reasons.entries()).sort((a, b) => b[1] - a[1]) : null,
      flagged: { columns: this.columns, rows: this.flagged },
      flaggedCapped: this.capped,
    };
  }
}

export function summarizeTable(table: Table, maxFlagged?: number): TableSummary {
  const s = new TableSummarizer(maxFlagged);
  s.add(table.rows, table.columns);
  return s.result();
}

export function tractTotals(tracts: TractQc[]) {
  return tracts.reduce((s, r) => ({ profiles: s.profiles + r.profiles, value: s.value + r.value, shape: s.shape + r.shape,
    outliers: s.outliers + r.outliers }), { profiles: 0, value: 0, shape: 0, outliers: 0 });
}

export function formatBytes(n: number | null | undefined): string {
  if (n === null || n === undefined) return '?';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

// Size limits of the viewer
export const SMALL_TABLE_BYTES = 5 * 1024 * 1024; // read whole
export const PREVIEW_BYTES = 2 * 1024 * 1024; // first rows of a larger table
export const LOG_TAIL_BYTES = 512 * 1024; // end of a log
