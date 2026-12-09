import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

const mock = vi.hoisted(() => ({ client: {} as any }));
vi.mock('src/stores/dtiplayground', async (importOriginal) => {
  const orig: any = await importOriginal();
  return { ...orig, useClientStore: () => ({ client: mock.client }) };
});

import { useBackendInfo, compareVersions } from 'src/stores/backend';

describe('compareVersions', () => {
  it('compares numerically', () => {
    expect(compareVersions('0.9.16', '0.9.2')).toBeGreaterThan(0);
    expect(compareVersions('0.7.20', '0.7.20')).toBe(0);
    expect(compareVersions('0.7.3', '0.7.20')).toBeLessThan(0);
    expect(compareVersions('1.0', '0.99.99')).toBeGreaterThan(0);
    expect(compareVersions('0.9', '0.9.0')).toBe(0);
    expect(compareVersions('v0.9.17', '0.9.17')).toBe(0);
    expect(compareVersions('0.9.1rc1', '0.9.1')).toBe(0);
    expect(compareVersions('unknown', '0.1')).toBeLessThan(0);
  });
});

describe('useBackendInfo', () => {
  beforeEach(() => { setActivePinia(createPinia()); });

  it('loads /api/v1/app once and answers supports()', async () => {
    mock.client = {
      getAppInfo: vi.fn().mockResolvedValue({ request_id: 'r', data: { version: '0.7.20', home_dir: '/h', config_dir: '/c', hostname: 'srv' } }),
    };
    const b = useBackendInfo();
    expect(b.supports('batch-folder')).toBe(false); // not loaded yet
    await Promise.all([b.load(), b.load()]);
    await b.load();
    expect(mock.client.getAppInfo).toHaveBeenCalledTimes(1);
    expect(b.loaded).toBe(true);
    expect([b.version, b.hostname, b.configDir, b.homeDir]).toEqual(['0.7.20', 'srv', '/c', '/h']);
    expect(b.supports('batch-folder')).toBe(true);
    expect(b.supports('fiberprofile-qc-tools')).toBe(true);
    expect(b.supports('no-such-feature')).toBe(false);
    b.version = '0.7.19';
    expect(b.supports('batch-folder')).toBe(false);
  });

  it('records an error and can be retried', async () => {
    mock.client = { getAppInfo: vi.fn().mockRejectedValueOnce({ response: { data: { msg: 'down' } } }).mockResolvedValue({ data: { version: '0.9.17' } }) };
    const b = useBackendInfo();
    await b.load();
    expect(b.loaded).toBe(false);
    expect(b.error).toBe('down');
    await b.load();
    expect(b.loaded).toBe(true);
    expect(b.error).toBeNull();
  });
});
