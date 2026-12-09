// Suggestions of DWI volumes to exclude (Volume Selector), from the QC files of a dmriprep run.
// The rules are pure functions (no Vue); loadRunQc / resolveTarget read the run folder through injectable readers.
//
// Backend writers (dtiplayground/dmri/preprocessing):
//   EDDY_motion.tsv  (EDDYMOTION_Correct.motionQC -> qc_metrics.eddy_motion): volume, original_index, bval, trans_*,
//                    rot_*, framewise_displacement (mm, vs the previous volume), rms_*, outlier_slices (eddy --repol)
//   IMAGE_ndc.tsv    (QC_Report.imageQC): stage (raw | preprocessed), volume, original_index, bval, neighbor, ndc,
//                    bad_slices
//   DTI_fit.tsv      (DTI_Estimate.fitQC): volume, original_index, bval, fit_r2, fit_corr, poor_fit_slices
//   result_history.yml (common/pipeline.py): {<input path>: [{output: {image_path}}, <module result>...]}, each module
//                    result with output.excluded_gradients_original_indexes (SLICE_Check, INTERLACE_Check, ...)
//   <out>/<base>/output_gradients.yml, NN_<MODULE>/output_gradients.yml (DWI.dumpGradients): original_index of each
//                    volume of the QCed / module output image
//
// Indexes: original_index is the 0-based volume of the input image of the pipeline (DWI loading numbers the volumes
// from 0, later modules keep the number; an averaged baseline of BASELINE_Average gets -1). MANUAL_Exclude's
// gradientsToExclude is in the same original indexes of ITS input, i.e. the 0-based volumes of the image loaded in the
// Volume Selector. A suggestion is therefore made in original indexes and then mapped onto the loaded image.
import { Table, toNumber } from 'src/utils/table';
import { madOutliers, Num } from 'src/qc/parsers';
import { discoverQc, Lister } from 'src/qc/discovery';
import { readTableLimited, LimitedTable } from 'src/qc/load';
import { fileSize, readYaml, listDirOrEmpty } from 'src/api/files';

// ---------------------------------------------------------------- rules

export interface ExclusionRules {
  fdEnabled: boolean;
  fdMax: number; // mm
  outlierSlicesEnabled: boolean;
  outlierSlicesMin: number;
  ndcStage: 'raw' | 'preprocessed';
  ndcEnabled: boolean;
  ndcMadLimit: number; // scaled MADs below the median of the shell
  ndcMinEnabled: boolean;
  ndcMin: number; // absolute lower bound
  badSlicesEnabled: boolean;
  badSlicesMin: number;
  fitEnabled: boolean;
  fitMadLimit: number;
  poorFitSlicesEnabled: boolean;
  poorFitSlicesMin: number;
  moduleExclusionsEnabled: boolean;
}

export const DEFAULT_RULES: ExclusionRules = {
  fdEnabled: true,
  fdMax: 1.0,
  outlierSlicesEnabled: true,
  outlierSlicesMin: 3,
  ndcStage: 'raw',
  ndcEnabled: true,
  ndcMadLimit: 3,
  ndcMinEnabled: false,
  ndcMin: 0.5,
  badSlicesEnabled: true,
  badSlicesMin: 2,
  fitEnabled: true,
  fitMadLimit: 3,
  poorFitSlicesEnabled: false,
  poorFitSlicesMin: 3,
  moduleExclusionsEnabled: true,
};

// Rules with every threshold a finite number (an emptied input field gives '' or null): the default instead.
export function sanitizeRules(rules: ExclusionRules): ExclusionRules {
  const out = { ...rules } as Record<string, unknown>;
  for (const [k, v] of Object.entries(DEFAULT_RULES)) {
    if (typeof v === 'number') {
      const x = typeof out[k] === 'number' ? out[k] as number : NaN;
      out[k] = Number.isFinite(x) ? x : v;
    } else if (typeof out[k] !== typeof v) {
      out[k] = v;
    }
  }
  return out as unknown as ExclusionRules;
}

export type SourceId = 'eddy_motion' | 'image_ndc' | 'fit' | 'modules';

export const SOURCE_LABELS: Record<SourceId, string> = {
  eddy_motion: 'Eddy motion (EDDY_motion.tsv)',
  image_ndc: 'Neighboring DWI correlation (IMAGE_ndc.tsv)',
  fit: 'Tensor fit (DTI_fit.tsv)',
  modules: 'Volumes excluded by QC modules of the run (result_history.yml)',
};

export interface Reason {
  source: SourceId;
  rule: string; // short rule id, e.g. 'fd'
  text: string; // e.g. 'FD 1.84 mm > 1 mm'
}

export interface Suggestion {
  index: number; // 0-based volume of the loaded image (what gradientsToExclude takes)
  original: number; // original index in the run
  bval: Num;
  reasons: Reason[];
}

export interface SourceStatus {
  id: SourceId;
  label: string;
  path?: string;
  state: 'used' | 'missing' | 'unusable' | 'disabled';
  note?: string;
  flagged: number; // volumes flagged (before mapping onto the loaded image)
}

// ---------------------------------------------------------------- shells (qc_metrics.shells / shell_of)

export function shells(bvals: number[], b0Threshold = 50, bRange = 50): number[] {
  const values = bvals.filter((b) => b > b0Threshold).sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const b of values) {
    const last = groups[groups.length - 1];
    if (last && b - last[last.length - 1] <= bRange) last.push(b);
    else groups.push([b]);
  }
  return groups.map((g) => Math.round(g.reduce((a, b) => a + b, 0) / g.length));
}

export function shellOf(bvals: number[], shellValues: number[], b0Threshold = 50): number[] {
  return bvals.map((b) => {
    if (b <= b0Threshold || !shellValues.length) return 0;
    return shellValues.reduce((best, s) => (Math.abs(s - b) < Math.abs(best - b) ? s : best), shellValues[0]);
  });
}

// Indexes (into values) more than *limit* scaled MADs below the median of their shell.
export function lowOutliersByShell(values: Num[], bvals: Num[], limit: number): number[] {
  const b = bvals.map((x) => x ?? 0);
  const ids = shellOf(b, shells(b));
  const out: number[] = [];
  for (const s of Array.from(new Set(ids))) {
    const members = ids.map((id, i) => (id === s ? i : -1)).filter((i) => i >= 0);
    madOutliers(members.map((i) => values[i]), -1, limit).forEach((k) => out.push(members[k]));
  }
  return out.sort((x, y) => x - y);
}

// ---------------------------------------------------------------- index checks

export interface IndexedRows {
  rows: Record<string, string>[];
  originals: (number | null)[]; // null: no original volume (averaged baseline)
  usable: boolean;
  note?: string;
}

export interface IndexOptions {
  nOriginal?: number | null; // volumes of the run input, when known
  // eddy_motion falls back to 0..n-1 when it can't match the volumes (qc_metrics.eddy_motion): an identity numbering
  // of fewer volumes than the input can't be trusted there
  identitySuspicious?: boolean;
}

export function indexRows(rows: Record<string, string>[], hasOriginalColumn: boolean, opts: IndexOptions = {}): IndexedRows {
  const n = opts.nOriginal ?? null;
  const volume = rows.map((r, i) => toNumber(r.volume) ?? i);
  if (!hasOriginalColumn) {
    if (n !== null && rows.length === n) return { rows, originals: volume, usable: true, note: 'No original_index column: the volumes are numbered as in the input (same count).' };
    return { rows, originals: volume.map(() => null), usable: false,
      note: `No original_index column and ${rows.length} volume(s)${n !== null ? ` instead of the ${n} of the run input` : ''}: the volumes can't be matched to the input.` };
  }
  const originals = rows.map((r) => {
    const v = toNumber(r.original_index);
    return v === null || v < 0 ? null : v;
  });
  const bad = rows.some((r) => { const v = toNumber(r.original_index); return v === null || (v < 0 && v !== -1) || !Number.isInteger(v); });
  if (bad) return { rows, originals, usable: false, note: 'Invalid original_index values.' };
  const present = originals.filter((v) => v !== null) as number[];
  if (new Set(present).size !== present.length) {
    return { rows, originals, usable: false,
      note: 'The same original index appears more than once (several input images were merged): the volumes can\'t be told apart.' };
  }
  if (n !== null && present.some((v) => v >= n)) {
    return { rows, originals, usable: false, note: `Original indexes beyond the ${n} volumes of the run input.` };
  }
  if (opts.identitySuspicious && rows.length > 1 && originals.every((v, i) => v === volume[i])) {
    if (n === null) {
      return { rows, originals, usable: false,
        note: 'Numbered 0..n-1 and the number of volumes of the run input is unknown: can\'t tell whether volumes were removed before this step.' };
    }
    if (rows.length < n) {
      return { rows, originals, usable: false,
        note: `Numbered 0..${rows.length - 1} but the run input has ${n} volumes: QC was computed after volumes were removed and the original indexes were not recorded.` };
    }
  }
  return { rows, originals, usable: true };
}

// ---------------------------------------------------------------- target (the loaded image)

export interface VolumeTarget {
  originals: (number | null)[]; // original index of each volume of the loaded image (null: none, e.g. averaged b0)
  usable: boolean;
  how: 'input' | 'output_gradients' | 'assumed' | 'none';
  note: string;
}

export function identityTarget(n: number, how: VolumeTarget['how'], note: string): VolumeTarget {
  return { originals: Array.from({ length: n }, (_, i) => i), usable: true, how, note };
}

// output_gradients.yml (DWI.dumpGradients): a list of {index, original_index, ...}
export function targetFromGradients(gradients: unknown, nVolumes: number, path: string): VolumeTarget | null {
  if (!Array.isArray(gradients) || gradients.length !== nVolumes) return null;
  const originals = gradients.map((g: any) => {
    const v = toNumber(g?.original_index);
    return v === null || v < 0 ? null : v;
  });
  const present = originals.filter((v) => v !== null);
  if (new Set(present).size !== present.length) return null;
  return { originals, usable: true, how: 'output_gradients',
    note: `The loaded image is an output of the run: its volumes are matched by their original index (${path}).` };
}

// ---------------------------------------------------------------- paths

export function normalizePath(p: string): string {
  return (p || '').replace(/\/{2,}/g, '/').replace(/\/+$/, '').replace(/\/\.\//g, '/');
}

export function dirName(p: string): string {
  const s = normalizePath(p);
  const i = s.lastIndexOf('/');
  return i > 0 ? s.slice(0, i) : '/';
}

function baseName(p: string): string {
  return normalizePath(p).split('/').pop() || '';
}

// Folders that may be the run output folder of an image (the image's folder and up to two parents:
// <out>/<base>_QCed.nrrd, <out>/<base>/NN_<MODULE>/<image>).
export function runRootCandidates(imagePath: string): string[] {
  const out: string[] = [];
  let d = dirName(imagePath);
  for (let i = 0; i < 3 && d && d !== '/'; i += 1) {
    out.push(d);
    d = dirName(d);
  }
  return out;
}

// output_gradients.yml that describes the volumes of an image written by the pipeline:
// <out>/<base>_QCed.<ext> -> <out>/<base>/output_gradients.yml; a module output -> <its folder>/output_gradients.yml
export function gradientFileCandidates(imagePath: string): string[] {
  const dir = dirName(imagePath);
  const name = baseName(imagePath);
  const out: string[] = [];
  const m = /^(.+)_QCed\.(nrrd|nhdr|nii\.gz|nii)$/i.exec(name);
  if (m) out.push(`${dir}/${m[1]}/output_gradients.yml`);
  out.push(`${dir}/output_gradients.yml`);
  return out;
}

// ---------------------------------------------------------------- run QC

export interface ModuleExclusion { module: string; originals: number[] }

export interface QcTable { path: string; table: Table; preview: boolean; duplicates: number }

export interface RunQc {
  root: string;
  motion: QcTable | null;
  ndc: QcTable | null;
  fit: QcTable | null;
  historyFound: boolean;
  inputs: string[]; // input images of the run (result_history.yml)
  moduleExclusions: ModuleExclusion[];
  nOriginal: number | null; // volumes of the run input (QC_report.csv, raw NDC stage), when known
  notes: string[];
}

// result_history.yml -> inputs and the volumes excluded by the modules (except BASELINE_Average, which only removes
// the baselines it averages).
export function parseResultHistory(history: unknown): { inputs: string[]; exclusions: ModuleExclusion[] } {
  const inputs: string[] = [];
  const exclusions: ModuleExclusion[] = [];
  if (!history || typeof history !== 'object') return { inputs, exclusions };
  for (const list of Object.values(history as Record<string, any>)) {
    if (!Array.isArray(list)) continue;
    const first = list[0];
    if (first && !first.module_name && typeof first.output?.image_path === 'string') inputs.push(normalizePath(first.output.image_path));
    for (const r of list) {
      const name = r?.module_name;
      const ex = r?.output?.excluded_gradients_original_indexes;
      if (!name || name === 'BASELINE_Average' || !Array.isArray(ex) || !ex.length) continue;
      const originals = ex.map((x: unknown) => toNumber(x)).filter((x: Num) => x !== null && x >= 0) as number[];
      const prev = exclusions.find((e) => e.module === name);
      if (prev) originals.forEach((o) => { if (!prev.originals.includes(o)) prev.originals.push(o); });
      else if (originals.length) exclusions.push({ module: name, originals });
    }
  }
  return { inputs, exclusions };
}

export interface RunReaders {
  lister?: Lister;
  readTable?: (path: string) => Promise<LimitedTable>;
  readYaml?: (path: string) => Promise<unknown>;
  fileSize?: (path: string) => Promise<number | null>;
}

const MAX_YAML_BYTES = 20 * 1024 * 1024;

async function readYamlLimited(path: string, r: Required<RunReaders>): Promise<unknown | undefined> {
  const size = await r.fileSize(path);
  if (size === null || size > MAX_YAML_BYTES) return undefined;
  try { return await r.readYaml(path); } catch (e) { return undefined; }
}

function readers(r: RunReaders): Required<RunReaders> {
  return {
    lister: r.lister ?? listDirOrEmpty,
    readTable: r.readTable ?? ((p: string) => readTableLimited(p)),
    readYaml: r.readYaml ?? ((p: string) => readYaml(p)),
    fileSize: r.fileSize ?? fileSize,
  };
}

export async function loadRunQc(root: string, io: RunReaders = {}): Promise<RunQc> {
  const r = readers(io);
  const rootPath = normalizePath(root) || '/';
  const found = await discoverQc(rootPath, { lister: r.lister, maxDepth: 3 });
  const notes: string[] = [];
  if (!found.rootExists) notes.push(`${rootPath} is empty or can't be listed.`);
  const pick = async (role: string): Promise<QcTable | null> => {
    const all = found.artifacts.filter((a) => a.role === role);
    if (!all.length) return null;
    // the output-root copy first (finalizeArtifacts already dropped module originals that have one)
    const a = all.find((x) => x.source === 'root') ?? all[0];
    try {
      const t = await r.readTable(a.path);
      return { path: a.path, table: t.table, preview: t.preview, duplicates: all.length - 1 };
    } catch (e) {
      notes.push(`${a.path} could not be read.`);
      return null;
    }
  };
  const [motion, ndc, fit] = [await pick('eddy_motion'), await pick('image_ndc'), await pick('fit')];
  const historyPath = `${rootPath}/result_history.yml`;
  const history = await readYamlLimited(historyPath, r);
  const parsed = parseResultHistory(history);
  let nOriginal: number | null = null;
  const report = found.artifacts.find((a) => a.role === 'qc_report_csv');
  if (report) {
    try {
      const t = await r.readTable(report.path);
      nOriginal = toNumber(t.table.rows[0]?.original_number_of_gradients);
    } catch (e) { /* optional */ }
  }
  if (nOriginal === null && ndc && parsed.inputs.length <= 1) {
    const raw = ndc.table.rows.filter((row) => row.stage === 'raw');
    if (raw.length) nOriginal = raw.length;
  }
  return { root: rootPath, motion, ndc, fit, historyFound: history !== undefined, inputs: parsed.inputs,
    moduleExclusions: parsed.exclusions, nOriginal, notes };
}

// How the volumes of the loaded image (imagePath, nVolumes) relate to the original indexes of the run.
export async function resolveTarget(imagePath: string, nVolumes: number, run: RunQc, io: RunReaders = {}): Promise<VolumeTarget> {
  const r = readers(io);
  const path = normalizePath(imagePath);
  if (run.inputs.includes(path)) {
    if (run.inputs.length > 1) {
      return { originals: [], usable: false, how: 'none',
        note: 'The loaded image is one of several inputs of the run: the original indexes of the merged image can\'t be matched to it.' };
    }
    if (run.nOriginal !== null && run.nOriginal !== nVolumes) {
      return { originals: [], usable: false, how: 'none',
        note: `The loaded image is the run input, but the run reports ${run.nOriginal} input volumes and the image has ${nVolumes}.` };
    }
    return identityTarget(nVolumes, 'input', 'The loaded image is the input of the run: original index = volume index.');
  }
  if (path.startsWith(run.root + '/')) {
    for (const g of gradientFileCandidates(path)) {
      const t = targetFromGradients(await readYamlLimited(g, r), nVolumes, g);
      if (t) return t;
    }
  }
  if (run.inputs.length <= 1 && run.nOriginal !== null && run.nOriginal === nVolumes) {
    return identityTarget(nVolumes, 'assumed',
      `Assumed to be the input of the run (same number of volumes, ${nVolumes})${run.inputs.length ? `; the run input was ${run.inputs[0]}` : ''}. Check that this is the same image.`);
  }
  return { originals: [], usable: false, how: 'none',
    note: `The loaded image (${nVolumes} volumes) can't be matched to the volumes of this run` +
      (run.nOriginal !== null ? ` (${run.nOriginal} input volumes)` : '') + '. Load the run input, or its QCed output.' };
}

// ---------------------------------------------------------------- suggestions

function fmt(x: number, digits = 3): string {
  return String(Number(x.toFixed(digits)));
}

interface Flag { original: number; bval: Num; reason: Reason }

function tableFlags(id: SourceId, qt: QcTable | null, run: RunQc, enabled: boolean,
  evaluate: (ix: IndexedRows) => { rowIndex: number; reason: Reason }[], opts: IndexOptions = {},
  rowsOf: (t: Table) => Record<string, string>[] = (t) => t.rows): { status: SourceStatus; flags: Flag[] } {
  const status: SourceStatus = { id, label: SOURCE_LABELS[id], path: qt?.path, state: 'used', flagged: 0 };
  if (!qt) return { status: { ...status, state: 'missing', note: 'Not found in this folder.' }, flags: [] };
  if (!enabled) return { status: { ...status, state: 'disabled' }, flags: [] };
  if (qt.preview) return { status: { ...status, state: 'unusable', note: 'Only the start of the file could be read.' }, flags: [] };
  if (qt.duplicates > 0) {
    return { status: { ...status, state: 'unusable', note: `${qt.duplicates + 1} such files in this folder (several runs?): choose the output folder of one run.` }, flags: [] };
  }
  const rows = rowsOf(qt.table);
  if (!rows.length) return { status: { ...status, state: 'unusable', note: 'No rows.' }, flags: [] };
  const ix = indexRows(rows, qt.table.columns.includes('original_index'), { nOriginal: run.nOriginal, ...opts });
  if (!ix.usable) return { status: { ...status, state: 'unusable', note: ix.note }, flags: [] };
  const flags: Flag[] = [];
  let unmappable = 0;
  for (const f of evaluate(ix)) {
    const o = ix.originals[f.rowIndex];
    if (o === null) { unmappable += 1; continue; }
    flags.push({ original: o, bval: toNumber(rows[f.rowIndex].bval), reason: f.reason });
  }
  const notes = [ix.note, unmappable ? `${unmappable} flagged volume(s) are averaged baselines (no original volume).` : ''].filter(Boolean);
  return { status: { ...status, flagged: new Set(flags.map((f) => f.original)).size, note: notes.join(' ') || undefined }, flags };
}

export function motionFlags(run: RunQc, rules: ExclusionRules) {
  return tableFlags('eddy_motion', run.motion, run, rules.fdEnabled || rules.outlierSlicesEnabled, (ix) => {
    const out: { rowIndex: number; reason: Reason }[] = [];
    ix.rows.forEach((row, i) => {
      const fd = toNumber(row.framewise_displacement);
      // the first volume has FD 0 by definition
      if (rules.fdEnabled && i > 0 && fd !== null && fd > rules.fdMax) {
        out.push({ rowIndex: i, reason: { source: 'eddy_motion', rule: 'fd', text: `FD ${fmt(fd)} mm > ${rules.fdMax} mm` } });
      }
      const os = toNumber(row.outlier_slices);
      if (rules.outlierSlicesEnabled && os !== null && os >= rules.outlierSlicesMin) {
        out.push({ rowIndex: i, reason: { source: 'eddy_motion', rule: 'outlier_slices', text: `${os} eddy outlier slice(s) ≥ ${rules.outlierSlicesMin}` } });
      }
    });
    return out;
  }, { identitySuspicious: true });
}

export function ndcFlags(run: RunQc, rules: ExclusionRules) {
  const stage = rules.ndcStage;
  const res = tableFlags('image_ndc', run.ndc, run, rules.ndcEnabled || rules.ndcMinEnabled || rules.badSlicesEnabled, (ix) => {
    const out: { rowIndex: number; reason: Reason }[] = [];
    // a volume alone in its shell (e.g. a single b=0) has no neighbor and an empty ndc
    const ndc = ix.rows.map((row) => toNumber(row.ndc));
    const bvals = ix.rows.map((row) => toNumber(row.bval));
    // NDC is the correlation with one neighbor (its 'neighbor' column: a volume of the same stage), so a bad volume
    // also lowers the NDC of its neighbor: name the neighbor by its original index to tell the two apart
    const originalOfVolume = new Map<number, number | null>();
    ix.rows.forEach((row, i) => { const v = toNumber(row.volume); if (v !== null) originalOfVolume.set(v, ix.originals[i]); });
    const stageOf = (i: number) => {
      const nb = toNumber(ix.rows[i].neighbor);
      const o = nb === null ? undefined : originalOfVolume.get(nb);
      return o === undefined || o === null ? stage : `${stage}, neighbor: original volume ${o}`;
    };
    if (rules.ndcEnabled) {
      lowOutliersByShell(ndc, bvals, rules.ndcMadLimit).forEach((i) => out.push({ rowIndex: i,
        reason: { source: 'image_ndc', rule: 'ndc_mad', text: `NDC ${fmt(ndc[i] as number)} (${stageOf(i)}): > ${rules.ndcMadLimit} MADs below the shell median` } }));
    }
    ix.rows.forEach((row, i) => {
      const v = ndc[i];
      if (rules.ndcMinEnabled && v !== null && v < rules.ndcMin) {
        out.push({ rowIndex: i, reason: { source: 'image_ndc', rule: 'ndc_min', text: `NDC ${fmt(v)} (${stageOf(i)}) < ${rules.ndcMin}` } });
      }
      const bad = toNumber(row.bad_slices);
      if (rules.badSlicesEnabled && bad !== null && bad >= rules.badSlicesMin) {
        out.push({ rowIndex: i, reason: { source: 'image_ndc', rule: 'bad_slices', text: `${bad} bad slice(s) (${stage}) ≥ ${rules.badSlicesMin}` } });
      }
    });
    return out;
  }, {}, (t) => {
    const hasStage = t.columns.includes('stage');
    return hasStage ? t.rows.filter((row) => row.stage === stage) : t.rows;
  });
  if (res.status.state === 'used' && stage === 'raw' && run.inputs.length > 1) {
    return { status: { ...res.status, state: 'unusable' as const, flagged: 0,
      note: 'The run has several inputs: the raw stage is only the largest of them. Use the preprocessed stage.' }, flags: [] };
  }
  if (res.status.state === 'unusable' && res.status.note === 'No rows.') res.status.note = `No rows of the ${stage} stage.`;
  return res;
}

export function fitFlags(run: RunQc, rules: ExclusionRules) {
  return tableFlags('fit', run.fit, run, rules.fitEnabled || rules.poorFitSlicesEnabled, (ix) => {
    const out: { rowIndex: number; reason: Reason }[] = [];
    const r2 = ix.rows.map((row) => toNumber(row.fit_r2));
    if (rules.fitEnabled) {
      lowOutliersByShell(r2, ix.rows.map((row) => toNumber(row.bval)), rules.fitMadLimit).forEach((i) => out.push({ rowIndex: i,
        reason: { source: 'fit', rule: 'fit_r2_mad', text: `Fit R² ${fmt(r2[i] as number)}: > ${rules.fitMadLimit} MADs below the shell median` } }));
    }
    if (rules.poorFitSlicesEnabled) {
      ix.rows.forEach((row, i) => {
        const p = toNumber(row.poor_fit_slices);
        if (p !== null && p >= rules.poorFitSlicesMin) {
          out.push({ rowIndex: i, reason: { source: 'fit', rule: 'poor_fit_slices', text: `${p} poorly fitted slice(s) ≥ ${rules.poorFitSlicesMin}` } });
        }
      });
    }
    return out;
  });
}

export function moduleFlags(run: RunQc, rules: ExclusionRules): { status: SourceStatus; flags: Flag[] } {
  const status: SourceStatus = { id: 'modules', label: SOURCE_LABELS.modules, path: `${run.root}/result_history.yml`, state: 'used', flagged: 0 };
  if (!run.historyFound) return { status: { ...status, state: 'missing', note: 'No result_history.yml in this folder.' }, flags: [] };
  if (!rules.moduleExclusionsEnabled) return { status: { ...status, state: 'disabled' }, flags: [] };
  if (run.inputs.length > 1) {
    return { status: { ...status, state: 'unusable', note: 'The run has several inputs: their original indexes overlap.' }, flags: [] };
  }
  const n = run.nOriginal;
  const flags: Flag[] = [];
  for (const m of run.moduleExclusions) {
    for (const o of m.originals) {
      if (n !== null && o >= n) continue;
      flags.push({ original: o, bval: null, reason: { source: 'modules', rule: m.module, text: `Excluded by ${m.module} in that run` } });
    }
  }
  return { status: { ...status, flagged: new Set(flags.map((f) => f.original)).size }, flags };
}

// b-value of each original index, from the QC tables that record original_index
export function bvalsByOriginal(run: RunQc): Map<number, number> {
  const out = new Map<number, number>();
  for (const qt of [run.motion, run.fit, run.ndc]) {
    if (!qt || qt.preview || !qt.table.columns.includes('original_index')) continue;
    for (const row of qt.table.rows) {
      const o = toNumber(row.original_index);
      const b = toNumber(row.bval);
      if (o !== null && o >= 0 && b !== null && !out.has(o)) out.set(o, b);
    }
  }
  return out;
}

export interface SuggestionResult {
  suggestions: Suggestion[];
  sources: SourceStatus[];
  notInImage: number[]; // flagged original indexes that aren't volumes of the loaded image
}

// Flags of every source, merged per volume and mapped onto the loaded image.
export function suggestVolumes(qc: RunQc, target: VolumeTarget, givenRules: ExclusionRules): SuggestionResult {
  const rules = sanitizeRules(givenRules);
  // the loaded image is the run input: its volume count is the input's
  const run = qc.nOriginal === null && target.usable && target.how === 'input' ? { ...qc, nOriginal: target.originals.length } : qc;
  const parts = [motionFlags(run, rules), ndcFlags(run, rules), fitFlags(run, rules), moduleFlags(run, rules)];
  const sources = parts.map((p) => p.status);
  if (!target.usable) return { suggestions: [], sources, notInImage: [] };
  const position = new Map<number, number>();
  target.originals.forEach((o, i) => { if (o !== null) position.set(o, i); });
  const byOriginal = new Map<number, Suggestion>();
  const notInImage = new Set<number>();
  for (const f of parts.flatMap((p) => p.flags)) {
    const index = position.get(f.original);
    if (index === undefined) { notInImage.add(f.original); continue; }
    let s = byOriginal.get(f.original);
    if (!s) { s = { index, original: f.original, bval: f.bval, reasons: [] }; byOriginal.set(f.original, s); }
    if (s.bval === null) s.bval = f.bval;
    if (!s.reasons.some((x) => x.source === f.reason.source && x.rule === f.reason.rule)) s.reasons.push(f.reason);
  }
  // volumes flagged only by a module of the run: their b-value from a QC table (the raw NDC stage has every input volume)
  const missing = Array.from(byOriginal.values()).filter((s) => s.bval === null);
  if (missing.length) {
    const bvals = bvalsByOriginal(qc);
    missing.forEach((s) => { s.bval = bvals.get(s.original) ?? null; });
  }
  return {
    suggestions: Array.from(byOriginal.values()).sort((a, b) => a.index - b.index),
    sources,
    notInImage: Array.from(notInImage).sort((a, b) => a - b),
  };
}
