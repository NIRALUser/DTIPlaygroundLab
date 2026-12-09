import { describe, it, expect, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import {
  normalizePath, parentOf, baseName, joinPath, isWithin, breadcrumbs, pathChain, splitForCompletion, completionCandidates,
  commonPrefix, completePath, compareNames,
} from 'src/files/paths';
import { classify, normalizeExtensions, matchesExtensions, viewEntries, typeAheadIndex, FileEntry } from 'src/files/entries';
import { clickSelect, emptySelection, toggleSelect, selectAll, retainSelection, moveFocus, SelItem } from 'src/files/selection';
import {
  parseFavorites, loadFavorites, addFavorite, removeFavorite, hasFavorite, serializeFavorites, FAVORITES_STORAGE_KEY,
  LEGACY_FAVORITES_KEY,
} from 'src/files/favorites';
import { DirCache } from 'src/files/listing';
import { setFavoritesStorage, useFavoritesStore } from 'src/stores/favorites';

class MemoryStorage {
  data: Record<string, string> = {};
  getItem(k: string) { return k in this.data ? this.data[k] : null; }
  setItem(k: string, v: string) { this.data[k] = v; }
}

const e = (path: string, is_dir = false): FileEntry => ({ path, name: baseName(path), is_dir });

describe('paths', () => {
  it('normalizes, splits and joins', () => {
    expect(normalizePath('/a//b/')).toBe('/a/b');
    expect(normalizePath('')).toBe('/');
    expect(normalizePath(' /a/./b/../c ')).toBe('/a/c');
    expect(normalizePath('/..')).toBe('/');
    expect(parentOf('/a/b')).toBe('/a');
    expect(parentOf('/a')).toBe('/');
    expect(parentOf('/')).toBe('/');
    expect(baseName('/a/b.nii.gz')).toBe('b.nii.gz');
    expect(baseName('/')).toBe('/');
    expect(joinPath('/a/', 'b')).toBe('/a/b');
    expect(joinPath('/', 'b')).toBe('/b');
  });

  it('tells whether a path is within a folder', () => {
    expect(isWithin('/a/b', '/a')).toBe(true);
    expect(isWithin('/a', '/a')).toBe(true);
    expect(isWithin('/ab', '/a')).toBe(false);
    expect(isWithin('/x', '/')).toBe(true);
  });

  it('makes breadcrumbs', () => {
    expect(breadcrumbs('/')).toEqual([{ label: '/', path: '/' }]);
    expect(breadcrumbs('/data/run 1/')).toEqual([
      { label: '/', path: '/' }, { label: 'data', path: '/data' }, { label: 'run 1', path: '/data/run 1' },
    ]);
  });

  it('chains the folders from a root to a path, bounded', () => {
    expect(pathChain('/', '/a/b')).toEqual(['/', '/a', '/a/b']);
    expect(pathChain('/a', '/a/b/c')).toEqual(['/a', '/a/b', '/a/b/c']);
    expect(pathChain('/x', '/a')).toBeNull();
    expect(pathChain('/', '/1/2/3/4/5', 3)).toEqual(['/', '/1', '/1/2']);
  });

  it('sorts names naturally, case-insensitively', () => {
    const names = ['file10', 'File2', 'file1', 'b'];
    expect([...names].sort(compareNames)).toEqual(['b', 'file1', 'File2', 'file10']);
  });
});

describe('path completion', () => {
  const entries = [e('/d/sub-01', true), e('/d/sub-02', true), e('/d/summary.csv'), e('/d/.hidden', true), e('/d/Readme.md')];

  it('splits a typed path into folder and prefix', () => {
    expect(splitForCompletion('/a/b/fo')).toEqual({ dir: '/a/b', prefix: 'fo' });
    expect(splitForCompletion('/a/b/')).toEqual({ dir: '/a/b', prefix: '' });
    expect(splitForCompletion('/fo')).toEqual({ dir: '/', prefix: 'fo' });
    expect(splitForCompletion('fo')).toEqual({ dir: '/', prefix: 'fo' });
  });

  it('finds candidates, folders first, hidden only for a dot prefix, case-insensitive fallback', () => {
    expect(completionCandidates(entries, 'su').map((x) => x.name)).toEqual(['sub-01', 'sub-02', 'summary.csv']);
    expect(completionCandidates(entries, 'su', true).map((x) => x.name)).toEqual(['sub-01', 'sub-02']);
    expect(completionCandidates(entries, '').map((x) => x.name)).not.toContain('.hidden');
    expect(completionCandidates(entries, '.').map((x) => x.name)).toEqual(['.hidden']);
    expect(completionCandidates(entries, 'read').map((x) => x.name)).toEqual(['Readme.md']);
  });

  it('completes to the common prefix or the single match', () => {
    expect(commonPrefix(['sub-01', 'sub-02'])).toBe('sub-0');
    expect(commonPrefix([])).toBe('');
    expect(completePath('/d/su', entries).text).toBe('/d/su');
    expect(completePath('/d/sub', entries).text).toBe('/d/sub-0');
    expect(completePath('/d/sub-01', entries).text).toBe('/d/sub-01/');
    expect(completePath('/d/summ', entries).text).toBe('/d/summary.csv');
    expect(completePath('/d/zzz', entries)).toEqual({ text: '/d/zzz', candidates: [] });
  });
});

describe('entries', () => {
  it('classifies file types', () => {
    expect(classify({ name: 'x', is_dir: true })).toBe('folder');
    expect(classify({ name: 'dwi.nii.gz', is_dir: false })).toBe('image');
    expect(classify({ name: 'dwi.NRRD', is_dir: false })).toBe('image');
    expect(classify({ name: 'a.nhdr', is_dir: false })).toBe('image');
    expect(classify({ name: 'f.vtp', is_dir: false })).toBe('fibers');
    expect(classify({ name: 'p.yaml', is_dir: false })).toBe('yaml');
    expect(classify({ name: 't.tsv', is_dir: false })).toBe('table');
    expect(classify({ name: 'j.json', is_dir: false })).toBe('json');
    expect(classify({ name: 'run.log', is_dir: false })).toBe('text');
    expect(classify({ name: 's.py', is_dir: false })).toBe('python');
    expect(classify({ name: 'README.md', is_dir: false })).toBe('markdown');
    expect(classify({ name: 'a.tar.gz', is_dir: false })).toBe('archive');
    expect(classify({ name: 'noext', is_dir: false })).toBe('file');
  });

  it('matches extensions', () => {
    const exts = normalizeExtensions(['yml', '.NII.GZ']);
    expect(exts).toEqual(['.yml', '.nii.gz']);
    expect(normalizeExtensions([])).toBeNull();
    expect(normalizeExtensions(null)).toBeNull();
    expect(matchesExtensions({ name: 'a.YML', is_dir: false }, exts)).toBe(true);
    expect(matchesExtensions({ name: 'a.nii', is_dir: false }, exts)).toBe(false);
    expect(matchesExtensions({ name: 'dir', is_dir: true }, exts)).toBe(true);
    expect(matchesExtensions({ name: 'a.nii', is_dir: false }, null)).toBe(true);
  });

  it('filters and sorts the list (folders first)', () => {
    const list = [e('/d/b.yml'), e('/d/A.csv'), e('/d/zdir', true), e('/d/adir', true), e('/d/.git', true), { path: '/', name: '..', is_dir: true }];
    const names = (opts = {}) => viewEntries(list, opts).map((v) => v.entry.name);
    expect(names()).toEqual(['adir', 'zdir', 'A.csv', 'b.yml']);
    expect(names({ descending: true })).toEqual(['zdir', 'adir', 'b.yml', 'A.csv']);
    expect(names({ showHidden: true })).toEqual(['.git', 'adir', 'zdir', 'A.csv', 'b.yml']);
    expect(names({ filter: 'A' })).toEqual(['adir', 'A.csv']);
    expect(names({ extensions: ['.yml'], onlyMatching: true })).toEqual(['adir', 'zdir', 'b.yml']);
    const dimmed = viewEntries(list, { extensions: ['.yml'] }).filter((v) => !v.matches).map((v) => v.entry.name);
    expect(dimmed).toEqual(['A.csv']);
  });

  it('jumps to typed names', () => {
    const names = ['alpha', 'beta', 'bravo', 'charlie'];
    expect(typeAheadIndex(names, 'b', -1)).toBe(1);
    expect(typeAheadIndex(names, 'b', 1)).toBe(2); // same letter again: next match
    expect(typeAheadIndex(names, 'bb', 1)).toBe(2);
    expect(typeAheadIndex(names, 'br', 1)).toBe(2);
    expect(typeAheadIndex(names, 'b', 2)).toBe(1); // wraps
    expect(typeAheadIndex(names, 'x', 0)).toBe(-1);
    expect(typeAheadIndex([], 'a', 0)).toBe(-1);
  });
});

describe('selection', () => {
  const items: SelItem[] = [
    { path: '/d', selectable: false }, { path: '/a', selectable: true }, { path: '/b', selectable: true },
    { path: '/c', selectable: true }, { path: '/e', selectable: true },
  ];

  it('selects a single item on click (nothing for unselectable ones)', () => {
    expect(clickSelect(items, emptySelection(), 2, false).paths).toEqual(['/b']);
    expect(clickSelect(items, { paths: ['/b'], anchor: 2 }, 0, false).paths).toEqual([]);
    // modifiers are ignored in single mode
    expect(clickSelect(items, { paths: ['/b'], anchor: 2 }, 3, false, { ctrl: true }).paths).toEqual(['/c']);
  });

  it('toggles with ctrl and selects ranges with shift', () => {
    let s = clickSelect(items, emptySelection(), 1, true);
    s = clickSelect(items, s, 3, true, { ctrl: true });
    expect(s.paths).toEqual(['/a', '/c']);
    s = clickSelect(items, s, 1, true, { ctrl: true });
    expect(s.paths).toEqual(['/c']);
    s = clickSelect(items, { paths: ['/a'], anchor: 1 }, 3, true, { shift: true });
    expect(s.paths).toEqual(['/a', '/b', '/c']);
    // range from the anchor upwards, skipping the unselectable item
    s = clickSelect(items, { paths: ['/b'], anchor: 2 }, 0, true, { shift: true });
    expect(s.paths).toEqual(['/a', '/b']);
    expect(s.anchor).toBe(2);
    // ctrl+shift adds the range to the selection
    s = clickSelect(items, { paths: ['/e'], anchor: 1 }, 2, true, { shift: true, ctrl: true });
    expect(s.paths).toEqual(['/e', '/a', '/b']);
  });

  it('toggles checkboxes, selects all, keeps what is still shown', () => {
    expect(toggleSelect(items, { paths: ['/a'], anchor: 1 }, 2).paths).toEqual(['/a', '/b']);
    expect(selectAll(items).paths).toEqual(['/a', '/b', '/c', '/e']);
    expect(retainSelection(items.slice(0, 3), { paths: ['/a', '/c'], anchor: 4 })).toEqual({ paths: ['/a'], anchor: null });
  });

  it('moves the focus with clamping', () => {
    expect(moveFocus(5, -1, 1)).toBe(0);
    expect(moveFocus(5, -1, -1)).toBe(4);
    expect(moveFocus(5, 4, 1)).toBe(4);
    expect(moveFocus(5, 2, -10)).toBe(0);
    expect(moveFocus(0, 0, 1)).toBe(-1);
  });
});

describe('favorites', () => {
  it('parses the legacy list of dragged listing entries', () => {
    const legacy = JSON.stringify([
      { path: '/data/study', is_dir: true, name: 'study', is_real: true },
      { path: '/data/study/protocol.yml', is_dir: false, name: 'protocol.yml', is_real: true },
      { path: '/data', is_dir: true, name: '..', is_real: false }, // a dragged '..' entry
      { path: '/data/study/', is_dir: true, name: 'study', is_real: true }, // duplicate
      { name: 'no path' }, 42, null,
    ]);
    expect(parseFavorites(legacy)).toEqual([
      { path: '/data/study', name: 'study', is_dir: true },
      { path: '/data/study/protocol.yml', name: 'protocol.yml', is_dir: false },
      { path: '/data', name: 'data', is_dir: true },
    ]);
    expect(parseFavorites('not json')).toEqual([]);
    expect(parseFavorites(null)).toEqual([]);
    expect(parseFavorites(JSON.stringify(['/x/y']))).toEqual([{ path: '/x/y', name: 'y', is_dir: true }]);
  });

  it('round-trips the new format', () => {
    const list = [{ path: '/a', name: 'a', is_dir: true }];
    expect(parseFavorites(serializeFavorites(list))).toEqual(list);
  });

  it('migrates the legacy key once and keeps it', () => {
    const s = new MemoryStorage();
    s.setItem(LEGACY_FAVORITES_KEY, JSON.stringify([{ path: '/old', is_dir: true, name: 'old', is_real: true }]));
    expect(loadFavorites(s)).toEqual([{ path: '/old', name: 'old', is_dir: true }]);
    expect(JSON.parse(s.data[FAVORITES_STORAGE_KEY]).items).toEqual([{ path: '/old', name: 'old', is_dir: true }]);
    expect(s.data[LEGACY_FAVORITES_KEY]).toBeDefined();
    // the new key wins afterwards
    s.setItem(FAVORITES_STORAGE_KEY, serializeFavorites([]));
    expect(loadFavorites(s)).toEqual([]);
    expect(loadFavorites(new MemoryStorage())).toEqual([]);
    expect(loadFavorites(null)).toEqual([]);
  });

  it('adds and removes favorites', () => {
    let list = addFavorite([], { path: '/a/b/', is_dir: true });
    expect(list).toEqual([{ path: '/a/b', name: 'b', is_dir: true }]);
    list = addFavorite(list, { path: '/a/b', is_dir: true });
    expect(list).toHaveLength(1);
    expect(hasFavorite(list, '/a/b/')).toBe(true);
    expect(removeFavorite(list, '/a/b')).toEqual([]);
  });

  describe('store', () => {
    let storage: MemoryStorage;
    beforeEach(() => {
      storage = new MemoryStorage();
      setFavoritesStorage(storage);
      setActivePinia(createPinia());
    });

    it('toggles and persists', () => {
      const fav = useFavoritesStore();
      fav.toggle({ path: '/x', is_dir: true });
      expect(fav.has('/x')).toBe(true);
      expect(parseFavorites(storage.getItem(FAVORITES_STORAGE_KEY))).toEqual([{ path: '/x', name: 'x', is_dir: true }]);
      fav.toggle({ path: '/x', is_dir: true });
      expect(fav.items).toEqual([]);
      setFavoritesStorage(undefined);
    });
  });
});

describe('DirCache', () => {
  const tree: Record<string, FileEntry[]> = {
    '/': [e('/data', true)],
    '/data': [e('/data/empty', true), e('/data/a.yml'), e('/data/sub', true)],
    '/data/sub': [e('/data/sub/x.csv')],
  };
  function makeLister() {
    const calls: string[] = [];
    const lister = async (p: string) => {
      calls.push(p);
      if (p === '/boom') throw new Error('Permission denied');
      return [{ path: '/', name: '..', is_dir: true }, ...(tree[p] ?? [])];
    };
    return { calls, lister };
  }

  it('caches listings (and drops the .. entry), fresh asks again, expires', async () => {
    let now = 0;
    const { calls, lister } = makeLister();
    const c = new DirCache(lister, 1000, () => now);
    expect((await c.list('/data/')).map((x) => x.name)).toEqual(['empty', 'a.yml', 'sub']);
    await c.list('/data');
    expect(calls).toEqual(['/data']);
    await c.list('/data', true);
    expect(calls).toHaveLength(2);
    now = 5000;
    expect(c.peek('/data')).toBeUndefined();
    await c.list('/data');
    expect(calls).toHaveLength(3);
  });

  it('shares running requests', async () => {
    const { calls, lister } = makeLister();
    const c = new DirCache(lister);
    await Promise.all([c.list('/data'), c.list('/data')]);
    expect(calls).toEqual(['/data']);
  });

  it('probes folders, empty folders, files and missing paths', async () => {
    const c = new DirCache(makeLister().lister);
    expect((await c.probe('/data')).kind).toBe('dir');
    expect((await c.probe('/')).kind).toBe('dir');
    expect((await c.probe('/data/empty')).kind).toBe('dir');
    const f = await c.probe('/data/a.yml');
    expect(f).toMatchObject({ kind: 'file', parent: '/data', name: 'a.yml' });
    expect((await c.probe('/data/nope')).kind).toBe('missing');
    expect((await c.probe('/nope/deeper')).kind).toBe('missing');
    await expect(c.probe('/boom')).rejects.toThrow('Permission denied');
    expect(await c.isFolder('/boom')).toBe(false);
    expect(await c.isFolder('/data/sub')).toBe(true);
  });
});
