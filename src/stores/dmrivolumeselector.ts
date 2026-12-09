import { defineStore, storeToRefs } from 'pinia';
import { useInterval, useClientStore, useGlobalNotification } from './dtiplayground';
import lodash from 'lodash';
import { Geometry } from 'src/components/geometry';
import vtkURLExtract from '@kitware/vtk.js/Common/Core/URLExtract';


// loadImageAsCache request bookkeeping (see the action below).
let cacheQueue: Promise<unknown> = Promise.resolve();
let cacheRequestId = 0;
let cachePending = 0;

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
    reset() {

    }
  }
});