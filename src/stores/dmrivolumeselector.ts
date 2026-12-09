import { defineStore, storeToRefs } from 'pinia';
import { useInterval, useClientStore, useGlobalNotification } from './dtiplayground';
import lodash from 'lodash';
import { Geometry } from 'src/components/geometry';
import vtkURLExtract from '@kitware/vtk.js/Common/Core/URLExtract';
import { markRaw } from 'vue';
import { fileSize } from 'src/api/files';
import { DEFAULT_RULES, ExclusionRules, RunQc, VolumeTarget, loadRunQc, resolveTarget, runRootCandidates } from 'src/qc/exclusion';


// loadImageAsCache request bookkeeping (see the action below).
let cacheQueue: Promise<unknown> = Promise.resolve();
let cacheRequestId = 0;
let cachePending = 0;
// "Suggest from QC" request bookkeeping: an analysis started for an older image or folder is dropped.
let qcRequestId = 0;

export const useDMRIVolumeSelector_DWIVolumeSelector = defineStore('DWIVolumeSelector', {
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
    inProgress : false,
    isSuccessful : false,
    selectedFile: null,
    sliceIndex: 0,
    imageMeta: null,
    loading: false,
    pagination: {
      page: 1,
      rowsPerPage: 5,
    },
    // Suggest from QC (src/qc/exclusion.ts)
    qcRoot: '' as string, // dmriprep run output folder
    qcDerivedRoot: '' as string, // run folder found from the path of the loaded image
    qcRules: { ...DEFAULT_RULES } as ExclusionRules,
    qcRun: null as RunQc | null,
    qcTarget: null as VolumeTarget | null,
    qcLoading: false,
    qcError: '' as string,
    qcDismissed: [] as number[], // volume indexes whose suggestion the user dismissed
  }),
  actions: {
    async initialize() {
      if (this.app) return;   
    },
    async getSliceFromDWI(grad_idx,axis_idx,slice_idx) {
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
    async loadImageAsCache(filename) {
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
    // Forget the QC suggestions (another image was loaded).
    resetQc() {
      qcRequestId += 1;
      this.qcRun = null;
      this.qcTarget = null;
      this.qcError = '';
      this.qcLoading = false;
      this.qcDismissed = [];
      if (this.qcRoot === this.qcDerivedRoot) this.qcRoot = '';
      this.qcDerivedRoot = '';
    },
    // A run output folder above the loaded image (one with result_history.yml), if the image is inside one.
    async deriveQcRoot(imagePath: string) {
      const requestId = qcRequestId;
      for (const dir of runRootCandidates(imagePath)) {
        const size = await fileSize(`${dir}/result_history.yml`);
        if (requestId !== qcRequestId) return null;
        if (size !== null) {
          this.qcDerivedRoot = dir;
          this.qcRoot = dir;
          return dir;
        }
      }
      return null;
    },
    // Read the QC files of the run folder and match its volumes to the loaded image.
    async analyzeQc(imagePath: string, nVolumes: number) {
      const requestId = ++qcRequestId;
      this.qcLoading = true;
      this.qcError = '';
      this.qcRun = null;
      this.qcTarget = null;
      try {
        const root = this.qcRoot;
        const run = await loadRunQc(root);
        if (requestId !== qcRequestId || this.qcRoot !== root) return;
        const target = await resolveTarget(imagePath, nVolumes, run);
        if (requestId !== qcRequestId || this.qcRoot !== root) return;
        this.qcRun = markRaw(run) as RunQc; // tables are read-only data
        this.qcTarget = target;
      } catch (e) {
        if (requestId === qcRequestId) this.qcError = `Could not read the QC files: ${e instanceof Error ? e.message : e}`;
      } finally {
        if (requestId === qcRequestId) this.qcLoading = false; // also when dropped for another folder
      }
    },
    reset() {

    }
  }
});