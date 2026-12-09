import { describe, it, expect, vi } from 'vitest';

// geometry.ts pulls in the vtk.js rendering stack, which needs a browser: stub what it touches at import time.
vi.mock('@kitware/vtk.js/Rendering/Profiles/Geometry', () => ({}));
vi.mock('@kitware/vtk.js/Rendering/Misc/FullScreenRenderWindow', () => ({ default: {} }));
vi.mock('@kitware/vtk.js/Interaction/UI/FPSMonitor', () => ({ default: {} }));

import { parseLegacyVtk, isLegacyVtk, baseName, GEOMETRY_EXTENSIONS } from 'src/components/legacyVtk';
import { Geometry, legacyToPolyData, parseLegacyVtk as reexported } from 'src/components/geometry';
import vtkXMLPolyDataWriter from '@kitware/vtk.js/IO/XML/XMLPolyDataWriter';

// Files written by dtiplayground.dmri.common.fibers.write_fibers (as EXTRACT_Profile writeFiberFiles does):
// two fibers (3 and 2 points) with point data FA (last value NaN) and ArcLength.
const BINARY_42 = 'IyB2dGsgRGF0YUZpbGUgVmVyc2lvbiA0LjIKdnRrIG91dHB1dApCSU5BUlkKREFUQVNFVCBQT0xZREFUQQpQT0lOVFMgNSBmbG9hdAoAAAAAAAAAAAAAAAA/gAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAP4AAAAAAAAA/gAAAP4AAAAAAAAAKTElORVMgMiA3CgAAAAMAAAAAAAAAAQAAAAIAAAACAAAAAwAAAAQKUE9JTlRfREFUQSA1CkZJRUxEIEZpZWxkRGF0YSAyCkZBIDEgNSBmbG9hdAo9zMzNPkzMzT6ZmZo+zMzNf8AAAApBcmNMZW5ndGggMSA1IGZsb2F0Cr+AAAAAAAAAP4AAAL8AAAA/AAAACg==';
const ASCII_42 = 'IyB2dGsgRGF0YUZpbGUgVmVyc2lvbiA0LjIKdnRrIG91dHB1dApBU0NJSQpEQVRBU0VUIFBPTFlEQVRBClBPSU5UUyA1IGZsb2F0CjAgMCAwIDEgMCAwIDIgMCAwIAowIDEgMCAxIDEgMCAKTElORVMgMiA3CjMgMCAxIDIgCjIgMyA0IAoKUE9JTlRfREFUQSA1CkZJRUxEIEZpZWxkRGF0YSAyCkZBIDEgNSBmbG9hdAowLjEgMC4yIDAuMyAwLjQgbmFuIApBcmNMZW5ndGggMSA1IGZsb2F0Ci0xIDAgMSAtMC41IDAuNSAK';
// The same data re-written by VTK 9 with the default file version 5.1 (OFFSETS/CONNECTIVITY, int64)
const BINARY_51 = 'IyB2dGsgRGF0YUZpbGUgVmVyc2lvbiA1LjEKdnRrIG91dHB1dApCSU5BUlkKREFUQVNFVCBQT0xZREFUQQpQT0lOVFMgNSBmbG9hdAoAAAAAAAAAAAAAAAA/gAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAP4AAAAAAAAA/gAAAP4AAAAAAAAAKTElORVMgMyA1Ck9GRlNFVFMgdnRrdHlwZWludDY0CgAAAAAAAAAAAAAAAAAAAAMAAAAAAAAABQpDT05ORUNUSVZJVFkgdnRrdHlwZWludDY0CgAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAgAAAAAAAAADAAAAAAAAAAQKUE9JTlRfREFUQSA1CkZJRUxEIEZpZWxkRGF0YSAyCkZBIDEgNSBmbG9hdAo9zMzNPkzMzT6ZmZo+zMzNf8AAAApBcmNMZW5ndGggMSA1IGZsb2F0Cr+AAAAAAAAAP4AAAL8AAAA/AAAACg==';

function buffer(b64: string): ArrayBuffer {
  const bytes = Buffer.from(b64, 'base64');
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

function expectFiberData(d: ReturnType<typeof parseLegacyVtk>) {
  expect(Array.from(d.points)).toEqual([0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 1, 0, 1, 1, 0]);
  expect(Array.from(d.lines!)).toEqual([3, 0, 1, 2, 2, 3, 4]);
  expect(d.pointData.map((a) => a.name)).toEqual(['FA', 'ArcLength']);
  const fa = Array.from(d.pointData[0].values);
  expect(fa.slice(0, 4).map((v) => Math.round(v * 10) / 10)).toEqual([0.1, 0.2, 0.3, 0.4]);
  expect(Number.isNaN(fa[4])).toBe(true);
  expect(Array.from(d.pointData[1].values)).toEqual([-1, 0, 1, -0.5, 0.5]);
  expect(d.pointData.every((a) => a.numberOfComponents === 1)).toBe(true);
  expect(d.cellData).toEqual([]);
}

describe('parseLegacyVtk', () => {
  it('reads binary legacy VTK 4.2 fiber files', () => {
    expect(isLegacyVtk(buffer(BINARY_42))).toBe(true);
    expectFiberData(parseLegacyVtk(buffer(BINARY_42)));
  });
  it('reads ASCII legacy VTK 4.2 fiber files', () => {
    expectFiberData(parseLegacyVtk(buffer(ASCII_42)));
  });
  it('reads binary legacy VTK 5.1 (offsets/connectivity) files', () => {
    expectFiberData(parseLegacyVtk(buffer(BINARY_51)));
  });
  it('reads SCALARS with a lookup table, VECTORS and CELL_DATA', () => {
    const text = [
      '# vtk DataFile Version 3.0', 'test', 'ASCII', 'DATASET POLYDATA',
      'POINTS 2 double', '0 0 0', '1 1 1',
      'LINES 1 3', '2 0 1',
      'POINT_DATA 2', 'SCALARS my%20value float 1', 'LOOKUP_TABLE default', '5 6',
      'VECTORS dir float', '1 0 0 0 1 0',
      'CELL_DATA 1', 'SCALARS id int', 'LOOKUP_TABLE default', '7', '',
    ].join('\n');
    const d = parseLegacyVtk(new TextEncoder().encode(text).buffer as ArrayBuffer);
    expect(d.points).toBeInstanceOf(Float64Array);
    expect(d.pointData.map((a) => [a.name, a.numberOfComponents, Array.from(a.values)])).toEqual([
      ['my value', 1, [5, 6]], ['dir', 3, [1, 0, 0, 0, 1, 0]],
    ]);
    expect(d.cellData.map((a) => [a.name, Array.from(a.values)])).toEqual([['id', [7]]]);
  });
  it('rejects other data sets and non-VTK files', () => {
    const grid = '# vtk DataFile Version 4.2\nx\nASCII\nDATASET STRUCTURED_POINTS\n';
    expect(() => parseLegacyVtk(new TextEncoder().encode(grid).buffer as ArrayBuffer)).toThrow(/POLYDATA/);
    const xml = new TextEncoder().encode('<?xml version="1.0"?><VTKFile type="PolyData">').buffer as ArrayBuffer;
    expect(isLegacyVtk(xml)).toBe(false);
    expect(() => parseLegacyVtk(xml)).toThrow();
  });
  it('rejects truncated binary files', () => {
    const b = buffer(BINARY_42);
    expect(() => parseLegacyVtk(b.slice(0, 120))).toThrow(/truncated/);
  });
});

describe('legacyToPolyData', () => {
  it('builds a vtkPolyData whose point arrays feed the colour-by options', () => {
    const pd = legacyToPolyData(parseLegacyVtk(buffer(BINARY_42)));
    expect(pd.getNumberOfPoints()).toBe(5);
    expect(pd.getLines().getNumberOfCells()).toBe(2);
    expect(pd.getPointData().getArrays().map((a: any) => a.getName())).toEqual(['FA', 'ArcLength']);
    expect(pd.getPointData().getArrayByName('ArcLength').getRange()).toEqual([-1, 1]);
  });
});

// Geometry.parseGeometry without the render window (it only uses vtk.js readers).
function parseGeometry(contents: ArrayBuffer): any {
  return Geometry.prototype.parseGeometry.call({}, contents);
}
const encode = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

// Hand-written ASCII .vtp: one polyline of 3 points with point data FA and cell data id.
const ASCII_VTP = `<?xml version="1.0"?>
<VTKFile type="PolyData" version="0.1" byte_order="LittleEndian">
  <PolyData>
    <Piece NumberOfPoints="3" NumberOfVerts="0" NumberOfLines="1" NumberOfStrips="0" NumberOfPolys="0">
      <PointData Scalars="FA">
        <DataArray type="Float32" Name="FA" format="ascii">0.25 0.5 0.75</DataArray>
      </PointData>
      <CellData>
        <DataArray type="Int32" Name="id" format="ascii">7</DataArray>
      </CellData>
      <Points>
        <DataArray type="Float32" NumberOfComponents="3" format="ascii">0 0 0 1 0 0 2 1 0</DataArray>
      </Points>
      <Lines>
        <DataArray type="Int32" Name="connectivity" format="ascii">0 1 2</DataArray>
        <DataArray type="Int32" Name="offsets" format="ascii">3</DataArray>
      </Lines>
    </Piece>
  </PolyData>
</VTKFile>
`;

describe('Geometry.parseGeometry (vtk.js readers)', () => {
  it('reads an ASCII .vtp file', () => {
    const pd = parseGeometry(encode(ASCII_VTP));
    expect(pd.isA('vtkPolyData')).toBe(true);
    expect(Array.from(pd.getPoints().getData())).toEqual([0, 0, 0, 1, 0, 0, 2, 1, 0]);
    expect(Array.from(pd.getLines().getData())).toEqual([3, 0, 1, 2]);
    expect(pd.getPointData().getArrayByName('FA').getRange()).toEqual([0.25, 0.75]);
    expect(pd.getPointData().getScalars().getName()).toBe('FA');
    expect(Array.from(pd.getCellData().getArrayByName('id').getData())).toEqual([7]);
  });
  it('reads a binary (zlib) .vtp written by vtk.js from a legacy fiber file', () => {
    const legacy = legacyToPolyData(parseLegacyVtk(buffer(BINARY_42)));
    const writer = vtkXMLPolyDataWriter.newInstance();
    const xml = writer.write(legacy) as string;
    expect(xml).toContain('vtkZLibDataCompressor');
    const pd = parseGeometry(encode(xml));
    expect(Array.from(pd.getPoints().getData())).toEqual([0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 1, 0, 1, 1, 0]);
    expect(Array.from(pd.getLines().getData())).toEqual([3, 0, 1, 2, 2, 3, 4]);
    expect(pd.getPointData().getArrays().map((a: any) => a.getName())).toEqual(['FA', 'ArcLength']);
    expect(Array.from(pd.getPointData().getArrayByName('ArcLength').getData())).toEqual([-1, 0, 1, -0.5, 0.5]);
  });
  it('reads legacy .vtk files through legacyToPolyData', () => {
    const pd = parseGeometry(buffer(BINARY_51));
    expect(pd.isA('vtkPolyData')).toBe(true);
    expect(pd.getLines().getNumberOfCells()).toBe(2);
    expect(pd.getBounds()).toEqual([0, 2, 0, 1, 0, 0]);
  });
  it('rejects XML that is not polydata', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const image = '<?xml version="1.0"?><VTKFile type="ImageData" version="0.1" byte_order="LittleEndian"><ImageData/></VTKFile>';
    expect(() => parseGeometry(encode(image))).toThrow(/Not a readable VTK polydata/);
    spy.mockRestore();
  });
});

describe('helpers', () => {
  it('geometry.ts re-exports the pure reader', () => {
    expect(reexported).toBe(parseLegacyVtk);
  });
  it('baseName and readable extensions', () => {
    expect(baseName('/data/out/FA/tract/s1_tract_FA_profile.vtk')).toBe('s1_tract_FA_profile.vtk');
    expect(GEOMETRY_EXTENSIONS).toEqual(['.vtp', '.vtk']);
  });
});
