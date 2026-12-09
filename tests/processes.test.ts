import { describe, it, expect } from 'vitest';
import { normalizeProcessList, waitForProcessGone } from 'src/api/client';

describe('normalizeProcessList', () => {
  it('reads the GET /api/v1/process response ({request_id, data: [{pid, name}]})', () => {
    const res = {
      request_id: '20261209_abc',
      data: [
        { pid: 4321, name: '9f0c2b1e-6d0e-4a52-9a8e-0d6f1f7b2c11' },
        { pid: 1234, name: 'Process-1' },
      ],
    };
    expect(normalizeProcessList(res)).toEqual([
      { pid: 1234, name: 'Process-1' },
      { pid: 4321, name: '9f0c2b1e-6d0e-4a52-9a8e-0d6f1f7b2c11' },
    ]);
  });
  it('returns an empty list for no processes or unexpected responses', () => {
    expect(normalizeProcessList({ request_id: 'x', data: [] })).toEqual([]);
    expect(normalizeProcessList({ request_id: 'x', data: null })).toEqual([]);
    expect(normalizeProcessList({ msg: 'error', status_code: 500 })).toEqual([]);
    expect(normalizeProcessList(undefined)).toEqual([]);
    expect(normalizeProcessList('oops')).toEqual([]);
  });
  it('accepts a bare list, string pids and missing names; drops invalid entries and duplicates', () => {
    expect(normalizeProcessList([
      { pid: '77', name: 'a' },
      { pid: 77, name: 'b' },
      { pid: 5 },
      { pid: null, name: 'no pid' },
      { pid: 'abc', name: 'bad pid' },
      { pid: -1, name: 'negative' },
      { pid: 1.5, name: 'fraction' },
      null,
      42,
    ])).toEqual([
      { pid: 5, name: '' },
      { pid: 77, name: 'b' },
    ]);
  });
});

describe('waitForProcessGone', () => {
  it('polls until the pid is no longer listed', async () => {
    const lists = [[{ pid: 5, name: 'a' }, { pid: 6, name: 'b' }], [{ pid: 5, name: 'a' }], [{ pid: 6, name: 'b' }]];
    let calls = 0;
    const res = await waitForProcessGone(async () => lists[calls++], 5, 5, 0);
    expect(res).toEqual({ gone: true, processes: [{ pid: 6, name: 'b' }] });
    expect(calls).toBe(3);
  });
  it('gives up after the attempts', async () => {
    let calls = 0;
    const res = await waitForProcessGone(async () => { calls += 1; return [{ pid: 5, name: 'a' }]; }, 5, 3, 0);
    expect(res.gone).toBe(false);
    expect(calls).toBe(3);
  });
});
