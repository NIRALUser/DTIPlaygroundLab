import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import { parseTable, Table } from 'src/utils/table';

// exclusion.ts reaches the server only through the injected readers below
vi.mock('src/api/files', () => ({
  listDirOrEmpty: async () => [],
  fileSize: async () => null,
  readYaml: async () => { throw new Error('not in tests'); },
  readText: async () => '',
  readHead: async () => ({ text: '', truncated: false, totalBytes: 0 }),
}));

import {
  DEFAULT_RULES, ExclusionRules, RunQc, RunReaders, indexRows, lowOutliersByShell, shells, shellOf, parseResultHistory,
  targetFromGradients, identityTarget, gradientFileCandidates, runRootCandidates, loadRunQc, resolveTarget, suggestVolumes,
  motionFlags, sanitizeRules,
} from 'src/qc/exclusion';

// The fixture run is served under this (fake) server path.
const FIXTURE = fileURLToPath(new URL('./fixtures/volsel/run', import.meta.url));
const ROOT = '/srv/out/run';
const local = (p: string) => (p.startsWith(ROOT) ? FIXTURE + p.slice(ROOT.length) : '/nonexistent');

const io: RunReaders = {
  lister: async (p: string) => {
    const dir = local(p);
    if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
    return readdirSync(dir).map((name) => ({ name, path: `${p}/${name}`, is_dir: statSync(`${dir}/${name}`).isDirectory() }));
  },
  readTable: async (p: string) => ({ table: parseTable(readFileSync(local(p), 'utf8'), p), preview: false, totalBytes: 1 }),
  readYaml: async (p: string) => yaml.safeLoad(readFileSync(local(p), 'utf8')),
  fileSize: async (p: string) => (existsSync(local(p)) ? statSync(local(p)).size : null),
};

function table(text: string): Table {
  return parseTable(text.trim().split('\n').map((l) => l.trim().split(/\s+/).join('\t')).join('\n'), 'x.tsv');
}

function emptyRun(over: Partial<RunQc> = {}): RunQc {
  return { root: '/r', motion: null, ndc: null, fit: null, historyFound: false, inputs: [], moduleExclusions: [],
    nOriginal: null, notes: [], ...over };
}

describe('shells', () => {
  it('groups b-values as qc_metrics.shells / shell_of', () => {
    const b = [0, 5, 995, 1000, 1010, 2000, 2030];
    const s = shells(b);
    expect(s).toEqual([1002, 2015]);
    expect(shellOf(b, s)).toEqual([0, 0, 1002, 1002, 1002, 2015, 2015]);
  });

  it('finds low outliers per shell (b=0 volumes compared among themselves)', () => {
    const ndc = [0.95, 0.96, 0.94, 0.95, 0.5, 0.84, 0.83, 0.85, 0.84, 0.83, 0.86];
    const b = [0, 0, 0, 0, 0, 1000, 1000, 1000, 1000, 1000, 1000];
    // 0.5 is low for b=0; the b=1000 values are normal for their shell although below the b=0 median
    expect(lowOutliersByShell(ndc, b, 3)).toEqual([4]);
  });
});

describe('indexRows', () => {
  const rows = (o: number[]) => o.map((x, i) => ({ volume: String(i), original_index: String(x) }));

  it('keeps recorded original indexes and drops the averaged baseline (-1)', () => {
    const r = indexRows(rows([-1, 1, 2, 4]), true, { nOriginal: 6 });
    expect(r.usable).toBe(true);
    expect(r.originals).toEqual([null, 1, 2, 4]);
  });

  it('refuses duplicated original indexes (merged inputs)', () => {
    const r = indexRows(rows([0, 1, 2, 0, 1, 2]), true, { nOriginal: 6 });
    expect(r.usable).toBe(false);
    expect(r.note).toMatch(/more than once/);
  });

  it('refuses the eddy 0..n-1 fallback when volumes were removed before', () => {
    expect(indexRows(rows([0, 1, 2, 3]), true, { nOriginal: 6, identitySuspicious: true }).usable).toBe(false);
    expect(indexRows(rows([0, 1, 2, 3]), true, { nOriginal: null, identitySuspicious: true }).usable).toBe(false);
    expect(indexRows(rows([0, 1, 2, 3]), true, { nOriginal: 4, identitySuspicious: true }).usable).toBe(true);
    // other tables record the original index from the gradients: identity is trusted
    expect(indexRows(rows([0, 1, 2, 3]), true, { nOriginal: 6 }).usable).toBe(true);
  });

  it('refuses indexes beyond the input', () => {
    expect(indexRows(rows([0, 1, 7]), true, { nOriginal: 6 }).usable).toBe(false);
  });

  it('accepts a table without original_index only when it covers the whole input', () => {
    expect(indexRows(rows([0, 1, 2]), false, { nOriginal: 3 }).usable).toBe(true);
    expect(indexRows(rows([0, 1, 2]), false, { nOriginal: 4 }).usable).toBe(false);
  });
});

describe('result_history / targets / paths', () => {
  it('reads the inputs and the module exclusions, without BASELINE_Average', () => {
    const h = {
      '/in/a.nrrd': [{ output: { image_path: '/in/a.nrrd' } },
        { module_name: 'BASELINE_Average', output: { excluded_gradients_original_indexes: [0, 7] } },
        { module_name: 'INTERLACE_Check', output: { excluded_gradients_original_indexes: [3] } },
        { module_name: 'SLICE_Check', output: { excluded_gradients_original_indexes: [5, 3] } }],
    };
    const r = parseResultHistory(h);
    expect(r.inputs).toEqual(['/in/a.nrrd']);
    expect(r.exclusions).toEqual([{ module: 'INTERLACE_Check', originals: [3] }, { module: 'SLICE_Check', originals: [5, 3] }]);
  });

  it('maps a pipeline output through output_gradients.yml', () => {
    const g = [{ original_index: -1 }, { original_index: 1 }, { original_index: 3 }];
    expect(targetFromGradients(g, 3, 'x')?.originals).toEqual([null, 1, 3]);
    expect(targetFromGradients(g, 4, 'x')).toBeNull();
    expect(targetFromGradients([{ original_index: 1 }, { original_index: 1 }], 2, 'x')).toBeNull();
  });

  it('knows where the gradients of an output image and the run folder can be', () => {
    expect(gradientFileCandidates('/o/run/sub1_QCed.nii.gz')).toEqual(['/o/run/sub1/output_gradients.yml', '/o/run/output_gradients.yml']);
    expect(gradientFileCandidates('/o/run/sub1/03_DWI_Denoise/x.nrrd')).toEqual(['/o/run/sub1/03_DWI_Denoise/output_gradients.yml']);
    expect(runRootCandidates('/o/run/sub1/03_DWI_Denoise/x.nrrd')).toEqual(['/o/run/sub1/03_DWI_Denoise', '/o/run/sub1', '/o/run']);
  });
});

describe('rules', () => {
  const motion = table(`
    volume original_index bval framewise_displacement outlier_slices
    0 0 0 0.0 0
    1 1 1000 0.2 0
    2 2 1000 2.5 0
    3 3 1000 0.3 5
  `);
  const run = emptyRun({ motion: { path: 'm.tsv', table: motion, preview: false, duplicates: 0 }, nOriginal: 4 });

  it('flags FD above the threshold and eddy outlier slices, with the values', () => {
    const r = motionFlags(run, DEFAULT_RULES);
    expect(r.status.state).toBe('used');
    expect(r.flags.map((f) => [f.original, f.reason.rule])).toEqual([[2, 'fd'], [3, 'outlier_slices']]);
    expect(r.flags[0].reason.text).toBe('FD 2.5 mm > 1 mm');
  });

  it('follows the adjustable thresholds and toggles', () => {
    const rules: ExclusionRules = { ...DEFAULT_RULES, fdMax: 0.25, outlierSlicesEnabled: false };
    expect(motionFlags(run, rules).flags.map((f) => f.original)).toEqual([2, 3]);
    expect(motionFlags(run, rules).flags.every((f) => f.reason.rule === 'fd')).toBe(true);
    expect(motionFlags(run, { ...rules, fdEnabled: false }).status.state).toBe('disabled');
  });

  it('falls back to the default for emptied thresholds', () => {
    const r = sanitizeRules({ ...DEFAULT_RULES, fdMax: '' as unknown as number, ndcMadLimit: 2 });
    expect(r.fdMax).toBe(DEFAULT_RULES.fdMax);
    expect(r.ndcMadLimit).toBe(2);
  });

  it('suggests nothing when the loaded image can\'t be mapped', () => {
    const r = suggestVolumes(run, { originals: [], usable: false, how: 'none', note: '' }, DEFAULT_RULES);
    expect(r.suggestions).toEqual([]);
    expect(r.sources.find((s) => s.id === 'eddy_motion')?.flagged).toBe(2);
  });

  it('marks the eddy table unusable when its indexes are the 0..n-1 fallback after a removal', () => {
    const fallback = table(`
      volume original_index bval framewise_displacement outlier_slices
      0 0 0 0.0 0
      1 1 1000 3.0 0
      2 2 1000 0.1 0
    `);
    const r = suggestVolumes(emptyRun({ motion: { path: 'm', table: fallback, preview: false, duplicates: 0 }, nOriginal: 4 }),
      identityTarget(4, 'input', ''), DEFAULT_RULES);
    expect(r.suggestions).toEqual([]);
    expect(r.sources[0].state).toBe('unusable');
    expect(r.sources[0].note).toMatch(/after volumes were removed/);
  });
});

describe('fixture run (SLICE_Check removed original volume 9 before eddy)', () => {
  it('loads the QC files of the run', async () => {
    const run = await loadRunQc(ROOT, io);
    expect(run.motion?.path).toBe(`${ROOT}/dwi_EDDY_motion.tsv`);
    expect(run.ndc?.path).toBe(`${ROOT}/dwi_IMAGE_ndc.tsv`);
    expect(run.fit?.path).toBe(`${ROOT}/dwi_DTI_fit.tsv`);
    expect(run.inputs).toEqual(['/data/input/dwi.nrrd']);
    expect(run.moduleExclusions).toEqual([{ module: 'SLICE_Check', originals: [9] }]);
    expect(run.nOriginal).toBe(14);
  });

  it('suggests volumes of the run input with their reasons', async () => {
    const run = await loadRunQc(ROOT, io);
    const target = await resolveTarget('/data/input/dwi.nrrd', 14, run, io);
    expect(target.how).toBe('input');
    const r = suggestVolumes(run, target, DEFAULT_RULES);
    expect(r.suggestions.map((s) => s.index)).toEqual([2, 4, 5, 6, 9, 11]);
    const nine = r.suggestions.find((s) => s.index === 9)!;
    expect(nine.reasons.map((x) => x.rule).sort()).toEqual(['SLICE_Check', 'bad_slices', 'ndc_mad']);
    expect(nine.reasons.find((x) => x.rule === 'ndc_mad')?.text).toBe('NDC 0.42 (raw, neighbor: original volume 2): > 3 MADs below the shell median');
    // 2 is flagged only because its neighbor is the bad volume 9: the reason names it
    expect(r.suggestions.find((s) => s.index === 2)?.reasons.map((x) => x.text)).toEqual(['NDC 0.7 (raw, neighbor: original volume 9): > 3 MADs below the shell median']);
    expect(r.suggestions.find((s) => s.index === 6)?.reasons.map((x) => x.rule)).toEqual(['fit_r2_mad']);
    expect(r.sources.every((s) => s.state === 'used')).toBe(true);
  });

  it('maps onto the QCed output through output_gradients.yml (volume 9 is no longer in it)', async () => {
    const run = await loadRunQc(ROOT, io);
    const target = await resolveTarget(`${ROOT}/dwi_QCed.nrrd`, 13, run, io);
    expect(target.how).toBe('output_gradients');
    const r = suggestVolumes(run, target, DEFAULT_RULES);
    expect(r.suggestions.map((s) => [s.index, s.original])).toEqual([[2, 2], [4, 4], [5, 5], [6, 6], [10, 11]]);
    expect(r.notInImage).toEqual([9]);
  });

  it('uses the preprocessed NDC stage when asked', async () => {
    const run = await loadRunQc(ROOT, io);
    const target = await resolveTarget('/data/input/dwi.nrrd', 14, run, io);
    const r = suggestVolumes(run, target, { ...DEFAULT_RULES, ndcStage: 'preprocessed', fdEnabled: false,
      outlierSlicesEnabled: false, fitEnabled: false, moduleExclusionsEnabled: false });
    // the preprocessed image has no volume 9 and no low NDC
    expect(r.suggestions).toEqual([]);
  });

  it('names the NDC neighbor by its original index in the preprocessed stage (volumes renumbered after the removal)', async () => {
    const run = await loadRunQc(ROOT, io);
    const target = await resolveTarget('/data/input/dwi.nrrd', 14, run, io);
    const r = suggestVolumes(run, target, { ...DEFAULT_RULES, ndcStage: 'preprocessed', ndcEnabled: false, ndcMinEnabled: true,
      ndcMin: 0.845, badSlicesEnabled: false, fdEnabled: false, outlierSlicesEnabled: false, fitEnabled: false, moduleExclusionsEnabled: false });
    // preprocessed volume 10 is original 11, its neighbor (volume 9) original 10
    expect(r.suggestions.find((s) => s.original === 11)?.reasons[0].text).toBe('NDC 0.84 (preprocessed, neighbor: original volume 10) < 0.845');
  });

  it('assumes an image of another path with the input\'s volume count, and refuses other counts', async () => {
    const run = await loadRunQc(ROOT, io);
    expect((await resolveTarget('/elsewhere/copy.nrrd', 14, run, io)).how).toBe('assumed');
    const t = await resolveTarget('/elsewhere/other.nrrd', 20, run, io);
    expect(t.usable).toBe(false);
    expect(suggestVolumes(run, t, DEFAULT_RULES).suggestions).toEqual([]);
  });
});

// Format of a real dmriprep 0.9.19 run (eddy --repol, INTERLACE_Check, MANUAL_Exclude, DTI_Estimate, QC_Report): one b=0
// volume (alone in its shell: no neighbor, empty ndc), b-values jittered around the shell (799/800/801).
describe('real run format', () => {
  const ndc = table(`
    stage volume original_index bval neighbor ndc bad_slices
    raw 0 0 0 - - 0
    raw 1 1 800 4 0.77 0
    raw 2 2 799 3 0.87 0
    raw 3 3 801 2 0.87 0
    raw 4 4 800 1 0.77 0
    raw 5 5 800 6 0.49 0
    raw 6 6 800 5 0.49 0
    raw 7 7 800 8 0.85 0
    raw 8 8 801 7 0.85 0
    raw 9 9 800 10 0.83 0
    raw 10 10 799 9 0.83 0
  `);
  // the empty neighbor / ndc cells of the b=0 row ('-' above)
  ndc.rows[0].neighbor = '';
  ndc.rows[0].ndc = '';
  const run = emptyRun({ ndc: { path: 'n.tsv', table: ndc, preview: false, duplicates: 0 }, historyFound: true,
    inputs: ['/in/dwi.nrrd'], moduleExclusions: [{ module: 'MANUAL_Exclude', originals: [9] }], nOriginal: 11 });

  it('skips the b=0 alone in its shell and groups the jittered b-values into one shell', () => {
    const r = suggestVolumes(run, identityTarget(11, 'input', ''), DEFAULT_RULES);
    expect(r.sources.find((s) => s.id === 'image_ndc')?.state).toBe('used');
    // a mutual-neighbor pair has the same NDC: both are flagged, each naming the other
    expect(r.suggestions.filter((s) => s.reasons.some((x) => x.rule === 'ndc_mad')).map((s) => [s.original, s.reasons[0].text])).toEqual([
      [5, 'NDC 0.49 (raw, neighbor: original volume 6): > 3 MADs below the shell median'],
      [6, 'NDC 0.49 (raw, neighbor: original volume 5): > 3 MADs below the shell median'],
    ]);
  });

  it('gives a volume excluded only by a module of the run its b-value from the QC tables', () => {
    const r = suggestVolumes(run, identityTarget(11, 'input', ''), DEFAULT_RULES);
    const nine = r.suggestions.find((s) => s.original === 9)!;
    expect(nine.reasons.map((x) => x.rule)).toEqual(['MANUAL_Exclude']);
    expect(nine.bval).toBe(800);
  });
});
