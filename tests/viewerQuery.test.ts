import { describe, it, expect } from 'vitest';
import { parseViewerQuery, selectTractFiles, splitPath, TAB_DWI, TAB_TRACT } from 'src/pages/dmriviewer/viewerQuery';

describe('parseViewerQuery', () => {
  it('ignores queries without viewer parameters', () => {
    expect(parseViewerQuery({})).toEqual({ kind: 'none' });
    expect(parseViewerQuery({ other: 'x' })).toEqual({ kind: 'none' });
  });
  it('reads a DWI link', () => {
    expect(parseViewerQuery({ tab: 'dwi', file: '/data/s1/dwi.nrrd' })).toEqual({ kind: 'dwi', tab: TAB_DWI, file: '/data/s1/dwi.nrrd' });
    expect(parseViewerQuery({ tab: 'DWI', file: ' /d/FA.nii.gz ' })).toEqual({ kind: 'dwi', tab: TAB_DWI, file: '/d/FA.nii.gz' });
    expect(parseViewerQuery({ file: '/d/x.NII' })).toMatchObject({ kind: 'dwi', file: '/d/x.NII' });
    expect(parseViewerQuery({ tab: 'dwi' })).toEqual({ kind: 'dwi', tab: TAB_DWI, file: '' });
    expect(parseViewerQuery({ tab: ['dwi', 'tract'], file: ['/a.nhdr', null] })).toMatchObject({ kind: 'dwi', file: '/a.nhdr' });
  });
  it('rejects bad DWI paths', () => {
    expect(parseViewerQuery({ tab: 'dwi', file: 'rel/dwi.nrrd' })).toMatchObject({ kind: 'error', tab: TAB_DWI });
    expect(parseViewerQuery({ tab: 'dwi', file: '/a/../dwi.nrrd' })).toMatchObject({ kind: 'error' });
    const r = parseViewerQuery({ tab: 'dwi', file: '/d/tract.vtk' });
    expect(r.kind).toBe('error');
    expect((r as any).message).toMatch(/NIfTI\/NRRD/);
  });
  it('reads a tract link', () => {
    expect(parseViewerQuery({ tab: 'tract', folder: '/out/tracts/' })).toEqual({ kind: 'tract', tab: TAB_TRACT, folder: '/out/tracts', files: [] });
    expect(parseViewerQuery({ tab: 'tract', folder: '/out', files: 'a.vtk, b.vtp,,a.vtk' }))
      .toEqual({ kind: 'tract', tab: TAB_TRACT, folder: '/out', files: ['a.vtk', 'b.vtp'] });
    expect(parseViewerQuery({ folder: '/' })).toEqual({ kind: 'tract', tab: TAB_TRACT, folder: '/', files: [] });
    expect(parseViewerQuery({ tab: 'tract' })).toEqual({ kind: 'tract', tab: TAB_TRACT, folder: '', files: [] });
  });
  it('rejects bad tract links', () => {
    expect(parseViewerQuery({ tab: 'tract', folder: 'out' })).toMatchObject({ kind: 'error', tab: TAB_TRACT });
    expect(parseViewerQuery({ tab: 'tract', folder: '/out', files: 'x/a.vtk' })).toMatchObject({ kind: 'error' });
    expect(parseViewerQuery({ tab: 'tract', folder: '/out', files: '..' })).toMatchObject({ kind: 'error' });
    expect(parseViewerQuery({ tab: 'tract', files: 'a.vtk' })).toMatchObject({ kind: 'error' });
    expect(parseViewerQuery({ tab: 'surface' })).toMatchObject({ kind: 'error', tab: null });
  });
});

describe('selectTractFiles', () => {
  const names = ['b.vtk', 'a.vtp', 'notes.txt', 'c.VTK'];
  it('opens all fiber files of a small folder', () => {
    expect(selectTractFiles(names, [])).toEqual({ open: ['a.vtp', 'b.vtk', 'c.VTK'], missing: [], available: 3, tooMany: false });
  });
  it('lets the user pick in a large folder', () => {
    expect(selectTractFiles(names, [], 2)).toEqual({ open: [], missing: [], available: 3, tooMany: true });
  });
  it('opens the requested files and reports missing ones', () => {
    expect(selectTractFiles(names, ['b.vtk', 'x.vtk', 'notes.txt'], 2))
      .toEqual({ open: ['b.vtk'], missing: ['x.vtk', 'notes.txt'], available: 3, tooMany: false });
  });
  it('handles empty folders', () => {
    expect(selectTractFiles(['readme'], [])).toEqual({ open: [], missing: [], available: 0, tooMany: false });
  });
});

describe('splitPath', () => {
  it('splits parent and name', () => {
    expect(splitPath('/a/b/c.nii')).toEqual(['/a/b', 'c.nii']);
    expect(splitPath('/c.nii')).toEqual(['/', 'c.nii']);
  });
});
