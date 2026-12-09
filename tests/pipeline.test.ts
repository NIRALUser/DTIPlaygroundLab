import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

const mock = vi.hoisted(() => ({ client: {} as any }));
vi.mock('src/stores/dtiplayground', async (importOriginal) => {
  const orig: any = await importOriginal();
  return { ...orig, useClientStore: () => ({ client: mock.client }) };
});

import { useInterval } from 'src/stores/dtiplayground';
import { RUN_DETACH_DELAY_MS } from 'src/pipeline/runMonitor';
import { useDMRIPrep } from 'src/stores/dmriprep';
import { useDMRIFiberProfile } from 'src/stores/dmrifiberprofile';
import { findBatchDatasheet } from 'src/pages/dmrifiberprofile/batchDatasheet';

function makeClient(prefix: string) {
  return {
    [`${prefix}_getApplicationInfo`]: vi.fn().mockResolvedValue({
      data: {
        protocol_template: {
          ui: { execution: [{ name: 'output_directory', default_value: '' }, { name: 'input_image_1', default_value: '' }] },
          options: { execution: { pipeline: { default_value: ['B', 'A'] } } },
        },
        modules: { system: [{ name: 'A' }, { name: 'C' }, { name: 'B' }], user: [] },
      },
    }),
    [`${prefix}_getTemplate`]: vi.fn(async (name: string) => {
      if (name === 'Missing') throw new Error('no template');
      return { data: { ui: { protocol: [], options: [], name } } };
    }),
    [`${prefix}_generateOutputDirectory`]: vi.fn().mockResolvedValue({}),
    [`${prefix}_execute`]: vi.fn().mockResolvedValue({}),
    getTextFileContent: vi.fn().mockResolvedValue({ data: [] }),
    getTextWholeFile: vi.fn().mockResolvedValue({ data: '{}' }),
    KillByPID: vi.fn().mockResolvedValue({}),
  } as any;
}

const pipeline = [{ id: '1', name: 'A', value: { protocol: { p: 1 }, options: {} } }];

describe('pipeline store factory', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    mock.client = makeClient('DMRIPrep');
  });
  afterEach(() => { vi.useRealTimers(); });

  it('initialize loads the app, default io and sorts system modules by the default pipeline', async () => {
    const s = useDMRIPrep();
    await s.initialize();
    expect(s.execution).toEqual({ output_directory: '', input_image_1: '' });
    expect(s.app.modules.system.map((x: any) => x.name)).toEqual(['B', 'A', 'C']);
    expect(s.progressMessage.color).toBe('green');
    expect(s.execution_command).toBe('dmriprep run-dir <output directory>');
  });

  it('execute: generates the output directory, runs, monitors and detaches later', async () => {
    const s = useDMRIPrep();
    s.pipeline = pipeline;
    s.execution = { output_directory: '/out' };
    const ok = await s.execute();
    expect(ok).toBe(true);
    const payload = { output_dir: '/out', pipeline: [['A', { protocol: { p: 1 }, options: {} }]], io: { output_directory: '/out' } };
    expect(mock.client.DMRIPrep_generateOutputDirectory).toHaveBeenCalledWith(payload);
    expect(mock.client.DMRIPrep_execute).toHaveBeenCalledWith(payload);
    expect(s.isSuccessful).toBe(true);
    expect(s.isFailed).toBe(false);
    expect(s.inProgress).toBe(false);
    expect(s.logFilePath).toBe('/out/log.txt');
    expect(s.progressMessage.message).toBe('DTI QC has been fnished');
    expect(Object.keys(useInterval().intervals)).toEqual([s.executionId]);
    await vi.advanceTimersByTimeAsync(RUN_DETACH_DELAY_MS);
    expect(Object.keys(useInterval().intervals)).toEqual([]);
  });

  it('execute stops when prepare fails', async () => {
    mock.client.DMRIPrep_generateOutputDirectory.mockRejectedValue({ response: { data: { msg: 'bad protocol' } } });
    const s = useDMRIPrep();
    s.pipeline = pipeline;
    s.execution = { output_directory: '/out' };
    const ok = await s.execute();
    expect(ok).toBe(false);
    expect(mock.client.DMRIPrep_execute).not.toHaveBeenCalled();
    expect(s.isFailed).toBe(true);
    expect(s.isSuccessful).toBe(false);
    expect(s.inProgress).toBe(false);
    expect(s.progressMessage.message).toBe('bad protocol');
    expect(Object.keys(useInterval().intervals)).toEqual([]);
  });

  it('execute failure sets isFailed and the server message', async () => {
    mock.client.DMRIPrep_execute.mockRejectedValue(new Error('network'));
    const s = useDMRIPrep();
    s.execution = { output_directory: '/out' };
    expect(await s.execute()).toBe(false);
    expect(s.isFailed).toBe(true);
    expect(s.progressMessage.message).toBe('Connection Error');
  });

  it('execute overrides are used for the run only and not written into the store', async () => {
    const s = useDMRIPrep();
    s.pipeline = pipeline;
    s.execution = { output_directory: '/out' };
    const other = [{ id: '2', name: 'B', value: { protocol: {}, options: {} } }];
    await s.execute({ pipeline: other, execution: { output_directory: '/tmpout' } });
    expect(mock.client.DMRIPrep_execute).toHaveBeenCalledWith({
      output_dir: '/tmpout', pipeline: [['B', { protocol: {}, options: {} }]], io: { output_directory: '/tmpout' },
    });
    expect(s.pipeline).toEqual(pipeline);
    expect(s.execution).toEqual({ output_directory: '/out' });
  });

  it('execute ignores a click event passed as argument', async () => {
    const s = useDMRIPrep();
    s.pipeline = pipeline;
    s.execution = { output_directory: '/out' };
    await s.execute({ type: 'click', target: {} } as any);
    expect(mock.client.DMRIPrep_execute.mock.calls[0][0].output_dir).toBe('/out');
  });

  it('cancel without a running pid does not kill anything', async () => {
    const s = useDMRIPrep();
    expect(await s.cancel()).toBe(false);
    s.status = { status: 'done', pid: 5 };
    expect(await s.cancel()).toBe(false);
    expect(mock.client.KillByPID).not.toHaveBeenCalled();
    s.status = { status: 'running', pid: 5 };
    expect(await s.cancel()).toBe(true);
    expect(mock.client.KillByPID).toHaveBeenCalledWith(5);
  });

  it('reset clears status and log and starts a new run id', () => {
    const s = useDMRIPrep();
    const id = s.executionId;
    s.status = { status: 'running', pid: 1 };
    s.logText = 'x';
    s.lastLogLine = 3;
    s.reset();
    expect(s.status).toEqual({});
    expect(s.logText).toBe('');
    expect(s.lastLogLine).toBe(0);
    expect(s.executionId).not.toBe(id);
  });

  it('setProtocols keeps modules with a missing template and reports them', async () => {
    const s = useDMRIPrep();
    await s.initialize();
    await s.setProtocols({ io: { output_directory: '/p' }, pipeline: [['A', { protocol: {} }], ['Missing', { protocol: {} }]] });
    expect(s.pipeline.map((x: any) => x.name)).toEqual(['A', 'Missing']);
    expect(s.pipeline[0].template).toEqual({ protocol: [], options: [], name: 'A' });
    expect(s.pipeline[1].template).toBeUndefined();
    expect(s.execution).toEqual({ output_directory: '/p' });
    expect(s.progressMessage.message).toContain('Missing');
  });

  it('the fiber profile store uses its own client methods and messages', async () => {
    mock.client = makeClient('DMRIFiberProfile');
    const s = useDMRIFiberProfile();
    expect(s.$id).toBe('DMRIFiberProfile');
    expect(s.execution_command).toBe('dmrifiberprofile run -i <input datasheet> -p <input protocol>');
    s.execution = { output_directory: '/fp', input_datasheet: '/d.csv' };
    expect(await s.execute()).toBe(true);
    expect(mock.client.DMRIFiberProfile_execute).toHaveBeenCalled();
    expect(s.progressMessage.message).toBe('DMRI fiber profiling has been finished');
  });
});

describe('findBatchDatasheet', () => {
  const tree: Record<string, any[]> = {
    '/out/batch': [{ name: 'fiberprofile_datasheet.csv', path: '/out/batch/fiberprofile_datasheet.csv', is_dir: false }],
    '/empty/batch': [{ name: 'qc_table.tsv', path: '/empty/batch/qc_table.tsv', is_dir: false }],
  };
  const list = async (p: string) => {
    if (!(p in tree)) throw new Error('no such folder');
    return tree[p];
  };
  it('finds <folder>/batch/fiberprofile_datasheet.csv', async () => {
    expect(await findBatchDatasheet('/out', list)).toBe('/out/batch/fiberprofile_datasheet.csv');
    expect(await findBatchDatasheet('/out/', list)).toBe('/out/batch/fiberprofile_datasheet.csv');
  });
  it('accepts the batch folder itself', async () => {
    expect(await findBatchDatasheet('/out/batch', list)).toBe('/out/batch/fiberprofile_datasheet.csv');
  });
  it('returns null when the datasheet or folder is missing', async () => {
    expect(await findBatchDatasheet('/empty', list)).toBeNull();
    expect(await findBatchDatasheet('/nothing', list)).toBeNull();
    expect(await findBatchDatasheet('', list)).toBeNull();
  });
});

describe('links from the run pages', async () => {
  const links = await import('src/pipeline/links');
  it('builds the QC results and tract viewer locations', () => {
    expect(links.qcResultsLocation('/o')).toEqual({ path: '/qc', query: { dir: '/o' } });
    expect(links.tractViewerLocation('/o/f')).toEqual({ path: '/dmriviewer', query: { tab: 'tract', folder: '/o/f' } });
    expect(links.outputDirOf({ output_directory: ' /data/out/ ' })).toBe('/data/out');
    expect(links.outputDirOf({ output_directory: null })).toBe('');
    expect(links.outputDirOf(null)).toBe('');
  });
  it('finds the parameterized_fibers folders of a fiber profile run', async () => {
    const tree: Record<string, string[]> = {
      '/o': ['sheet/', 'log.txt', '.hidden/'],
      '/o/sheet': ['00_EXTRACT_Profile/', '01_OTHER/'],
      '/o/sheet/00_EXTRACT_Profile': ['parameterized_fibers/', 'x.csv'],
      '/o/sheet/01_OTHER': ['a/'],
      '/o/sheet/01_OTHER/a': ['parameterized_fibers/'],
      '/o/.hidden': ['parameterized_fibers/'],
    };
    const list = async (p: string) => (tree[p] ?? []).map((n) => ({ name: n.replace(/\/$/, ''), path: `${p}/${n.replace(/\/$/, '')}`, is_dir: n.endsWith('/') }));
    expect(await links.findParameterizedFiberDirs('/o', list)).toEqual(['/o/sheet/00_EXTRACT_Profile/parameterized_fibers']);
    expect(await links.findParameterizedFiberDirs('/o', list, 4)).toEqual([
      '/o/sheet/00_EXTRACT_Profile/parameterized_fibers', '/o/sheet/01_OTHER/a/parameterized_fibers']);
    expect(await links.findParameterizedFiberDirs('', list)).toEqual([]);
  });
});
