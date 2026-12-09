// Pure helpers for VTK polydata files. No vtk.js import, so they can be used without loading
// the vtk.js rendering stack (see geometry.ts).

// File extensions the Geometry can read (XML polydata and legacy VTK polydata).
export const GEOMETRY_EXTENSIONS = ['.vtp', '.vtk'];

// Base name of a path or URL ("/a/b/c.vtk" -> "c.vtk").
export function baseName(path: string): string {
  const parts = String(path).split(/[\\/]/);
  return parts[parts.length - 1] || String(path);
}

// ----------------------------------------------------------------------------
// Legacy VTK (.vtk) polydata reader, ASCII and BINARY (big-endian), file versions <= 4.2 and 5.x
// (OFFSETS/CONNECTIVITY cells). vtk.js only ships an ASCII legacy reader, and the fiber files
// DTIPlayground writes (fibers.write_fibers, e.g. EXTRACT_Profile writeFiberFiles) are binary 4.2.
// Pure function (no rendering), see legacyToPolyData in geometry.ts for the vtk.js conversion.

type NumericArray = Uint8Array | Int8Array | Uint16Array | Int16Array | Uint32Array | Int32Array | Float32Array | Float64Array;

export interface LegacyArray {
  name: string;
  values: NumericArray;
  numberOfComponents: number;
}

export interface LegacyPolyData {
  points: Float32Array | Float64Array;
  // cells in the legacy layout [n, id_1..id_n, n, ...]
  verts: Uint32Array | null;
  lines: Uint32Array | null;
  polys: Uint32Array | null;
  strips: Uint32Array | null;
  pointData: LegacyArray[];
  cellData: LegacyArray[];
}

const LEGACY_TYPES: Record<string, { size: number, make: (n: number) => NumericArray, get: (v: DataView, o: number) => number }> = {
  unsigned_char: { size: 1, make: (n) => new Uint8Array(n), get: (v, o) => v.getUint8(o) },
  char: { size: 1, make: (n) => new Int8Array(n), get: (v, o) => v.getInt8(o) },
  unsigned_short: { size: 2, make: (n) => new Uint16Array(n), get: (v, o) => v.getUint16(o) },
  short: { size: 2, make: (n) => new Int16Array(n), get: (v, o) => v.getInt16(o) },
  unsigned_int: { size: 4, make: (n) => new Uint32Array(n), get: (v, o) => v.getUint32(o) },
  int: { size: 4, make: (n) => new Int32Array(n), get: (v, o) => v.getInt32(o) },
  vtkidtype: { size: 4, make: (n) => new Int32Array(n), get: (v, o) => v.getInt32(o) }, // written as int
  unsigned_long: { size: 8, make: (n) => new Float64Array(n), get: (v, o) => v.getUint32(o) * 4294967296 + v.getUint32(o + 4) },
  long: { size: 8, make: (n) => new Float64Array(n), get: (v, o) => v.getInt32(o) * 4294967296 + v.getUint32(o + 4) },
  vtktypeuint64: { size: 8, make: (n) => new Float64Array(n), get: (v, o) => v.getUint32(o) * 4294967296 + v.getUint32(o + 4) },
  vtktypeint64: { size: 8, make: (n) => new Float64Array(n), get: (v, o) => v.getInt32(o) * 4294967296 + v.getUint32(o + 4) },
  float: { size: 4, make: (n) => new Float32Array(n), get: (v, o) => v.getFloat32(o) },
  double: { size: 8, make: (n) => new Float64Array(n), get: (v, o) => v.getFloat64(o) },
};

export function isLegacyVtk(buffer: ArrayBuffer): boolean {
  const head = new TextDecoder('latin1').decode(new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 64)));
  return /^\s*#\s*vtk\s+DataFile/i.test(head);
}

function decodeLegacyName(name: string): string {
  // VTK writes special characters (spaces, ...) as %XX
  return name.replace(/%([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

class LegacyCursor {
  bytes: Uint8Array;
  view: DataView;
  pos = 0;
  binary = false;
  constructor(buffer: ArrayBuffer) {
    this.bytes = new Uint8Array(buffer);
    this.view = new DataView(buffer);
  }
  eof() { return this.pos >= this.bytes.length; }
  // next line (without line ending), null at the end of the file
  readLine(): string | null {
    if (this.eof()) return null;
    const start = this.pos;
    let end = this.bytes.indexOf(10, start);
    if (end < 0) end = this.bytes.length;
    this.pos = end + 1;
    let s = '';
    for (let i = start; i < end; i += 1) s += String.fromCharCode(this.bytes[i]);
    return s.replace(/\r$/, '');
  }
  // next non-blank line, trimmed
  nextLine(): string | null {
    for (;;) {
      const l = this.readLine();
      if (l === null) return null;
      if (l.trim() !== '') return l.trim();
    }
  }
  peekLine(): string | null {
    const p = this.pos;
    const l = this.nextLine();
    this.pos = p;
    return l;
  }
  readValues(type: string, count: number): NumericArray {
    const t = LEGACY_TYPES[type.toLowerCase()];
    if (!t) throw new Error(`Unsupported legacy VTK data type: ${type}`);
    const out = t.make(count);
    if (this.binary) {
      const nbytes = t.size * count;
      if (this.pos + nbytes > this.bytes.length) throw new Error('Legacy VTK file is truncated');
      for (let i = 0, o = this.pos; i < count; i += 1, o += t.size) out[i] = t.get(this.view, o);
      this.pos += nbytes;
      if (this.bytes[this.pos] === 13) this.pos += 1;
      if (this.bytes[this.pos] === 10) this.pos += 1;
    } else {
      for (let i = 0; i < count; i += 1) {
        const tok = this.readToken();
        if (tok === null) throw new Error('Legacy VTK file is truncated');
        out[i] = Number(tok);
      }
    }
    return out;
  }
  readToken(): string | null {
    const b = this.bytes;
    while (this.pos < b.length && b[this.pos] <= 32) this.pos += 1;
    if (this.pos >= b.length) return null;
    const start = this.pos;
    while (this.pos < b.length && b[this.pos] > 32) this.pos += 1;
    let s = '';
    for (let i = start; i < this.pos; i += 1) s += String.fromCharCode(b[i]);
    return s;
  }
  // skip a METADATA block (lines up to the next blank line)
  skipMetadata() {
    if (!/^METADATA\b/i.test(this.peekLine() || '')) return;
    this.nextLine();
    for (;;) {
      const l = this.readLine();
      if (l === null || l.trim() === '') return;
    }
  }
}

function toLegacyCells(offsets: NumericArray, connectivity: NumericArray): Uint32Array {
  const nCells = Math.max(0, offsets.length - 1);
  const out = new Uint32Array(nCells + connectivity.length);
  let k = 0;
  for (let c = 0; c < nCells; c += 1) {
    const s = offsets[c];
    const e = offsets[c + 1];
    out[k++] = e - s;
    for (let i = s; i < e; i += 1) out[k++] = connectivity[i];
  }
  return out;
}

export function parseLegacyVtk(buffer: ArrayBuffer): LegacyPolyData {
  const c = new LegacyCursor(buffer);
  const version = c.readLine();
  if (!version || !/^\s*#\s*vtk\s+DataFile/i.test(version)) throw new Error('Not a legacy VTK file');
  c.readLine(); // title
  const format = (c.nextLine() || '').toUpperCase();
  if (format !== 'ASCII' && format !== 'BINARY') throw new Error(`Unknown legacy VTK format: ${format}`);
  c.binary = format === 'BINARY';
  const dataset = (c.nextLine() || '').split(/\s+/);
  if (dataset[0].toUpperCase() !== 'DATASET' || (dataset[1] || '').toUpperCase() !== 'POLYDATA') {
    throw new Error(`Only POLYDATA legacy VTK files are supported (${dataset.join(' ')})`);
  }
  const out: LegacyPolyData = { points: new Float32Array(0), verts: null, lines: null, polys: null, strips: null, pointData: [], cellData: [] };
  const cellKeys: Record<string, 'verts' | 'lines' | 'polys' | 'strips'> = {
    VERTICES: 'verts', LINES: 'lines', POLYGONS: 'polys', TRIANGLE_STRIPS: 'strips',
  };
  let numPoints = 0;
  let numCells = 0;
  let target: LegacyArray[] | null = null;
  let count = 0; // tuples of the current POINT_DATA / CELL_DATA section
  const add = (name: string, values: NumericArray, numberOfComponents: number) => {
    if (!target) throw new Error(`Data array ${name} outside POINT_DATA/CELL_DATA`);
    target.push({ name: decodeLegacyName(name), values, numberOfComponents });
  };
  for (;;) {
    const line = c.nextLine();
    if (line === null) break;
    const w = line.split(/\s+/);
    const key = w[0].toUpperCase();
    if (key === 'POINTS') {
      numPoints = Number(w[1]);
      const pts = c.readValues(w[2], 3 * numPoints);
      out.points = pts instanceof Float64Array ? pts : Float32Array.from(pts);
    } else if (cellKeys[key]) {
      const n = Number(w[1]);
      const size = Number(w[2]);
      if (/^OFFSETS\b/i.test(c.peekLine() || '')) { // file version 5.x
        const offType = (c.nextLine() || '').split(/\s+/)[1];
        const offsets = c.readValues(offType, n);
        const connLine = (c.nextLine() || '').split(/\s+/);
        if (connLine[0].toUpperCase() !== 'CONNECTIVITY') throw new Error('Legacy VTK: CONNECTIVITY expected');
        const conn = c.readValues(connLine[1], size);
        out[cellKeys[key]] = toLegacyCells(offsets, conn);
        numCells += Math.max(0, n - 1);
      } else {
        out[cellKeys[key]] = Uint32Array.from(c.readValues('int', size));
        numCells += n;
      }
    } else if (key === 'POINT_DATA' || key === 'CELL_DATA') {
      count = Number(w[1]);
      target = key === 'POINT_DATA' ? out.pointData : out.cellData;
    } else if (key === 'SCALARS') {
      const nc = w[3] ? Number(w[3]) : 1;
      if (/^LOOKUP_TABLE\b/i.test(c.peekLine() || '')) c.nextLine();
      add(w[1], c.readValues(w[2], count * nc), nc);
    } else if (key === 'COLOR_SCALARS') {
      const nc = Number(w[2]);
      add(w[1], c.readValues(c.binary ? 'unsigned_char' : 'float', count * nc), nc);
    } else if (key === 'VECTORS' || key === 'NORMALS') {
      add(w[1], c.readValues(w[2], count * 3), 3);
    } else if (key === 'TENSORS' || key === 'TENSORS6') {
      const nc = key === 'TENSORS' ? 9 : 6;
      add(w[1], c.readValues(w[2], count * nc), nc);
    } else if (key === 'TEXTURE_COORDINATES') {
      const nc = Number(w[2]);
      add(w[1], c.readValues(w[3], count * nc), nc);
    } else if (key === 'LOOKUP_TABLE') {
      c.readValues(c.binary ? 'unsigned_char' : 'float', 4 * Number(w[2]));
    } else if (key === 'FIELD') {
      const nArrays = Number(w[2]);
      const fieldTarget = target;
      for (let i = 0; i < nArrays; i += 1) {
        const a = (c.nextLine() || '').split(/\s+/);
        const [name, nc, nt, type] = [a[0], Number(a[1]), Number(a[2]), a[3]];
        if (a[0].toUpperCase() === 'NULL_ARRAY') continue;
        const values = c.readValues(type, nc * nt);
        c.skipMetadata();
        // FIELD outside POINT_DATA/CELL_DATA is dataset field data: ignored
        if (fieldTarget) fieldTarget.push({ name: decodeLegacyName(name), values, numberOfComponents: nc });
      }
    } else if (key === 'METADATA') {
      for (;;) {
        const l = c.readLine();
        if (l === null || l.trim() === '') break;
      }
    } else {
      throw new Error(`Unsupported legacy VTK keyword: ${w[0]}`);
    }
    if (key !== 'FIELD') c.skipMetadata();
  }
  // keep arrays whose size matches the data set
  out.pointData = out.pointData.filter((a) => a.values.length === numPoints * a.numberOfComponents);
  out.cellData = out.cellData.filter((a) => a.values.length === numCells * a.numberOfComponents);
  return out;
}
