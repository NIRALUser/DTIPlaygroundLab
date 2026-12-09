import { describe, it, expect } from 'vitest';
import {
  diffParams, diffProtocols, flatten, formatValue, longestCommonSubsequence, pipelineModules, sameValue,
} from 'src/protocols/diff';

const mod = (name: string, protocol: Record<string, unknown> = {}, options: Record<string, unknown> = { skip: false }) =>
  [name, { options, protocol }];
const proto = (pipeline: unknown[], io: Record<string, unknown> = { num_threads: 4 }, version: unknown = '0.9.0') =>
  ({ io, pipeline, version });

describe('flatten / values', () => {
  it('flattens nested objects to dotted paths, lists are leaves', () => {
    expect(flatten({ a: 1, b: { c: 'x', d: { e: [1, 2] } }, f: {} })).toEqual({ a: 1, 'b.c': 'x', 'b.d.e': [1, 2], f: {} });
    expect(flatten(undefined)).toEqual({});
  });
  it('compares values structurally, and flags same-text different-type', () => {
    expect(sameValue({ a: 1, b: 2 }, { b: 2, a: 1 }).equal).toBe(true);
    expect(sameValue([1, 2], [2, 1]).equal).toBe(false);
    expect(sameValue('4', 4)).toEqual({ equal: false, typeOnly: true });
    expect(sameValue('0.10', 0.1)).toEqual({ equal: false, typeOnly: true });
    expect(sameValue('true', true)).toEqual({ equal: false, typeOnly: true });
    expect(sameValue('a', 'b')).toEqual({ equal: false, typeOnly: false });
    expect(sameValue(null, '')).toEqual({ equal: false, typeOnly: false });
  });
  it('formats values', () => {
    expect(formatValue(null)).toBe('null');
    expect(formatValue('')).toBe("''");
    expect(formatValue([1, 'a'])).toBe('[1,"a"]');
    expect(formatValue(undefined)).toBe('');
  });
});

describe('diffParams', () => {
  it('reports added, removed, changed and unchanged parameters', () => {
    const d = diffParams({ protocol: { a: 1, b: 2, c: '3' } }, { protocol: { a: 1, b: 5, d: true, c: 3 } });
    const by = Object.fromEntries(d.map((p) => [p.path, p]));
    expect(by['protocol.a'].status).toBe('unchanged');
    expect(by['protocol.b']).toMatchObject({ status: 'changed', a: 2, b: 5 });
    expect(by['protocol.d']).toMatchObject({ status: 'added', b: true });
    expect(by['protocol.c']).toMatchObject({ status: 'changed', typeOnly: true });
    expect(diffParams({ x: '3' }, { x: 3 }, { loose: true })[0]).toMatchObject({ status: 'unchanged', typeOnly: true });
    expect(diffParams({ x: 1 }, {})[0]).toMatchObject({ status: 'removed', a: 1 });
  });
});

describe('pipelineModules', () => {
  it('reads [name, settings] entries and reports the rest', () => {
    const w: string[] = [];
    expect(pipelineModules({ pipeline: [mod('A'), 'B', 42] }, 'A', w).map((m) => m.name)).toEqual(['A', 'B']);
    expect(w).toHaveLength(1);
    const w2: string[] = [];
    expect(pipelineModules('text', 'B', w2)).toEqual([]);
    expect(w2[0]).toMatch(/not a protocol/);
  });
});

describe('longestCommonSubsequence', () => {
  it('finds the modules that keep their order', () => {
    expect(longestCommonSubsequence(['A', 'B', 'C', 'D'], ['A', 'C', 'B', 'D'])).toHaveLength(3);
    expect(longestCommonSubsequence([], ['A'])).toEqual([]);
  });
});

describe('diffProtocols', () => {
  it('identical protocols have no changes', () => {
    const p = proto([mod('A', { x: 1 }), mod('B')]);
    const d = diffProtocols(p, JSON.parse(JSON.stringify(p)));
    expect(d.counts).toEqual({ added: 0, removed: 0, changed: 0, unchanged: 2, moved: 0 });
    expect(d.orderChanged).toBe(false);
    expect(d.version?.status).toBe('unchanged');
    expect(d.io.every((p2) => p2.status === 'unchanged')).toBe(true);
  });

  it('reports added / removed modules in pipeline order, removed ones at their place in A', () => {
    const a = proto([mod('A'), mod('R1'), mod('B'), mod('R2')]);
    const b = proto([mod('N'), mod('A'), mod('B'), mod('M')]);
    const d = diffProtocols(a, b);
    expect(d.modules.map((m) => `${m.key}:${m.status}`)).toEqual(
      ['N:added', 'A:unchanged', 'R1:removed', 'B:unchanged', 'R2:removed', 'M:added']);
    expect(d.counts).toMatchObject({ added: 2, removed: 2, unchanged: 2, moved: 0 });
    const r1 = d.modules.find((m) => m.key === 'R1')!;
    expect(r1).toMatchObject({ indexA: 1, indexB: null });
  });

  it('a removed first module comes first', () => {
    const d = diffProtocols(proto([mod('R'), mod('A')]), proto([mod('A')]));
    expect(d.modules.map((m) => m.key)).toEqual(['R', 'A']);
  });

  it('reports changed parameters and order changes', () => {
    const a = proto([mod('A', { t: 1 }), mod('B', { u: 'x' }), mod('C')]);
    const b = proto([mod('B', { u: 'y' }), mod('A', { t: 1 }), mod('C')], { num_threads: 8 }, '0.9.1');
    const d = diffProtocols(a, b);
    expect(d.orderChanged).toBe(true);
    expect(d.counts.moved).toBe(1);
    const mB = d.modules.find((m) => m.name === 'B')!;
    expect(mB.status).toBe('changed');
    expect(mB.params.find((p) => p.path === 'protocol.u')).toMatchObject({ a: 'x', b: 'y', status: 'changed' });
    expect(d.modules.filter((m) => m.moved)).toHaveLength(1);
    expect(d.modules.find((m) => m.name === 'C')!.moved).toBe(false);
    expect(d.io[0]).toMatchObject({ path: 'num_threads', status: 'changed', a: 4, b: 8 });
    expect(d.version).toMatchObject({ status: 'changed', a: '0.9.0', b: '0.9.1' });
  });

  it('matches repeated modules by occurrence', () => {
    const a = proto([mod('A', { k: 1 }), mod('X'), mod('A', { k: 2 })]);
    const b = proto([mod('A', { k: 1 }), mod('X'), mod('A', { k: 3 }), mod('A', { k: 4 })]);
    const d = diffProtocols(a, b);
    expect(d.modules.map((m) => `${m.key}:${m.status}`)).toEqual(['A:unchanged', 'X:unchanged', 'A#2:changed', 'A#3:added']);
    expect(d.modules[3].occurrence).toBe(3);
  });

  it('loose comparison hides number-as-text differences', () => {
    const a = proto([mod('A', { n: '4' })], { num_threads: '4' });
    const b = proto([mod('A', { n: 4 })], { num_threads: 4 });
    expect(diffProtocols(a, b).counts.changed).toBe(1);
    const d = diffProtocols(a, b, { loose: true });
    expect(d.counts.changed).toBe(0);
    expect(d.io[0].status).toBe('unchanged');
  });

  it('handles files that are not protocols', () => {
    const d = diffProtocols(null, proto([mod('A')]));
    expect(d.warnings.length).toBeGreaterThan(0);
    expect(d.modules[0].status).toBe('added');
    expect(d.version).toMatchObject({ status: 'added' });
  });
});
