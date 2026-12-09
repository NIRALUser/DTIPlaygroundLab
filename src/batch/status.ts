// Parsing and summary of the state of a dmriprep batch (pure functions; see layout.ts for the files).
import { Table } from 'src/utils/table';

// A row of batch/manifest.tsv (batch.MANIFEST_COLUMNS).
export interface ManifestRow {
  id: string;
  subject: string;
  session: string;
  output_dir: string;       // relative to the batch output folder
  protocol: string;         // protocol the dataset was planned with (the batch copy is batch/protocols/<id>.yml)
  output_file_base: string;
  image_1: string;
  image_2: string;
  overrides: string;        // JSON {module: {parameter: value}} or ''
}

// <out>/<output_dir>/batch_status.yml, written by batch._run_locked_task:
//   running: state, settings_hash, inputs_hash, started, host, pid[, slurm_job_id]
//   then:    + finished, seconds, exit_code[, error], state done|failed
export interface BatchStatus {
  state: string;
  settings_hash?: string;
  inputs_hash?: string;
  started?: string;
  finished?: string;
  seconds?: number | null;
  host?: string;
  pid?: number | string;
  slurm_job_id?: string;
  exit_code?: number | null;
  error?: string;
}

export interface SkippedRow { name: string; reason: string }

// Where the state of a row comes from: the dataset's batch_status.yml, else the row of batch/status.tsv (last
// batch-status / batch-report; e.g. when the dataset folders aren't readable), else nothing ('pending', as
// batch.read_status says without a status file).
export type StateSource = 'status file' | 'status.tsv' | 'none';

export interface DatasetRow extends ManifestRow {
  state: string;                   // as recorded in batch_status.yml (or status.tsv, see stateSource)
  status: BatchStatus;
  hasStatusFile: boolean;
  stateSource: StateSource;
  durationSeconds: number | null;  // run time (finished), or time since the recorded start (running)
  lastCheckedState: string;        // state in batch/status.tsv (last batch-status / batch-report), '' if none
}

// States of batch.current_state: pending, running, done, failed come from the status file; interrupted and outdated
// are only known to `dmriprep batch-status` (process / squeue check, settings hash), they appear here only via
// batch/status.tsv.
export const STATE_ORDER = ['pending', 'running', 'done', 'failed', 'interrupted', 'outdated'];

export const STATE_COLORS: Record<string, string> = {
  pending: 'grey-6', running: 'blue-6', done: 'green-7', failed: 'red-7', interrupted: 'orange-8', outdated: 'amber-8',
};

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

export function parseManifest(table: Table): ManifestRow[] {
  return table.rows.filter((r) => str(r.id).trim() !== '').map((r) => ({
    id: str(r.id), subject: str(r.subject), session: str(r.session), output_dir: str(r.output_dir) || str(r.id),
    protocol: str(r.protocol), output_file_base: str(r.output_file_base), image_1: str(r.image_1),
    image_2: str(r.image_2), overrides: str(r.overrides),
  }));
}

export function parseSkipped(table: Table): SkippedRow[] {
  return table.rows.map((r) => ({ name: str(r.name), reason: str(r.reason) }));
}

// Timestamps of batch._now(): local time 'YYYY-MM-DDTHH:MM:SS' without zone. js-yaml reads unquoted timestamps as
// UTC Dates; they are written back as the naive text.
export function timestampText(v: unknown): string {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return '';
    return v.toISOString().replace(/\.\d+Z$/, '').replace(/Z$/, '');
  }
  return str(v);
}

function numberOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// Status from the parsed YAML (like batch.read_status: an empty or unreadable file is 'pending').
export function normalizeStatus(raw: unknown): BatchStatus {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { state: 'pending' };
  const r = raw as Record<string, unknown>;
  const status: BatchStatus = { state: str(r.state) || 'pending' };
  for (const k of ['settings_hash', 'inputs_hash', 'host', 'error'] as const) if (r[k] !== undefined && r[k] !== null) status[k] = str(r[k]);
  if (r.slurm_job_id !== undefined && r.slurm_job_id !== null) status.slurm_job_id = str(r.slurm_job_id);
  if (r.started !== undefined) status.started = timestampText(r.started);
  if (r.finished !== undefined) status.finished = timestampText(r.finished);
  if (r.seconds !== undefined) status.seconds = numberOrNull(r.seconds);
  if (r.exit_code !== undefined) status.exit_code = numberOrNull(r.exit_code);
  if (r.pid !== undefined && r.pid !== null) status.pid = r.pid as number | string;
  return status;
}

// Date of a naive local timestamp (read in the browser's time zone; the server's may differ).
export function parseTimestamp(s: string | undefined): Date | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})/.exec(s);
  if (!m) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

export function durationSeconds(status: BatchStatus, now: Date = new Date()): number | null {
  if (status.seconds !== undefined && status.seconds !== null) return status.seconds;
  const started = parseTimestamp(status.started);
  if (!started) return null;
  const end = status.finished ? parseTimestamp(status.finished) : (status.state === 'running' ? now : null);
  if (!end) return null;
  return Math.max(0, Math.round((end.getTime() - started.getTime()) / 1000));
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '';
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`;
  return `${sec}s`;
}

// Rows of the dashboard: the manifest with the status of each dataset (undefined/null: no batch_status.yml) and the
// state of batch/status.tsv.
export function combine(manifest: ManifestRow[], statuses: Record<string, unknown>, statusTable: Table | null = null,
  now: Date = new Date()): DatasetRow[] {
  const checked: Record<string, Record<string, string>> = {};
  for (const r of statusTable?.rows ?? []) if (r.id) checked[r.id] = r;
  return manifest.map((m) => {
    const raw = statuses[m.id];
    const hasStatusFile = raw !== undefined && raw !== null;
    const tsv = checked[m.id];
    let status: BatchStatus;
    let stateSource: StateSource;
    if (hasStatusFile) {
      status = normalizeStatus(raw);
      stateSource = 'status file';
    } else if (tsv) {
      // status.tsv columns of batch.summarize: id, state, started, finished, seconds, host, slurm_job_id, error, output_dir
      const fromTsv: Record<string, unknown> = {};
      for (const k of ['state', 'started', 'finished', 'seconds', 'host', 'slurm_job_id', 'error']) {
        if (tsv[k] !== undefined && tsv[k] !== '') fromTsv[k] = tsv[k];
      }
      status = normalizeStatus(fromTsv);
      stateSource = 'status.tsv';
    } else {
      status = { state: 'pending' };
      stateSource = 'none';
    }
    return {
      ...m, state: status.state, status, hasStatusFile, stateSource,
      // a running state of status.tsv is old: no elapsed time from it
      durationSeconds: stateSource === 'status.tsv' && status.state === 'running' && status.seconds == null
        ? null : durationSeconds(status, now),
      lastCheckedState: tsv ? str(tsv.state) : '',
    };
  });
}

// Number of datasets per state, the known states first (with 0), then any other state.
export function countStates(rows: { state: string }[]): { state: string; count: number }[] {
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.state] = (counts[r.state] ?? 0) + 1;
  const known = STATE_ORDER.filter((s) => (s !== 'interrupted' && s !== 'outdated') || counts[s]);
  const others = Object.keys(counts).filter((s) => !STATE_ORDER.includes(s)).sort();
  return [...known, ...others].map((state) => ({ state, count: counts[state] ?? 0 }));
}

export interface RowFilter { states?: string[]; text?: string }

export function filterRows(rows: DatasetRow[], f: RowFilter): DatasetRow[] {
  const text = (f.text ?? '').trim().toLowerCase();
  return rows.filter((r) => {
    if (f.states && f.states.length > 0 && !f.states.includes(r.state)) return false;
    if (text && ![r.id, r.subject, r.session, r.output_dir, r.status.host ?? '', r.status.slurm_job_id ?? '', r.status.error ?? '']
      .some((v) => v.toLowerCase().includes(text))) return false;
    return true;
  });
}

export function basename(path: string): string {
  const parts = String(path ?? '').split('/').filter((p) => p !== '');
  return parts.length ? parts[parts.length - 1] : '';
}

// --- SLURM logs: batch/slurm_logs/<array job id>_<task index>.log, task i processes line i of a slurm_ids_*.txt file
// and its log starts with 'dataset <id> on <host>' (batch.write_slurm).

export const SLURM_IDS_FILE = /^slurm_ids(_.*)?\.txt$/; // slurm_ids.txt: dmriprep before 0.9
export const SLURM_LOG_FILE = /^(\d+)_(\d+)\.log$/;

// Task indices (1-based) of a dataset in the ids files.
export function taskIndices(idsFileTexts: string[], id: string): number[] {
  const found = new Set<number>();
  for (const text of idsFileTexts) {
    text.split(/\r?\n/).forEach((line, i) => { if (line.trim() === id) found.add(i + 1); });
  }
  return [...found].sort((a, b) => a - b);
}

// Log files that may belong to the dataset (matching task index), newest array job first.
export function slurmLogCandidates(logNames: string[], indices: number[]): string[] {
  const wanted = new Set(indices);
  return logNames
    .map((name) => ({ name, m: SLURM_LOG_FILE.exec(name) }))
    .filter((x) => x.m && wanted.has(Number(x.m[2])))
    .sort((a, b) => Number(b.m![1]) - Number(a.m![1]))
    .map((x) => x.name);
}

export function logIsForDataset(text: string, id: string): boolean {
  return text.split(/\r?\n/, 5).some((line) => line.startsWith(`dataset ${id} on `));
}
