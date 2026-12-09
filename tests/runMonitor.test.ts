import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

const mock = vi.hoisted(() => ({ client: {} as any }));
vi.mock('src/stores/dtiplayground', async (importOriginal) => {
  const orig: any = await importOriginal();
  return { ...orig, useClientStore: () => ({ client: mock.client }) };
});

import { useInterval } from 'src/stores/dtiplayground';
import {
  createRunMonitorTick, attachRunMonitor, detachRunMonitor, detachRunMonitorLater, cancelRun,
  RUN_POLL_INTERVAL_MS, RUN_DETACH_DELAY_MS,
} from 'src/pipeline/runMonitor';

function deferred<T = any>() {
  let resolve!: (v: T) => void;
  let reject!: (e: any) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function newState() {
  return { executionId: 'run-1', lastLogLine: 0, logText: '', status: {} as any };
}

describe('run monitor tick', () => {
  beforeEach(() => { setActivePinia(createPinia()); });

  it('appends new log lines from the last line read and reads status.json', async () => {
    const client = {
      getTextFileContent: vi.fn().mockResolvedValueOnce({ data: ['a\n', 'b\n'] }).mockResolvedValueOnce({ data: ['c\n'] }),
      getTextWholeFile: vi.fn().mockResolvedValue({ data: '{"status":"running","pid":42}' }),
    };
    const state = newState();
    const tick = createRunMonitorTick(state, { client, logFilePath: '/o/log.txt', outputDir: '/o' });
    await tick();
    await tick();
    expect(client.getTextFileContent.mock.calls).toEqual([['/o/log.txt', 0], ['/o/log.txt', 2]]);
    expect(client.getTextWholeFile).toHaveBeenCalledWith('/o/status.json');
    expect(state.logText).toBe('a\nb\nc\n');
    expect(state.lastLogLine).toBe(3);
    expect(state.status).toEqual({ status: 'running', pid: 42 });
  });

  it('ignores read errors (files not written yet)', async () => {
    const client = {
      getTextFileContent: vi.fn().mockRejectedValue(new Error('missing')),
      getTextWholeFile: vi.fn().mockRejectedValue(new Error('missing')),
    };
    const state = newState();
    await createRunMonitorTick(state, { client, logFilePath: '/o/log.txt', outputDir: '/o' })();
    expect(state.logText).toBe('');
    expect(state.status).toEqual({});
  });

  it('ignores the results of a tick that finishes after a new run started', async () => {
    const log = deferred<any>();
    const client = {
      getTextFileContent: vi.fn().mockReturnValue(log.promise),
      getTextWholeFile: vi.fn().mockResolvedValue({ data: '{"status":"running","pid":1}' }),
    };
    const state = newState();
    const tick = createRunMonitorTick(state, { client, logFilePath: '/old/log.txt', outputDir: '/old' });
    const running = tick();
    state.executionId = 'run-2'; // a new run started (reset())
    log.resolve({ data: ['old line\n'] });
    await running;
    expect(state.logText).toBe('');
    expect(state.lastLogLine).toBe(0);
    expect(state.status).toEqual({});
  });

  it('skips a tick while the previous one is still running', async () => {
    const log = deferred<any>();
    const client = {
      getTextFileContent: vi.fn().mockReturnValue(log.promise),
      getTextWholeFile: vi.fn().mockResolvedValue({ data: '{}' }),
    };
    const state = newState();
    const tick = createRunMonitorTick(state, { client, logFilePath: '/o/log.txt', outputDir: '/o' });
    const first = tick();
    await tick();
    expect(client.getTextFileContent).toHaveBeenCalledTimes(1);
    log.resolve({ data: ['x\n'] });
    await first;
    expect(state.logText).toBe('x\n');
    await tick();
    expect(client.getTextFileContent).toHaveBeenCalledTimes(2);
  });
});

describe('attach / detach', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
  });
  afterEach(() => { vi.useRealTimers(); });

  it('polls under the run id and stops on detach; detaching an old run keeps the new one', async () => {
    const client = {
      getTextFileContent: vi.fn().mockResolvedValue({ data: [] }),
      getTextWholeFile: vi.fn().mockResolvedValue({ data: '{}' }),
    };
    const state = newState();
    const id1 = attachRunMonitor(state, { client, logFilePath: '/o/log.txt', outputDir: '/o' });
    expect(id1).toBe('run-1');
    const $i = useInterval();
    expect(Object.keys($i.intervals)).toEqual(['run-1']);
    await vi.advanceTimersByTimeAsync(RUN_POLL_INTERVAL_MS);
    expect(client.getTextFileContent).toHaveBeenCalledTimes(1);

    state.executionId = 'run-2';
    attachRunMonitor(state, { client, logFilePath: '/o/log.txt', outputDir: '/o' });
    detachRunMonitorLater(id1);
    await vi.advanceTimersByTimeAsync(RUN_DETACH_DELAY_MS);
    expect(Object.keys($i.intervals)).toEqual(['run-2']);
    detachRunMonitor('run-2');
    expect(Object.keys($i.intervals)).toEqual([]);
  });
});

describe('cancelRun', () => {
  beforeEach(() => { setActivePinia(createPinia()); });

  it('does not kill without a running pid', async () => {
    mock.client = { KillByPID: vi.fn() };
    for (const status of [{}, null, { status: 'done', pid: 7 }, { status: 'running' }]) {
      const state = { status, progressMessage: {} as any };
      expect(await cancelRun(state)).toBe(false);
      expect(state.progressMessage.color).toBe('orange');
    }
    expect(mock.client.KillByPID).not.toHaveBeenCalled();
  });

  it('kills the pid of a running process', async () => {
    mock.client = { KillByPID: vi.fn().mockResolvedValue({}) };
    expect(await cancelRun({ status: { status: 'running', pid: 7 }, progressMessage: {} })).toBe(true);
    expect(mock.client.KillByPID).toHaveBeenCalledWith(7);
  });
});
