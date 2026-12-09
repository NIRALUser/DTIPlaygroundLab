// Reading a dmriprep batch output folder through the read-only file API.
import yaml from 'js-yaml';
import { listDirOrEmpty, readTextOrNull } from 'src/api/files';
import { parseTable, Table } from 'src/utils/table';
import * as L from './layout';
import {
  combine, DatasetRow, logIsForDataset, ManifestRow, parseManifest, parseSkipped, SkippedRow, SLURM_IDS_FILE,
  slurmLogCandidates, taskIndices,
} from './status';

export interface BatchData {
  out: string;
  settings: Record<string, unknown> | null;
  manifest: ManifestRow[];
  rows: DatasetRow[];
  skipped: SkippedRow[];
  statusTable: Table | null;
  qcTable: Table | null;
  hasQcReport: boolean;
  hasDatasheet: boolean;
  hasSlurmScript: boolean;
  loadedAt: Date;
}

function safeYaml(text: string | null): unknown {
  if (text === null) return null;
  try { return yaml.safeLoad(text); } catch (e) { return null; }
}

async function tableOrNull(path: string): Promise<Table | null> {
  const text = await readTextOrNull(path);
  return text === null ? null : parseTable(text, path);
}

// Run fn on every item, at most `limit` at a time.
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next; next += 1;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export class NotABatchError extends Error {}

// Everything the dashboard shows. Throws NotABatchError when <out>/batch/manifest.tsv can't be read.
export async function loadBatch(out: string): Promise<BatchData> {
  const manifestText = await readTextOrNull(L.manifestPath(out));
  if (manifestText === null) throw new NotABatchError(`No batch in ${out} (no batch/manifest.tsv)`);
  const manifest = parseManifest(parseTable(manifestText, L.manifestPath(out)));
  const batchEntries = await listDirOrEmpty(L.batchDir(out));
  const names = new Set(batchEntries.map((e) => e.name));
  const [settingsText, skippedTable, statusTable, qcTable] = await Promise.all([
    readTextOrNull(L.settingsPath(out)),
    names.has('skipped.tsv') ? tableOrNull(L.skippedPath(out)) : Promise.resolve(null),
    names.has('status.tsv') ? tableOrNull(L.statusTablePath(out)) : Promise.resolve(null),
    names.has('qc_table.tsv') ? tableOrNull(L.qcTablePath(out)) : Promise.resolve(null),
  ]);
  const statusTexts = await mapLimit(manifest, 8, (m) => readTextOrNull(L.statusPath(out, m.output_dir)));
  const statuses: Record<string, unknown> = {};
  manifest.forEach((m, i) => { statuses[m.id] = statusTexts[i] === null ? null : (safeYaml(statusTexts[i]) ?? {}); });
  const settings = safeYaml(settingsText);
  return {
    out,
    settings: settings && typeof settings === 'object' ? settings as Record<string, unknown> : null,
    manifest,
    rows: combine(manifest, statuses, statusTable),
    skipped: skippedTable ? parseSkipped(skippedTable) : [],
    statusTable,
    qcTable,
    hasQcReport: names.has('qc_report.html'),
    hasDatasheet: names.has('fiberprofile_datasheet.csv'),
    hasSlurmScript: names.has('slurm_array.sh'),
    loadedAt: new Date(),
  };
}

export interface LogFile { label: string; path: string; text: string | null }

// Logs of a dataset: batch_log.txt (local execution), the SLURM task logs, and the pipeline log.txt.
export async function loadDatasetLogs(out: string, row: DatasetRow): Promise<LogFile[]> {
  const logs: LogFile[] = [];
  const taskLog = L.taskLogPath(out, row.output_dir);
  logs.push({ label: 'batch_log.txt (task output, local execution)', path: taskLog, text: await readTextOrNull(taskLog) });
  const batchEntries = await listDirOrEmpty(L.batchDir(out));
  const idsFiles = batchEntries.filter((e) => !e.is_dir && SLURM_IDS_FILE.test(e.name));
  if (idsFiles.length > 0) {
    const idsTexts = (await Promise.all(idsFiles.map((e) => readTextOrNull(e.path)))).map((t) => t ?? '');
    const indices = taskIndices(idsTexts, row.id);
    const logNames = (await listDirOrEmpty(L.slurmLogsDir(out))).filter((e) => !e.is_dir).map((e) => e.name);
    const candidates = slurmLogCandidates(logNames, indices).slice(0, 20);
    const texts = await mapLimit(candidates, 4, (name) => readTextOrNull(L.joinPath(L.slurmLogsDir(out), name)));
    candidates.forEach((name, i) => {
      const text = texts[i];
      if (text !== null && logIsForDataset(text, row.id)) {
        logs.push({ label: `SLURM log ${name}`, path: L.joinPath(L.slurmLogsDir(out), name), text });
      }
    });
  }
  const pipelineLog = L.pipelineLogPath(out, row.output_dir);
  logs.push({ label: 'log.txt (dmriprep pipeline log)', path: pipelineLog, text: await readTextOrNull(pipelineLog) });
  return logs;
}
