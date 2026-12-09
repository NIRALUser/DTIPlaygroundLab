import { describe, it, expect, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import {
  normalizeRecentPath, parseRecent, pushRecent, removeRecent, RECENT_MAX, RECENT_STORAGE_KEY, setRecentStorage, useRecentStore,
} from 'src/stores/recent';

class MemoryStorage {
  data: Record<string, string> = {};
  getItem(k: string) { return k in this.data ? this.data[k] : null; }
  setItem(k: string, v: string) { this.data[k] = v; }
}

describe('recent folder lists', () => {
  it('puts the path first, de-duplicated and capped', () => {
    expect(pushRecent(['/a', '/b'], '/b/')).toEqual(['/b', '/a']);
    expect(pushRecent(['/a'], '  ')).toEqual(['/a']);
    const many = Array.from({ length: 15 }, (_, i) => `/d${i}`);
    expect(pushRecent(many, '/new')).toHaveLength(RECENT_MAX);
    expect(pushRecent(many, '/new')[0]).toBe('/new');
    expect(pushRecent(['/a', '/b', '/c'], '/x', 2)).toEqual(['/x', '/a']);
  });

  it('normalizes and removes paths', () => {
    expect(normalizeRecentPath(' /data/out// ')).toBe('/data/out');
    expect(normalizeRecentPath('/')).toBe('/');
    expect(removeRecent(['/a', '/b'], '/a/')).toEqual(['/b']);
  });

  it('parses stored lists, dropping malformed entries', () => {
    expect(parseRecent(null)).toEqual({});
    expect(parseRecent('not json')).toEqual({});
    expect(parseRecent('[1,2]')).toEqual({});
    expect(parseRecent(JSON.stringify({ qc: ['/a', 3, '/b', '/a/'], batch: 'x', none: [] }))).toEqual({ qc: ['/a', '/b'] });
  });
});

describe('useRecentStore', () => {
  let storage: MemoryStorage;
  beforeEach(() => {
    storage = new MemoryStorage();
    setRecentStorage(storage);
    setActivePinia(createPinia());
  });

  it('keeps one list per kind and persists it', () => {
    const r = useRecentStore();
    r.add('qc', '/out1');
    r.add('qc', '/out2');
    r.add('qc', '/out1/');
    r.add('batch', '/batch');
    expect(r.get('qc')).toEqual(['/out1', '/out2']);
    expect(r.get('batch')).toEqual(['/batch']);
    expect(r.get('other')).toEqual([]);
    expect(JSON.parse(storage.data[RECENT_STORAGE_KEY])).toEqual({ qc: ['/out1', '/out2'], batch: ['/batch'] });
    r.remove('qc', '/out1');
    r.clear('batch');
    expect(JSON.parse(storage.data[RECENT_STORAGE_KEY])).toEqual({ qc: ['/out2'] });
  });

  it('reads the lists of an earlier session', () => {
    storage.setItem(RECENT_STORAGE_KEY, JSON.stringify({ qc: ['/saved'] }));
    setActivePinia(createPinia());
    expect(useRecentStore().get('qc')).toEqual(['/saved']);
  });

  it('works without a storage', () => {
    setRecentStorage(null);
    setActivePinia(createPinia());
    const r = useRecentStore();
    r.add('qc', '/x');
    expect(r.get('qc')).toEqual(['/x']);
  });
});
