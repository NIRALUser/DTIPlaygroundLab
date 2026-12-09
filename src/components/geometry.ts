import '@kitware/vtk.js/Rendering/Profiles/Geometry';
import { debounce } from '@kitware/vtk.js/macros';
import HttpDataAccessHelper from '@kitware/vtk.js/IO/Core/DataAccessHelper/HttpDataAccessHelper';
import vtkActor from '@kitware/vtk.js/Rendering/Core/Actor';
import vtkScalarBarActor from '@kitware/vtk.js/Rendering/Core/ScalarBarActor';
import vtkColorMaps from '@kitware/vtk.js/Rendering/Core/ColorTransferFunction/ColorMaps';
import vtkColorTransferFunction from '@kitware/vtk.js/Rendering/Core/ColorTransferFunction';
import vtkFullScreenRenderWindow from '@kitware/vtk.js/Rendering/Misc/FullScreenRenderWindow';
import vtkMapper from '@kitware/vtk.js/Rendering/Core/Mapper';
import vtkURLExtract from '@kitware/vtk.js/Common/Core/URLExtract';
import vtkXMLPolyDataReader from '@kitware/vtk.js/IO/XML/XMLPolyDataReader';
import vtkFPSMonitor from '@kitware/vtk.js/Interaction/UI/FPSMonitor';
import vtkPolyData from '@kitware/vtk.js/Common/DataModel/PolyData';
import vtkDataArray from '@kitware/vtk.js/Common/Core/DataArray';

// Force DataAccessHelper to have access to various data source
import '@kitware/vtk.js/IO/Core/DataAccessHelper/HtmlDataAccessHelper';
import '@kitware/vtk.js/IO/Core/DataAccessHelper/JSZipDataAccessHelper';

import {
  ColorMode,
  ScalarMode,
} from '@kitware/vtk.js/Rendering/Core/Mapper/Constants';

// File extensions the Geometry can read (XML polydata and legacy VTK polydata).
export const GEOMETRY_EXTENSIONS = ['.vtp', '.vtk'];

// Base name of a path or URL ("/a/b/c.vtk" -> "c.vtk").
export function baseName(path: string): string {
  const parts = String(path).split(/[\\/]/);
  return parts[parts.length - 1] || String(path);
}

interface PipelineEntry {
  name: string;
  actor: any;
  mapper: any;
  source: any;
  activeArray: any;
  visible: boolean;
}

export class Geometry {
  container: Element;
  background: any;
  pipeline: Record<string, PipelineEntry>;
  style: any;
  scalarBarActor: any;
  userParams: any;
  autoInit: boolean;
  selectorClass: any;

  fullScreenRenderWindow: any;
  renderer: any;
  renderWindow: any;
  fpsMonitor: any;
  fpsElm: any;
  lutName: string;
  field: string;
  vtpReader: any;
  vtkMapper: any;

  lookupTable: any;
  colorPresets: any[];
  componentOptionList: any[];
  representationList: any[];
  colorByOptions: any[];
  datasetNames: string[] = [];
  dataRange;
  // First loaded data set; the controls apply to all loaded data sets (see pipeline).
  actor;
  scalars;
  preset: string;
  source: any;
  mapper: any;
  activeArray: any;
  loadGeneration = 0; // bumped by load()/clear(); stale async loads compare against it
  // Current display settings, applied to data sets that finish loading later
  colorByState = ':';
  componentState = -1;
  representationState = '1:2:0';
  opacityState = 100;

  constructor(container: Element, userparams: any) {
    this.container = container;
    this.userParams = userparams || vtkURLExtract.extractURLParameters();   
    this.colorPresets = [];
    this.componentOptionList = [];
    this.representationList = [];
    this.colorByOptions = [];
    this.pipeline = {};
    this.initialize();
    this.prepare(); 
  }

  initialize() {
    this.background = [255,255,255];
    this.pipeline = {};
    this.style = {};
    this.autoInit = false;
    
    this.selectorClass =
      this.background.length === 3 && this.background.reduce((a, b) => a + b, 0) < 1.5
        ? this.style.dark
        : this.style.light; 
    this.lutName = this.userParams.lut || 'erdc_rainbow_bright';
    this.preset = this.lutName;
    // field
    this.field = this.userParams.field || '';

  }

  prepare() {
    this.fpsMonitor = vtkFPSMonitor.newInstance();
    this.fpsElm = this.fpsMonitor.getFpsMonitorContainer();
    this.fpsElm.classList.add(this.style.fpsMonitor);
    this.lookupTable = vtkColorTransferFunction.newInstance();
    this.dataRange = [0, 1];
  }
  setBackground(color: []) {
    this.background = color;
    if(this.fullScreenRenderWindow) {
      this.fullScreenRenderWindow.setBackground(color);
      this.renderWindow.render();
    }
  }
  updateCamera(camera: any) {
    ['zoom', 'pitch', 'elevation', 'yaw', 'azimuth', 'roll', 'dolly'].forEach(
      (key) => {
        if (this.userParams[key]) {
          camera[key](this.userParams[key]);
        }
        this.renderWindow.render();
      }
    );
  }
  entries(): PipelineEntry[] {
    return Object.values(this.pipeline);
  }
  // Release the current render window (and its WebGL context) before creating a new one.
  destroyViewer() {
    if (!this.fullScreenRenderWindow) return;
    window.removeEventListener('resize', this.fullScreenRenderWindow.resize);
    this.renderWindow.getInteractor().unbindEvents();
    this.fullScreenRenderWindow.delete();
    this.fullScreenRenderWindow = null;
    this.renderer = null;
    this.renderWindow = null;
    this.actor = null;
    this.mapper = null;
    this.source = null;
    this.activeArray = null;
    this.pipeline = {};
    this.datasetNames = [];
    this.colorByOptions = [];
    this.componentOptionList = [];
  }
  clear() {
    this.loadGeneration += 1;
    this.destroyViewer();
    this.emptyContainer();
  }
  emptyContainer() {
    this.fpsMonitor.setContainer(null);
    while (this.container.firstChild) {
      this.container.removeChild(this.container.firstChild);
    }
  }
  createViewer() {
      this.destroyViewer();
      this.fullScreenRenderWindow = vtkFullScreenRenderWindow.newInstance({
        background: this.background,
        rootContainer: this.container,
        containerStyle: {  height: '100%', width: '100%', position: 'flex' },
      });
      this.renderer = this.fullScreenRenderWindow.getRenderer();
      this.renderWindow = this.fullScreenRenderWindow.getRenderWindow();
      this.renderWindow.getInteractor().setDesiredUpdateRate(15);

      this.scalarBarActor = vtkScalarBarActor.newInstance();
      this.scalarBarActor.setVisibility(false);
      this.renderer.addActor(this.scalarBarActor);

      // One lookup table shared by all data sets of a load: same colour scale for all
      this.lookupTable = vtkColorTransferFunction.newInstance();
      this.dataRange = [0, 1];
      this.scalarBarActor.setScalarsToColors(this.lookupTable);
      const debouncedRender = debounce(this.renderWindow.render, 10);
      this.lookupTable.onModified(debouncedRender, -1);

      if (this.userParams.fps) {
        if (Array.isArray(this.userParams.fps)) {
          this.fpsMonitor.setMonitorVisibility(...this.userParams.fps);
          if (this.userParams.fps.length === 4) {
            this.fpsMonitor.setOrientation(this.userParams.fps[3]);
          }
        }
        this.fpsMonitor.setRenderWindow(this.renderWindow);
        this.fpsMonitor.setContainer(this.container);
        this.fullScreenRenderWindow.setResizeCallback(this.fpsMonitor.update);
      }      

  }

  applyPreset(presetName) {
    this.preset = presetName;
    const preset = vtkColorMaps.getPresetByName(presetName);
    this.lookupTable.applyColorMap(preset);
    this.lookupTable.setMappingRange(this.dataRange[0], this.dataRange[1]);
    this.lookupTable.updateRange();
    if (this.renderWindow) this.renderWindow.render();
  }

  // Apply the visibility part of the representation and the per data set visibility.
  applyVisibility() {
    const visible = Number(this.representationState.split(':')[0]) !== 0;
    this.entries().forEach((p) => p.actor.setVisibility(visible && p.visible));
  }
  setDatasetVisibility(name: string, visible: boolean) {
    const p = this.pipeline[name];
    if (!p) return;
    p.visible = visible;
    this.applyVisibility();
    this.renderWindow.render();
  }
  isDatasetVisible(name: string): boolean {
    return !!this.pipeline[name]?.visible;
  }

  updateRepresentation(rep) {
      this.representationState = rep;
      const [, representation, edgeVisibility] = rep
        .split(':')
        .map(Number);
      this.entries().forEach((p) => p.actor.getProperty().set({ representation, edgeVisibility }));
      this.applyVisibility();
      this.renderWindow.render();
  }
  // Union of the ranges of the active arrays (component -1: magnitude).
  activeRange(component: number): number[] {
    let min = Infinity;
    let max = -Infinity;
    this.entries().forEach((p) => {
      if (!p.activeArray) return;
      if (component >= p.activeArray.getNumberOfComponents()) return;
      const r = p.activeArray.getRange(component);
      if (r[0] < min) min = r[0];
      if (r[1] > max) max = r[1];
    });
    return min <= max ? [min, max] : [0, 1];
  }
  updateColorBy(colorby) {
    this.colorByState = colorby;
    this.componentState = -1;
    const [location, colorByArrayName] = colorby.split(':');
    const scalarVisibility = location.length > 0;
    let numberOfComponents = 0;
    this.activeArray = null;
    this.entries().forEach((p) => {
      const array = scalarVisibility
        ? p.source[`get${location}`]().getArrayByName(colorByArrayName)
        : null;
      p.activeArray = array || null;
      if (array) {
        if (!this.activeArray) this.activeArray = array;
        numberOfComponents = Math.max(numberOfComponents, array.getNumberOfComponents());
        p.mapper.set({
          colorByArrayName,
          colorMode: ColorMode.MAP_SCALARS,
          interpolateScalarsBeforeMapping: location === 'PointData',
          scalarMode: location === 'PointData'
            ? ScalarMode.USE_POINT_FIELD_DATA
            : ScalarMode.USE_CELL_FIELD_DATA,
          scalarVisibility: true,
        });
      } else {
        // solid colour (also for a data set without this array)
        p.mapper.set({
          colorByArrayName,
          colorMode: ColorMode.DEFAULT,
          interpolateScalarsBeforeMapping: false,
          scalarMode: ScalarMode.DEFAULT,
          scalarVisibility: false,
        });
      }
    });
    if (this.activeArray) {
      const range = this.activeRange(-1);
      this.dataRange[0] = range[0];
      this.dataRange[1] = range[1];
      if (numberOfComponents > 1) {
        // always start on magnitude setting
        this.lookupTable.setVectorModeToMagnitude();
        const compOpts = ['Magnitude'];
        while (compOpts.length <= numberOfComponents) {
          compOpts.push(`Component ${compOpts.length}`);
        }
        this.componentOptionList = compOpts.map((x, i) => 
          ({value: i-1,label: x}));
      } else {
        this.componentOptionList = [];
      }
      this.scalarBarActor.setAxisLabel(colorByArrayName);
      this.scalarBarActor.setVisibility(true);
    } else {
      this.componentOptionList = [];
      this.scalarBarActor.setVisibility(false);
    }
    this.applyPreset(this.preset);
  }

  updateColorByComponent(comp) {
    if (!this.activeArray) return;
    const component = Number(comp);
    this.componentState = component;
    const lut = this.lookupTable;
    if (component === -1) {
      lut.setVectorModeToMagnitude();
    } else {
      lut.setVectorModeToComponent();
      lut.setVectorComponent(component);
    }
    const range = this.activeRange(component);
    this.dataRange[0] = range[0];
    this.dataRange[1] = range[1];
    lut.setMappingRange(this.dataRange[0], this.dataRange[1]);
    lut.updateRange();
    this.renderWindow.render();
  }
  updateOpacity(op) {
    this.opacityState = Number(op);
    const opacity = Number(op) / 100;
    this.entries().forEach((p) => p.actor.getProperty().setOpacity(opacity));
    this.renderWindow.render();
  }

  // Colour-by options of all loaded data sets (point and cell arrays, without duplicates).
  updateColorByOptions() {
    const options = [{ value: ':', label: 'Solid color' }];
    const seen = new Set([':']);
    const push = (value: string, label: string) => {
      if (seen.has(value)) return;
      seen.add(value);
      options.push({ value, label });
    };
    this.entries().forEach((p) => {
      p.source.getPointData().getArrays().forEach((a) => push(`PointData:${a.getName()}`, `(p) ${a.getName()}`));
    });
    this.entries().forEach((p) => {
      p.source.getCellData().getArrays().forEach((a) => push(`CellData:${a.getName()}`, `(c) ${a.getName()}`));
    });
    this.colorByOptions = options;
  }

  // Parse .vtp (XML) or legacy .vtk polydata contents.
  parseGeometry(fileContents: ArrayBuffer): any {
    if (isLegacyVtk(fileContents)) {
      return legacyToPolyData(parseLegacyVtk(fileContents));
    }
    this.vtpReader = vtkXMLPolyDataReader.newInstance();
    if (this.vtpReader.parseAsArrayBuffer(fileContents) === false) {
      throw new Error('Not a readable VTK polydata file (.vtp or legacy .vtk)');
    }
    const source = this.vtpReader.getOutputData(0);
    if (!source) throw new Error('No polydata in the file');
    return source;
  }

  createPipeline(fileName: string, fileContents: any) {
      this.colorPresets = vtkColorMaps.rgbPresetNames.map((x) => ({ value: x, label: x }));
      this.representationList = [
        'Hidden',
        'Points',
        'Wireframe',
        'Surface',
        'Surface with Edge',
      ].map((x, idx) => ({ value: `${idx === 0 ? 0 : 1}:${idx < 4 ? idx - 1 : 2}:${
              idx === 4 ? 1 : 0 }`, label: x}));

      // VTK pipeline
      const source = this.parseGeometry(fileContents);
      const mapper = vtkMapper.newInstance({
        interpolateScalarsBeforeMapping: false,
        useLookupTableScalarRange: true,
        lookupTable: this.lookupTable,
        scalarVisibility: false,
      });
      const actor = vtkActor.newInstance();
      actor.setMapper(mapper);
      mapper.setInputData(source);
      this.renderer.addActor(actor);

      let name = fileName;
      for (let i = 2; this.pipeline[name]; i += 1) name = `${fileName} (${i})`;
      const first = this.entries().length === 0;
      this.pipeline[name] = { name, actor, mapper, source, activeArray: null, visible: true };
      this.datasetNames = Object.keys(this.pipeline);
      if (first) {
        this.source = source;
        this.mapper = mapper;
        this.actor = actor;
        this.scalars = source.getPointData().getScalars();
        this.dataRange = [].concat(this.scalars ? this.scalars.getRange() : [0, 1]);
        this.applyPreset(this.preset);
      }
      this.updateColorByOptions();

      // Apply the current display settings (they were set on earlier data sets of this load)
      const [, representation, edgeVisibility] = this.representationState.split(':').map(Number);
      actor.getProperty().set({ representation, edgeVisibility, opacity: this.opacityState / 100 });
      this.applyVisibility();
      if (this.colorByState !== ':') {
        const component = this.componentState;
        this.updateColorBy(this.colorByState);
        if (component !== -1) this.updateColorByComponent(component);
      }

      // First render
      this.renderer.resetCamera();
      this.renderWindow.render();

      // Update stats
      this.fpsMonitor.update();
  }
  

  loadFile(file: File): Promise<any> {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(file);
      });
  }

  // fetchBinary (XHR, arraybuffer; Content-Disposition is ignored) with a readable error.
  async fetchUrl(url: string, name: string, progressCallback: any): Promise<ArrayBuffer> {
    try {
      return await HttpDataAccessHelper.fetchBinary(url, { progressCallback });
    } catch (e: any) {
      const status = e?.xhr?.status;
      throw new Error(`Cannot download ${name}${status ? ` (HTTP ${status})` : ''}`);
    }
  }

// ----------------------------------------------------------------------------

  // options: { files } (File list) or { fileURL, names? } (URL or URL list, optional data set names).
  // Resolves true when loaded, false if superseded by a newer load()/clear(); rejects on failure.
  async load(options, progressCallback): Promise<boolean> {
      this.autoInit = false;
      const generation = ++this.loadGeneration;
      this.destroyViewer();
      this.emptyContainer();
      this.colorByState = ':';
      this.componentState = -1;
      this.representationState = '1:2:0';
      this.opacityState = 100;
      this.preset = this.lutName;

      let sources: { name: string, fetch: () => Promise<any> }[] = [];
      if (options.files) {
        sources = Array.from(options.files as ArrayLike<File>).map((file: File) => ({
          name: file.name,
          fetch: () => this.loadFile(file),
        }));
      } else if (options.fileURL) {
        const urls = [].concat(options.fileURL);
        const names = options.names || this.userParams.name;
        sources = urls.map((url, idx) => {
          const name = Array.isArray(names) && names[idx] ? names[idx] : `Data ${idx + 1}`;
          return { name, fetch: () => this.fetchUrl(url, name, progressCallback) };
        });
      } else {
        return false;
      }
      if (sources.length === 0) return false;

      this.createViewer();
      try {
        await Promise.all(sources.map(async ({ name, fetch }) => {
          const contents = await fetch();
          if (generation !== this.loadGeneration) return;
          try {
            this.createPipeline(name, contents);
          } catch (e: any) {
            throw new Error(`Cannot read ${name}: ${e?.message || e}`);
          }
          this.updateCamera(this.renderer.getActiveCamera());
        }));
      } catch (e) {
        if (generation !== this.loadGeneration) return false;
        throw e;
      }
      return generation === this.loadGeneration;
  }
}

// ----------------------------------------------------------------------------
// Legacy VTK (.vtk) polydata reader, ASCII and BINARY (big-endian), file versions <= 4.2 and 5.x
// (OFFSETS/CONNECTIVITY cells). vtk.js only ships an ASCII legacy reader, and the fiber files
// DTIPlayground writes (fibers.write_fibers, e.g. EXTRACT_Profile writeFiberFiles) are binary 4.2.
// Pure function (no rendering), see legacyToPolyData for the vtk.js conversion.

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

export function legacyToPolyData(data: LegacyPolyData): any {
  const pd = vtkPolyData.newInstance();
  pd.getPoints().setData(data.points, 3);
  if (data.verts) pd.getVerts().setData(data.verts);
  if (data.lines) pd.getLines().setData(data.lines);
  if (data.polys) pd.getPolys().setData(data.polys);
  if (data.strips) pd.getStrips().setData(data.strips);
  const toArray = (a: LegacyArray) => vtkDataArray.newInstance({ name: a.name, values: a.values, numberOfComponents: a.numberOfComponents });
  data.pointData.forEach((a) => pd.getPointData().addArray(toArray(a)));
  data.cellData.forEach((a) => pd.getCellData().addArray(toArray(a)));
  return pd;
}
