import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

const mock = vi.hoisted(() => ({ client: {} as any }));
vi.mock('src/stores/dtiplayground', async (importOriginal) => {
  const orig: any = await importOriginal();
  return { ...orig, useClientStore: () => ({ client: mock.client }) };
});

import { useInterval } from 'src/stores/dtiplayground';
import { RUN_DETACH_DELAY_MS, RUN_POLL_INTERVAL_MS } from 'src/pipeline/runMonitor';
import { useDMRIAtlas } from 'src/stores/dmriatlasbuilder';
import { atlasOutputDir } from 'src/pages/dmriatlasbuilder/links';

function makeClient() {
  return {
    DMRIAtlasbuilder_generateOutputDirectory: vi.fn().mockResolvedValue({}),
    DMRIAtlasbuilder_execute: vi.fn().mockResolvedValue({}),
    getTextFileContent: vi.fn().mockResolvedValue({ data: [] }),
    getTextWholeFile: vi.fn().mockResolvedValue({ data: '{}' }),
    KillByPID: vi.fn().mockResolvedValue({}),
  } as any;
}

const payload = { output_dir: '/atlas', hbuild: {}, config: {}, greedy: [] };

describe('atlas builder store run state', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    mock.client = makeClient();
  });
  afterEach(() => { vi.useRealTimers(); });

  it('execute generates the directory, runs, polls log/status and detaches later', async () => {
    mock.client.getTextFileContent.mockResolvedValue({ data: ['line 1\n'] });
    const s = useDMRIAtlas();
    let finish: (v: any) => void = () => undefined;
    mock.client.DMRIAtlasbuilder_execute.mockReturnValue(new Promise((r) => { finish = r; }));
    const run = s.executeDMRIAtlasBuilder(payload);
    await vi.advanceTimersByTimeAsync(RUN_POLL_INTERVAL_MS);
    expect(s.inProgress).toBe(true);
    expect(s.logFilePath).toBe('/atlas/log.txt');
    expect(mock.client.getTextFileContent).toHaveBeenCalledWith('/atlas/log.txt', 0);
    expect(s.logText).toBe('line 1\n');
    finish({});
    expect(await run).toBe(true);
    expect(mock.client.DMRIAtlasbuilder_generateOutputDirectory).toHaveBeenCalledWith(payload);
    expect(mock.client.DMRIAtlasbuilder_execute).toHaveBeenCalledWith({ output_dir: '/atlas' });
    expect(s.isSuccessful).toBe(true);
    expect(s.isFailed).toBe(false);
    expect(s.inProgress).toBe(false);
    expect(s.progressMessage).toMatchObject({ message: 'DTI Atlas building has finished', color: 'green' });
    expect(Object.keys(useInterval().intervals)).toEqual([s.executionId]);
    await vi.advanceTimersByTimeAsync(RUN_DETACH_DELAY_MS);
    expect(Object.keys(useInterval().intervals)).toEqual([]);
  });

  it('a new run starts with a clean log, status and result flags', async () => {
    const s = useDMRIAtlas();
    mock.client.DMRIAtlasbuilder_execute.mockRejectedValueOnce({ response: { data: { msg: 'boom' } } });
    expect(await s.executeDMRIAtlasBuilder(payload)).toBe(false);
    expect(s.isFailed).toBe(true);
    expect(s.progressMessage.message).toBe('boom');
    const firstId = s.executionId;
    s.logText = 'old';
    s.lastLogLine = 4;
    s.status = { status: 'failed', pid: 1 };
    let finish: (v: any) => void = () => undefined;
    mock.client.DMRIAtlasbuilder_execute.mockReturnValue(new Promise((r) => { finish = r; }));
    const run = s.executeDMRIAtlasBuilder({ ...payload, output_dir: '/atlas2' });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.executionId).not.toBe(firstId);
    expect(s.isFailed).toBe(false);
    expect(s.isSuccessful).toBe(false);
    expect(s.logText).toBe('');
    expect(s.lastLogLine).toBe(0);
    expect(s.status).toEqual({});
    expect(s.logFilePath).toBe('/atlas2/log.txt');
    finish({});
    expect(await run).toBe(true);
  });

  it('execute stops when generating the directory fails', async () => {
    mock.client.DMRIAtlasbuilder_generateOutputDirectory.mockRejectedValue(new Error('network'));
    const s = useDMRIAtlas();
    expect(await s.executeDMRIAtlasBuilder(payload)).toBe(false);
    expect(mock.client.DMRIAtlasbuilder_execute).not.toHaveBeenCalled();
    expect(s.isFailed).toBe(true);
    expect(s.inProgress).toBe(false);
    expect(s.progressMessage.message).toBe('Connection Error');
    expect(Object.keys(useInterval().intervals)).toEqual([]);
  });

  it('cancel kills only a pid reported as running', async () => {
    const s = useDMRIAtlas();
    expect(await s.cancel()).toBe(false);
    s.status = { status: 'running', pid: 7 };
    expect(await s.cancel()).toBe(true);
    expect(mock.client.KillByPID).toHaveBeenCalledWith(7);
  });
});

describe('atlasOutputDir', () => {
  it('reads execution.m_OutputPath without trailing slashes', () => {
    expect(atlasOutputDir({ execution: { m_OutputPath: ' /data/atlas/ ' } })).toBe('/data/atlas');
    expect(atlasOutputDir({ execution: { m_OutputPath: '' } })).toBe('');
    expect(atlasOutputDir({ execution: {} })).toBe('');
    expect(atlasOutputDir(null)).toBe('');
  });
});
