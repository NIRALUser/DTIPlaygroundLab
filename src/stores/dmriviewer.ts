import { defineStore } from 'pinia';
import { useClientStore } from './dtiplayground';
import type { DwiImageMeta } from 'src/api/dwi';
// geometry.ts (and with it vtk.js) is loaded on demand in initializeTractView; legacyVtk.ts has no vtk.js.
import { baseName } from 'src/components/legacyVtk';
import { fileUrl } from 'src/api/files';
import vtkURLExtract from '@kitware/vtk.js/Common/Core/URLExtract';

let tractViewInit: Promise<void> | null = null;

export const useDMRIViewer_TractViewer= defineStore('DMRIViewer', {
  state: () => ({
    app: null,
    root: '/',
    client: {},
    container: null as HTMLDivElement | null,
    url: null as string | null,
    localFile: null as any,
    serverFolder: '/', // last folder browsed for "Open from server"
    serverFiles: [] as string[], // server paths of the last "Open from server" load
    // Files to open from a page link (DMRIViewer query), consumed by TractViewer once its view exists.
    // pick: show the server dialog at folder instead of loading (too many files in the folder).
    pendingOpen: null as null | { folder: string, paths: string[], pick: boolean },
    background: [0,0,0],
    // Defaults are option *values* (see Geometry) matching a freshly created actor.
    colorBy : ':', // Solid color
    representation: '1:2:0', // Surface
    colorPreset: 'erdc_rainbow_bright',
    component: -1, // Magnitude
    opacity: 100,
    geometry: null as any, // Geometry (src/components/geometry), typed loosely so its type does not pull in vtk.js
    userParams : vtkURLExtract.extractURLParameters() as any,
    inProgress : false,
    isSuccessful : false,
    isFailed: false,
    status: {},
    progressMessage: {}
  }),
  actions: {
    async initialize() {
      if (this.app) return;   
    },
    // Creates the render view; this is where vtk.js is loaded (a separate chunk, see geometry.ts).
    async initializeTractView() {
      if (this.geometry) return;
      if (!tractViewInit) {
        tractViewInit = (async () => {
          const { Geometry } = await import('src/components/geometry');
          this.container = document.createElement('div');
          this.geometry = new Geometry(this.container, this.userParams);
        })().finally(() => { tractViewInit = null; });
      }
      await tractViewInit;
    },
    async loadFromFile() {
      this.userParams.files = this.localFile;
      this.userParams.fileURL = null;
      return this.geometry.load(this.userParams, null);
    },
    async loadFromUrl(progress_callback: any) {
      this.userParams.files= null;
      this.userParams.fileURL = [this.url];
      return this.geometry.load(this.userParams, progress_callback);
    },
    // Download URLs of server files (absolute paths).
    async serverFileUrls(paths: string[]): Promise<string[]> {
      return Promise.all(paths.map((p) => fileUrl(p)));
    },
    // Load server files through their download URLs (see serverFileUrls); the base names are the
    // data set names. geometry.load is started synchronously (load generation, see TractViewer.runLoad).
    loadFromServer(paths: string[], urls: string[], progress_callback: any) {
      const params: any = this.userParams;
      const geometry: any = this.geometry;
      this.serverFiles = paths;
      params.files = null;
      params.fileURL = urls;
      return geometry.load({ fileURL: urls, names: paths.map(baseName) }, progress_callback);
    },
    reset() {
      this.url= null;
      this.localFile= null;
      this.serverFiles = [];
      this.background=[0,0,0];
      this.colorBy =':';
      this.representation= '1:2:0';
      this.colorPreset= 'erdc_rainbow_bright';
      this.component= -1;
      this.opacity =100;
      this.userParams = vtkURLExtract.extractURLParameters();
    }
  }
});

// loadImageAsCache request bookkeeping (see the action below).
let cacheQueue: Promise<unknown> = Promise.resolve();
let cacheRequestId = 0;
let cachePending = 0;

export const useDMRIViewer_DWIViewer = defineStore('DWIViewerStore', {
  state: () => ({
    app: null,
    root: '/',
    slices: {
      x: 0,
      y: 0,
      z: 0,
      g: 0,
    },
    image_size: {
      width: 300,
      height: 300,
    },
    threshold: {min:0, max:10000},
    inProgress : false,
    isSuccessful : false,
    selectedFile: null as string | null,
    pendingFile: null as string | null, // image to open from a page link (DMRIViewer query), consumed by DwiViewer
    sliceIndex: 0,
    imageMeta: null as DwiImageMeta | null,
    loading: false,
    pagination: {
      page: 1,
      rowsPerPage: 5,
    },
  }),
  actions: {
    async initialize() {
      if (this.app) return;   
    },
    async getSliceFromDWI(grad_idx: number, axis_idx: number, slice_idx: number) {
      try {
        const $c = useClientStore();
        const client = await $c.client;
        const res = await client.getSliceFromDWI(grad_idx,axis_idx,slice_idx);
        return res;
      } catch (e) {
        console.log(e);
      } 
    },
    // The backend keeps a single DWI cache (filecache['dwi']), so requests are serialised
    // (they reach the backend in order) and superseded ones are skipped.
    // Returns the response, null if superseded by a newer call, or undefined on failure.
    async loadImageAsCache(filename: string) {
      const requestId = ++cacheRequestId;
      cachePending += 1;
      this.loading = true;
      const task = cacheQueue.then(async () => {
        if (requestId !== cacheRequestId) return null;
        const $c = useClientStore();
        const client = await $c.client;
        return client.loadImageAsCache(filename);
      });
      cacheQueue = task.catch(() => undefined);
      try {
        const res = await task;
        return requestId === cacheRequestId ? res : null;
      } catch (e) {
        console.log(e);
        return requestId === cacheRequestId ? undefined : null;
      } finally {
        cachePending -= 1;
        if (cachePending === 0) this.loading = false;
      }
    },
    reset() {

    }
  }
});