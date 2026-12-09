<template>
  <div>
<!--       <div class="bg-purple text-white">
        <template v-if="inProgress">
          <q-spinner-cube
            class="q-ma-xs"
            size="sm"
            :color="'secondary'"
          />
        </template>
        <template v-else>
          <template v-if="isSuccessful">
            <q-icon name="check_circle_outline" class="q-ma-xs"
              size="sm" color="primary"/>
          </template>
          <template v-else-if="isFailed">
            <q-icon name="highlight_off" class="q-ma-xs"
              size="sm" :color="hasRun ? 'red' : 'transparent'"/>
          </template>
          <template v-else>
            <q-icon name="highlight_off" class="q-ma-xs"
              size="sm" :color="'transparent'"/>
          </template>
        </template>
        <q-btn flat :disable="inProgress" @click="dumpParams">Dump Params</q-btn>
        <q-btn flat :disable="inProgress" @click="removeStorage">Remove Storage</q-btn>
      </div> -->
      <div>
        <q-tabs
          v-model="tab"
          inline-label
          class="bg-white text-primary shadow-2"
        >
              <q-tab name="viewer-vtp" icon="stream" ><div class="q-pa-sm text-bold gt-xs">Tract Viewer (VTP)</div><q-tooltip>View Tractogram in vtp format</q-tooltip></q-tab> 
              <q-tab name="viewer-dwi" icon="image" ><div class="q-pa-sm text-bold gt-xs">DWI Viewer (nrrd/nifti)</div><q-tooltip>View DWI in Nrrd/Nifti</q-tooltip></q-tab> 
<!--               <q-tab name="detail" icon="info_outlined"><div class="q-pa-sm text-bold gt-xs">Details</div><q-tooltip>Image Details</q-tooltip></q-tab> -->

        </q-tabs>
      </div>
      <q-separator/>
      <div>
            <q-tab-panels v-model="tab" animated >
                  <q-tab-panel name="viewer-vtp">
                        <template>
                        </template>
                        <div class="q-pa-auto row">
                            <div class="col-sm-12 col-xs-12"> 
                                <TractViewer/>
                            </div>
                        </div>
                  </q-tab-panel>

                  <q-tab-panel name="viewer-dwi">
                      <div> 
                        <dwi-viewer />
                      </div>
                  </q-tab-panel>
                  <q-tab-panel name="detail">
                      <div> 
                        Details
                      </div>
                  </q-tab-panel>
            </q-tab-panels>
      </div>
  </div>

</template>

<script lang='ts'>
import { defineComponent, defineAsyncComponent, ref, onBeforeMount, onMounted, onUnmounted, watchEffect, computed, watch, reactive } from 'vue';
import { useRoute } from 'vue-router';
import lodash from 'lodash';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';
import { useClientStore, useInterval,useGlobalNotification,  useGlobalVariables } from 'src/stores/dtiplayground';
import { useDMRIViewer_TractViewer, useDMRIViewer_DWIViewer } from 'src/stores/dmriviewer';
import { listDir } from 'src/api/files';
import { parseViewerQuery, selectTractFiles, splitPath, requestKey, ViewerRequest } from './viewerQuery';
import DwiViewer from './viewers/DwiViewer.vue';

// The tract viewer needs vtk.js (~1.2 MB): load it only when its tab is first shown.
const TractViewer = defineAsyncComponent(() => import('./viewers/TractViewer.vue'));

export default defineComponent({
  components: { 
                TractViewer,
                DwiViewer,
              },
  setup (props, ctx) {
    const $r = useDMRIViewer_TractViewer();
    const $dwi = useDMRIViewer_DWIViewer();
    const $route = useRoute();
    const tab = ref<string>('viewer-dwi');
    const $c = useClientStore();
    const $q = useQuasar();
    const $i = useInterval();
    const $n = useGlobalNotification();
    const $g = useGlobalVariables();
    const { app, 
            root,
            status,
            geometry,
            inProgress , 
            isSuccessful, 
            isFailed } = storeToRefs($r);

    function removeStorage(ev) {
      sessionStorage.clear()
    }
    function dumpParams(ev) {
    }
    function onChangedDir(ev) {
      root.value = ev;
    }
    function clearImage(ev) {
    }
    watch(app, (nv, ov) => {
      // console.log(app.value);
    });
    watch(tab, (nv, ov) => {
      sessionStorage.setItem('dmriviewer-tab', tab.value);
    });

    function notifyError(message: string) {
      $q.notify({message, timeout: 20000, color : 'red', actions: [{icon: 'close'}]});
    }
    // Names of the files (not folders) in a server folder, or null (notified) if it can't be listed.
    async function fileNames(folder: string): Promise<string[] | null> {
      try {
        return (await listDir(folder)).filter((e) => !e.is_dir).map((e) => e.name);
      } catch (e) {
        console.log(e);
        notifyError(`Cannot open the folder ${folder} (missing, not readable or server unreachable)`);
        return null;
      }
    }
    // Apply a page link: ?tab=dwi&file=... or ?tab=tract&folder=...[&files=a.vtk,b.vtk] (see viewerQuery.ts).
    async function applyRequest(req: ViewerRequest) {
      if (req.kind === 'none') return;
      if (req.tab) tab.value = req.tab;
      if (req.kind === 'error') {
        notifyError(req.message);
        return;
      }
      if (req.kind === 'dwi') {
        if (!req.file) return;
        const [folder, name] = splitPath(req.file);
        const names = await fileNames(folder);
        if (names === null) return;
        if (!names.includes(name)) {
          notifyError(`Image not found: ${req.file}`);
          return;
        }
        $dwi.pendingFile = req.file; // opened by DwiViewer
        return;
      }
      if (!req.folder) return;
      const names = await fileNames(req.folder);
      if (names === null) return;
      const sel = selectTractFiles(names, req.files);
      const paths = sel.open.map((n) => (req.folder === '/' ? `/${n}` : `${req.folder}/${n}`));
      if (sel.missing.length > 0) {
        notifyError(`Not found in ${req.folder}: ${sel.missing.join(', ')}`);
      }
      if (sel.available === 0) {
        notifyError(`No fiber files (.vtk/.vtp) in ${req.folder}`);
        return;
      }
      if (sel.tooMany) {
        $q.notify({message: `${sel.available} fiber files in ${req.folder}: select the ones to show`, timeout: 10000, color: 'primary'});
      }
      if (paths.length === 0 && !sel.tooMany) return;
      $r.pendingOpen = { folder: req.folder, paths, pick: sel.tooMany }; // opened by TractViewer
    }
    // On load and whenever the link parameters change.
    watch(() => requestKey(parseViewerQuery($route.query)), () => {
      applyRequest(parseViewerQuery($route.query));
    }, { immediate: true });
    onBeforeMount(async () => {
    });
    onMounted(async () => {
      await $r.initialize();
      $g.setApplicationName('Viewer');
    });
    onUnmounted(() => {
    });
    return {
      inProgress,
      isSuccessful,
      isFailed,
      onChangedDir,
      removeStorage,
      dumpParams,
      tab,
    }
  }
});

</script>
