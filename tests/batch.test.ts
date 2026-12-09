import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import yaml from 'js-yaml';
import { parseTable } from 'src/utils/table';
import * as L from 'src/batch/layout';
import {
  combine, countStates, durationSeconds, filterRows, formatDuration, logIsForDataset, normalizeStatus, parseManifest,
  parseSkipped, slurmLogCandidates, SLURM_IDS_FILE, taskIndices,
} from 'src/batch/status';

// Fixture written with the functions of dtiplayground.dmri.preprocessing.batch (_write_tsv, _write_yaml) and
// status dicts shaped as _run_locked_task writes them.
const OUT = join(__dirname, 'fixtures', 'batch', 'out');
const read = (p: string) => readFileSync(p, 'utf8');
const readOrNull = (p: string) => (existsSync(p) ? read(p) : null);

function loadFixture() {
  const manifest = parseManifest(parseTable(read(L.manifestPath(OUT)), 'manifest.tsv'));
  const statuses: Record<string, unknown> = {};
  for (const m of manifest) {
    const text = readOrNull(L.statusPath(OUT, m.output_dir));
    statuses[m.id] = text === null ? null : yaml.safeLoad(text);
  }
  const statusTable = parseTable(read(L.statusTablePath(OUT)), 'status.tsv');
  return { manifest, statuses, statusTable };
}

describe('batch layout', () => {
  it('builds the paths of batch.py', () => {
    expect(L.manifestPath('/o/')).toBe('/o/batch/manifest.tsv');
    expect(L.protocolPath('/o', 'sub-01')).toBe('/o/batch/protocols/sub-01.yml');
    expect(L.statusPath('/o', 'sub-01/dwi/sub-01')).toBe('/o/sub-01/dwi/sub-01/batch_status.yml');
    expect(L.taskLogPath('/o', 'x')).toBe('/o/x/batch_log.txt');
    expect(L.MANIFEST_COLUMNS).toEqual(['id', 'subject', 'session', 'output_dir', 'protocol', 'output_file_base',
      'image_1', 'image_2', 'overrides']);
  });
});

describe('manifest and skipped', () => {
  it('parses manifest.tsv as written by write_batch (quoted JSON overrides)', () => {
    const { manifest } = loadFixture();
    expect(manifest.map((m) => m.id)).toEqual(['sub-01_ses-1_acq-AP', 'sub-02_ses-1_dir-PA+AP', 'sub-03', 'sub-04', 'sub-05']);
    const pair = manifest[1];
    expect(pair.image_2).toContain('dir-PA');
    expect(JSON.parse(pair.overrides)).toEqual({ SUSCEPTIBILITY_Correct: { phaseEncodingAxis: 1, phaseEncodingValue: 0.0512 } });
    expect(manifest[2].session).toBe('');
  });
  it('parses skipped.tsv', () => {
    const skipped = parseSkipped(parseTable(read(L.skippedPath(OUT)), 'skipped.tsv'));
    expect(skipped[0]).toEqual({ name: 'sub-06_dwi', reason: 'no protocol matches' });
    expect(skipped).toHaveLength(2);
  });
});

describe('status', () => {
  it('normalizes batch_status.yml like read_status', () => {
    expect(normalizeStatus(null)).toEqual({ state: 'pending' });
    expect(normalizeStatus('garbage')).toEqual({ state: 'pending' });
    const s = normalizeStatus(yaml.safeLoad("state: done\nstarted: '2026-12-01T10:00:00'\nseconds: 60\nslurm_job_id: '12'\npid: 5\n"));
    expect(s).toMatchObject({ state: 'done', started: '2026-12-01T10:00:00', seconds: 60, slurm_job_id: '12', pid: 5 });
  });
  it('keeps the naive time of unquoted timestamps', () => {
    const s = normalizeStatus(yaml.safeLoad('state: running\nstarted: 2026-12-01T10:00:00\n'));
    expect(s.started).toBe('2026-12-01T10:00:00');
  });
  it('combines the manifest with the status files and status.tsv', () => {
    const { manifest, statuses, statusTable } = loadFixture();
    const now = new Date(2026, 11, 1, 10, 30, 0);
    const rows = combine(manifest, statuses, statusTable, now);
    expect(rows.map((r) => r.state)).toEqual(['done', 'failed', 'running', 'pending', 'pending']);
    expect(rows[0].status.slurm_job_id).toBe('777001');
    expect(rows[0].durationSeconds).toBe(5405);
    expect(rows[0].lastCheckedState).toBe('outdated');
    expect(rows[1].status.error).toBe('pipeline failed (see log.txt)');
    expect(rows[1].status.exit_code).toBe(1);
    expect(rows[2].durationSeconds).toBe(1800); // running: since the recorded start
    expect(rows[2].lastCheckedState).toBe('interrupted');
    expect(rows[3].hasStatusFile).toBe(false);
    expect(rows[3].durationSeconds).toBeNull();
  });
  it('counts states', () => {
    const { manifest, statuses } = loadFixture();
    const counts = countStates(combine(manifest, statuses));
    expect(counts).toEqual([
      { state: 'pending', count: 2 }, { state: 'running', count: 1 }, { state: 'done', count: 1 }, { state: 'failed', count: 1 },
    ]);
    expect(countStates([{ state: 'outdated' }, { state: 'weird' }]).map((c) => c.state))
      .toEqual(['pending', 'running', 'done', 'failed', 'outdated', 'weird']);
  });
  it('filters rows', () => {
    const { manifest, statuses } = loadFixture();
    const rows = combine(manifest, statuses);
    expect(filterRows(rows, { states: ['failed', 'running'] }).map((r) => r.id)).toEqual(['sub-02_ses-1_dir-PA+AP', 'sub-03']);
    expect(filterRows(rows, { text: 'node12' }).map((r) => r.id)).toEqual(['sub-01_ses-1_acq-AP', 'sub-03']);
    expect(filterRows(rows, { text: 'SUB-04' }).map((r) => r.id)).toEqual(['sub-04']);
  });
  it('durations', () => {
    expect(durationSeconds({ state: 'done', started: '2026-12-01T10:00:00', finished: '2026-12-01T10:01:30' })).toBe(90);
    expect(durationSeconds({ state: 'pending' })).toBeNull();
    expect(formatDuration(5405)).toBe('1h 30m');
    expect(formatDuration(125)).toBe('2m 05s');
    expect(formatDuration(7)).toBe('7s');
    expect(formatDuration(null)).toBe('');
  });
});

describe('SLURM logs', () => {
  it('finds the task logs of a dataset', () => {
    const ids = read(join(OUT, 'batch', 'slurm_ids_20261201-100000.txt'));
    expect(taskIndices([ids], 'sub-03')).toEqual([2]);
    expect(taskIndices([ids, 'x\nsub-03\n'], 'sub-03')).toEqual([2]);
    expect(taskIndices([ids], 'sub-04')).toEqual([]);
    const names = ['777001_1.log', '777001_2.log', '778000_2.log', 'other.txt'];
    expect(slurmLogCandidates(names, [2])).toEqual(['778000_2.log', '777001_2.log']);
    expect(logIsForDataset(read(join(OUT, 'batch', 'slurm_logs', '777001_2.log')), 'sub-03')).toBe(true);
    expect(logIsForDataset(read(join(OUT, 'batch', 'slurm_logs', '777001_1.log')), 'sub-03')).toBe(false);
  });
});

// Trimmed copy of a real batch folder (dmriprep 0.8.25, SLURM): only batch/, no dataset folders / status files.
describe('real batch folder (no dataset folders)', () => {
  const REAL = join(__dirname, 'fixtures', 'batch', 'real');
  it('falls back to status.tsv when the status files are missing', () => {
    const manifest = parseManifest(parseTable(read(L.manifestPath(REAL)), 'manifest.tsv'));
    expect(manifest).toHaveLength(5);
    const statusTable = parseTable(read(L.statusTablePath(REAL)), 'status.tsv');
    const statuses = Object.fromEntries(manifest.map((m) => [m.id, readOrNull(L.statusPath(REAL, m.output_dir)) as unknown]));
    const rows = combine(manifest, statuses, statusTable);
    expect(rows.every((r) => !r.hasStatusFile && r.stateSource === 'status.tsv')).toBe(true);
    const failed = rows.find((r) => r.id === 'sub-9044_ses-60mo')!;
    expect(failed.state).toBe('failed');
    expect(failed.status).toMatchObject({ slurm_job_id: '4850313', host: 'node03.cluster.example', seconds: 144891,
      error: 'pipeline failed (see log.txt)' });
    expect(failed.durationSeconds).toBe(144891);
    expect(countStates(rows).filter((c) => c.count)).toEqual([{ state: 'done', count: 3 }, { state: 'failed', count: 2 }]);
    // without status.tsv either: pending, no status
    const bare = combine(manifest, {}, null);
    expect(bare.every((r) => r.state === 'pending' && r.stateSource === 'none')).toBe(true);
  });
  it('reads batch.yml, skipped.tsv (header only), qc_table.tsv and the SLURM ids files', () => {
    const settings = yaml.safeLoad(read(L.settingsPath(REAL))) as Record<string, unknown>;
    expect(settings).toMatchObject({ source: 'bids', dmriprep_version: '0.8.25', created: '2026-10-29T10:21:16' });
    expect(Array.isArray(settings.command)).toBe(true);
    expect(parseSkipped(parseTable(read(L.skippedPath(REAL)), 'skipped.tsv'))).toEqual([]);
    const qc = parseTable(read(L.qcTablePath(REAL)), 'qc_table.tsv');
    expect(qc.columns.slice(0, 4)).toEqual(['id', 'subject', 'session', 'state']);
    expect(qc.rows).toHaveLength(5);
    const ids = ['slurm_ids.txt', 'slurm_ids_20261014-061325.txt', 'slurm_ids_20261029-102118.txt'];
    expect(ids.every((n) => SLURM_IDS_FILE.test(n))).toBe(true);
    expect(SLURM_IDS_FILE.test('slurm_array.sh')).toBe(false);
    const texts = ids.map((n) => read(join(REAL, 'batch', n)));
    expect(taskIndices(texts, 'sub-9044_ses-60mo')).toEqual([2, 3]);
    expect(logIsForDataset(read(join(REAL, 'batch', 'slurm_logs', '4128916_1.log')), 'sub-9007_ses-60mo')).toBe(true);
  });
});
