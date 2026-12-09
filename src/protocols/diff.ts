// Comparison of two DTIPlayground protocol files (dmriprep / dmrifiberprofile protocols.yml, batch/protocols/<id>.yml):
//   io:       execution parameters            { name: value }
//   pipeline: modules in execution order      [[module name, { options: {...}, protocol: {...} }], ...]
//   version:  version that wrote the file
// Modules are matched by name; a module that is in the pipeline several times is matched by occurrence (1st with 1st).

export type ChangeStatus = 'added' | 'removed' | 'changed' | 'unchanged';

export interface ParamDiff {
  path: string;     // e.g. "protocol.checkTimes", "options.skip", "protocol.parameterToColumnHeaderMap.Case ID"
  status: ChangeStatus;
  a?: unknown;      // value in A (absent when added)
  b?: unknown;      // value in B (absent when removed)
  typeOnly?: boolean; // same text, different type ('4' vs 4); unchanged when the comparison is loose
}

export interface ModuleDiff {
  key: string;         // name, or name#2 for the second occurrence
  name: string;
  occurrence: number;  // 1-based
  status: ChangeStatus;
  indexA: number | null; // 0-based position in the pipeline of A
  indexB: number | null;
  moved: boolean;      // in both, but not in the same order relative to the other modules
  params: ParamDiff[];
}

export interface ProtocolDiff {
  io: ParamDiff[];
  version: ParamDiff | null; // null when neither file has a version
  modules: ModuleDiff[];   // in pipeline order of B, the removed modules of A at their place
  orderChanged: boolean;
  counts: { added: number; removed: number; changed: number; unchanged: number; moved: number };
  warnings: string[];      // parts of a file that are not a protocol
}

export interface DiffOptions {
  // '4' and 4 (or 'true' and true) are equal; the backend writes numbers of the UI as strings
  loose?: boolean;
}

export interface PipelineModule { name: string; value: Record<string, unknown> }

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

// Pipeline entries of a protocol; malformed entries are reported in warnings.
export function pipelineModules(protocol: unknown, label: string, warnings: string[] = []): PipelineModule[] {
  if (!isPlainObject(protocol)) {
    warnings.push(`${label} is not a protocol (no io / pipeline)`);
    return [];
  }
  const p = protocol.pipeline;
  if (p === undefined || p === null) {
    warnings.push(`${label} has no pipeline`);
    return [];
  }
  if (!Array.isArray(p)) {
    warnings.push(`${label}: the pipeline is not a list`);
    return [];
  }
  const modules: PipelineModule[] = [];
  p.forEach((entry, i) => {
    if (Array.isArray(entry) && typeof entry[0] === 'string') {
      modules.push({ name: entry[0], value: isPlainObject(entry[1]) ? entry[1] : {} });
    } else if (typeof entry === 'string') {
      modules.push({ name: entry, value: {} });
    } else {
      warnings.push(`${label}: pipeline entry ${i + 1} is not [module name, settings]`);
    }
  });
  return modules;
}

// Nested objects flattened to dotted paths; lists and scalars are leaves. An empty object is a leaf too.
export function flatten(value: unknown, prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (isPlainObject(value) && Object.keys(value).length > 0) {
    for (const [k, v] of Object.entries(value)) {
      const path = prefix ? `${prefix}.${k}` : k;
      if (isPlainObject(v) && Object.keys(v).length > 0) Object.assign(out, flatten(v, path));
      else out[path] = v;
    }
  } else if (prefix) {
    out[prefix] = value;
  }
  return out;
}

function canonical(v: unknown): string {
  if (isPlainObject(v)) {
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  }
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  return JSON.stringify(v === undefined ? null : v);
}

function looseText(v: unknown): string | null {
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (typeof v === 'string') {
    const t = v.trim();
    if (t !== '' && !Number.isNaN(Number(t))) return String(Number(t));
    if (t === 'true' || t === 'false') return t;
  }
  return null;
}

export function sameValue(a: unknown, b: unknown): { equal: boolean; typeOnly: boolean } {
  if (canonical(a) === canonical(b)) return { equal: true, typeOnly: false };
  const la = looseText(a);
  const lb = looseText(b);
  return { equal: false, typeOnly: la !== null && la === lb };
}

export function diffParams(a: unknown, b: unknown, options: DiffOptions = {}, prefix = ''): ParamDiff[] {
  const fa = flatten(a, prefix);
  const fb = flatten(b, prefix);
  const paths = [...Object.keys(fa)];
  for (const p of Object.keys(fb)) if (!(p in fa)) paths.push(p);
  return paths.map((path): ParamDiff => {
    if (!(path in fb)) return { path, status: 'removed', a: fa[path] };
    if (!(path in fa)) return { path, status: 'added', b: fb[path] };
    const { equal, typeOnly } = sameValue(fa[path], fb[path]);
    if (equal) return { path, status: 'unchanged', a: fa[path], b: fb[path] };
    if (typeOnly) return { path, status: options.loose ? 'unchanged' : 'changed', a: fa[path], b: fb[path], typeOnly: true };
    return { path, status: 'changed', a: fa[path], b: fb[path] };
  });
}

function keyed(modules: PipelineModule[]): { key: string; occurrence: number; module: PipelineModule }[] {
  const seen: Record<string, number> = {};
  return modules.map((module) => {
    seen[module.name] = (seen[module.name] ?? 0) + 1;
    const occurrence = seen[module.name];
    return { key: occurrence > 1 ? `${module.name}#${occurrence}` : module.name, occurrence, module };
  });
}

// Longest common subsequence of two key lists (the modules that keep their relative order).
export function longestCommonSubsequence(a: string[], b: string[]): string[] {
  const m = a.length;
  const n = b.length;
  const t: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    }
  }
  const out: string[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) { out.push(a[i]); i += 1; j += 1; } else if (t[i + 1][j] >= t[i][j + 1]) i += 1; else j += 1;
  }
  return out;
}

const STATUS_OF = (params: ParamDiff[]): ChangeStatus => (params.some((p) => p.status !== 'unchanged') ? 'changed' : 'unchanged');

export function diffProtocols(a: unknown, b: unknown, options: DiffOptions = {}): ProtocolDiff {
  const warnings: string[] = [];
  const ka = keyed(pipelineModules(a, 'A', warnings));
  const kb = keyed(pipelineModules(b, 'B', warnings));
  const inA = new Map(ka.map((x, i) => [x.key, { ...x, index: i }]));
  const inB = new Map(kb.map((x, i) => [x.key, { ...x, index: i }]));

  const commonA = ka.filter((x) => inB.has(x.key)).map((x) => x.key);
  const commonB = kb.filter((x) => inA.has(x.key)).map((x) => x.key);
  const kept = new Set(longestCommonSubsequence(commonA, commonB));

  const moduleDiff = (key: string): ModuleDiff => {
    const xa = inA.get(key);
    const xb = inB.get(key);
    const base = (xb ?? xa)!;
    if (xa && xb) {
      const params = diffParams(xa.module.value, xb.module.value, options);
      return { key, name: base.module.name, occurrence: base.occurrence, status: STATUS_OF(params), indexA: xa.index,
        indexB: xb.index, moved: !kept.has(key), params };
    }
    if (xb) {
      return { key, name: xb.module.name, occurrence: xb.occurrence, status: 'added', indexA: null, indexB: xb.index,
        moved: false, params: diffParams(undefined, xb.module.value, options) };
    }
    return { key, name: xa!.module.name, occurrence: xa!.occurrence, status: 'removed', indexA: xa!.index, indexB: null,
      moved: false, params: diffParams(xa!.module.value, undefined, options) };
  };

  // order of B; each removed module of A goes right after the module that precedes it in A (when that one is shown)
  const modules: ModuleDiff[] = [];
  const removedAfter = new Map<string | null, string[]>();
  let previous: string | null = null;
  for (const x of ka) {
    if (!inB.has(x.key)) {
      if (!removedAfter.has(previous)) removedAfter.set(previous, []);
      removedAfter.get(previous)!.push(x.key);
    } else {
      previous = x.key;
    }
  }
  const pushRemoved = (after: string | null) => {
    for (const k of removedAfter.get(after) ?? []) {
      modules.push(moduleDiff(k));
      pushRemoved(k);
    }
  };
  pushRemoved(null);
  for (const x of kb) {
    modules.push(moduleDiff(x.key));
    if (inA.has(x.key)) pushRemoved(x.key);
  }

  const ioA = isPlainObject(a) ? a.io : undefined;
  const ioB = isPlainObject(b) ? b.io : undefined;
  const io = diffParams(ioA ?? {}, ioB ?? {}, options);
  const va = isPlainObject(a) ? a.version : undefined;
  const vb = isPlainObject(b) ? b.version : undefined;
  let version: ParamDiff | null = null;
  if (va !== undefined || vb !== undefined) {
    if (va === undefined) version = { path: 'version', status: 'added', b: vb };
    else if (vb === undefined) version = { path: 'version', status: 'removed', a: va };
    else version = { path: 'version', status: String(va) === String(vb) ? 'unchanged' : 'changed', a: va, b: vb };
  }

  const counts = { added: 0, removed: 0, changed: 0, unchanged: 0, moved: 0 };
  for (const m of modules) {
    counts[m.status] += 1;
    if (m.moved) counts.moved += 1;
  }
  return { io, version, modules, orderChanged: counts.moved > 0, counts, warnings };
}

// Display of a parameter value.
export function formatValue(v: unknown): string {
  if (v === undefined) return '';
  if (v === null) return 'null';
  if (typeof v === 'string') return v === '' ? "''" : v;
  if (isPlainObject(v) && Object.keys(v).length === 0) return '{}';
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}
