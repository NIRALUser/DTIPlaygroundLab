<template>
  <div class="q-pa-auto content-body">
    <div class="q-pa-auto row">
      <div class="q-pa-auto col-sm-5 col-xs-12">
        <RemoteFileSelectDialog ref="serverDialog" multiple :extensions="extensions" :root="serverFolder"
                                v-on:changed-dir="onServerDirChanged" @update:modelValue="onServerFilesSelected"/>
        <div class="row items-center q-py-xs">
          <q-btn dense no-caps outline color="primary" icon="folder_open" label="Open from server" @click="openServerDialog">
            <q-tooltip>Load .vtp / .vtk files from the server (shift/ctrl-click to select several), e.g. the fiber files EXTRACT_Profile writes with "Write fiber files"</q-tooltip>
          </q-btn>
          <q-btn v-if="serverFiles.length > 0" dense flat color="primary" icon="refresh" @click="reloadServerFiles">
            <q-tooltip>Reload the server files</q-tooltip>
          </q-btn>
        </div>
        <q-input ref="fileInput" dense v-model="localFile" type="file" accept=".vtp,.vtk">
            <template v-slot:append>
              <q-btn flat color="primary" icon="refresh" @click="loadFromFile"></q-btn>
            </template>
        </q-input>
        <q-input dense v-model="url" type="text" label="File URL" clearable>
            <template v-slot:append>
              <q-btn flat color="primary" icon="play_arrow" @click="loadFromUrl"></q-btn>
            </template>
        </q-input>
        <q-select v-model="background" dense map-options  emit-value :options="backgroundOptions" label="Background Color"/>
        <q-select v-if="geometry" v-model="colorBy" dense map-options  emit-value :options="colorByOptions" label="Color By"/>
        <q-select v-if="geometry" v-model="representation" dense map-options  emit-value :options="geometry.representationList" label="Representation"/>
        <q-select v-if="geometry" v-model="colorPreset" dense map-options options-dense emit-value :options="geometry.colorPresets" label="Color Preset"/>
        <q-select v-if="geometry" v-model="component" dense map-options  emit-value :options="geometry.componentOptionList" label="Component"/>
        <div v-if="geometry && geometry.datasetNames.length > 1" class="q-py-xs">
          <q-chip v-for="name in geometry.datasetNames" :key="name" dense clickable
                  :icon="geometry.isDatasetVisible(name) ? 'visibility' : 'visibility_off'"
                  @click="toggleDataset(name)">
            {{ name }}
          </q-chip>
        </div>
        <div v-else-if="geometry && geometry.datasetNames.length === 1" class="text-caption q-py-xs">{{ geometry.datasetNames[0] }}</div>
        <template v-if="geometry">
          <div class="row" v-if="geometry.source">
            <div class="q-pa-xs col-12">
              <q-item>
                <q-item-section>
                  <q-slider  v-model="opacity" dense :min="0" :max="100" label/>
                </q-item-section>
                <q-item-section side>Opacity</q-item-section>
              </q-item>
            </div>
            <div class="q-pa-xs row">
              <q-btn flat icon="highlight_off" color="primary" @click="clear">Clear</q-btn>
            </div>
          </div>
        </template>      
      </div>
      <div class="q-pa-auto col-sm-7 col-xs-12 root-container">
        <q-linear-progress v-if="progress > 0" :value="progress / 100" class="q-mt-md" />
        <div ref="content" class="vtk-content"> </div>
      </div>
    </div>
  </div>
</template>

<script lang='ts'>
import { defineComponent, ref, computed, onBeforeMount, onMounted, onUnmounted, watch, nextTick } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';

// No static vtk.js import here: the store loads geometry.ts (vtk.js) when the view is created.
import { GEOMETRY_EXTENSIONS } from 'src/components/legacyVtk';
import RemoteFileSelectDialog from 'src/components/RemoteFileSelectDialog.vue';
import { useDMRIViewer_TractViewer } from 'src/stores/dmriviewer';

const backgroundOptions = [
  { value: [0,0,0], label: 'Black'},
  { value: [127,127,127], label: 'White'},
];

export default defineComponent({
  props: {
  },
  components: { RemoteFileSelectDialog },
  setup () {
    const progress = ref(0);
    const $q = useQuasar();
    const $r = useDMRIViewer_TractViewer();
    const { localFile,
            url,
            serverFolder,
            serverFiles,
            pendingOpen,
            container,
            background,
            colorBy,
            representation,
            colorPreset,
            component,
            geometry,
            opacity } = storeToRefs($r);
    // Until a file is loaded the geometry has no colour-by options; offer the solid colour so the
    // select shows its label instead of the raw value ':'.
    const SOLID_COLOR_OPTIONS = [{ value: ':', label: 'Solid color' }];
    const colorByOptions = computed(() => {
      const options = geometry.value?.colorByOptions;
      return options && options.length > 0 ? options : SOLID_COLOR_OPTIONS;
    });

    function progressCallback(progressEvent: any) {
        if (progressEvent.lengthComputable) {
          const percent = Math.floor((100 * progressEvent.loaded) / progressEvent.total);
          progress.value = percent;
        } else {
          progress.value = 0;
        }
    }
    // Reset the controls to match a freshly created actor (see Geometry.createPipeline).
    // Their watchers are no-ops while no actor exists.
    function resetControls() {
      colorBy.value = ':';
      representation.value = '1:2:0';
      component.value = -1;
      opacity.value = 100;
      colorPreset.value = geometry.value.lutName;
    }
    function hasActor() {
      return !!geometry.value?.actor;
    }
    async function clear() {
      localFile.value = null;
      url.value = null;
      serverFiles.value = [];
      progress.value = 0;
      geometry.value.clear();
      resetControls();
    }
    async function runLoad(loader: () => Promise<boolean>) {
      progress.value = 0;
      geometry.value.setBackground(background.value);
      const loading = loader();
      resetControls();
      try {
        if (await loading === false) return; // superseded by a newer load
      } catch (e: any) {
        console.log(e);
        const detail = e?.message ? `: ${e.message}` : '';
        $q.notify({message: `Failed to load tract file${detail}`, timeout: 20000, color : 'red', actions: [{icon: 'close'}]});
      }
      progress.value = 0;
    }
    async function loadFromFile() {
      if (!localFile.value) return;
      await runLoad(() => $r.loadFromFile());
    }
    async function loadFromUrl() {
      if (!url.value) return;
      await runLoad(() => $r.loadFromUrl(progressCallback));
    }
    const serverDialog = ref<InstanceType<typeof RemoteFileSelectDialog> | null>(null);
    function openServerDialog() {
      serverDialog.value?.openModal();
    }
    function onServerDirChanged(dir: string) {
      serverFolder.value = dir;
    }
    async function loadServerFiles(paths: string[]) {
      if (paths.length === 0) return;
      let urls: string[];
      try {
        urls = await $r.serverFileUrls(paths);
      } catch (e) {
        console.log(e);
        $q.notify({message: 'Cannot reach the server', timeout: 20000, color : 'red', actions: [{icon: 'close'}]});
        return;
      }
      await runLoad(() => $r.loadFromServer(paths, urls, progressCallback));
    }
    async function onServerFilesSelected(selection: any[]) {
      const paths = (selection || []).filter((f) => f && !f.is_dir && f.path).map((f) => String(f.path));
      await loadServerFiles(paths);
    }
    async function reloadServerFiles() {
      await loadServerFiles([...serverFiles.value]);
    }
    // Files requested by a page link (see DMRIViewer.vue), handled once the view exists.
    async function openPending() {
      const req = pendingOpen.value;
      if (!req || !geometry.value) return;
      pendingOpen.value = null;
      serverFolder.value = req.folder;
      if (req.pick) {
        await nextTick();
        openServerDialog();
        return;
      }
      await loadServerFiles(req.paths);
    }
    watch(pendingOpen, () => { openPending(); });
    function toggleDataset(name: string) {
      geometry.value.setDatasetVisibility(name, !geometry.value.isDatasetVisible(name));
    }
    watch(localFile, () => {
      loadFromFile();
    });
    watch(colorBy, (nv) => {
      if (!hasActor()) return;
      geometry.value.updateColorBy(nv);
      component.value = -1; // updateColorBy starts multi-component arrays on Magnitude
    });
    watch(component, (nv) => {
      if (!hasActor()) return;
      geometry.value.updateColorByComponent(nv);
    });
    watch(background, (nv) => {
      if (!geometry.value) return;
      geometry.value.setBackground(nv);
    });
    watch(representation, (nv) => {
      if (!hasActor()) return;
      geometry.value.updateRepresentation(nv);
    });
    watch(colorPreset, (nv)=> {
      if (!hasActor()) return;
      geometry.value.applyPreset(nv);
    });
    watch(opacity, (nv) => {
      if (!hasActor()) return;
      geometry.value.updateOpacity(nv);
    });
    onBeforeMount(async () => {
    });
    onMounted(async () => {
      const rootcontainer = document.querySelector('div.root-container');
      if (!geometry.value) {
        try {
          await $r.initializeTractView(); // loads vtk.js on first use
        } catch (e: any) {
          console.log(e);
          $q.notify({message: `Cannot start the tract viewer${e?.message ? `: ${e.message}` : ''}`, timeout: 20000, color : 'red', actions: [{icon: 'close'}]});
          return;
        }
      }
      if (rootcontainer && container.value) rootcontainer.appendChild(container.value);
      await openPending();
    });
    onUnmounted(() => {
      // The Geometry (and its render window) lives in the store and is re-attached on the
      // next mount, so it is intentionally not destroyed here.
    });
    return {
      backgroundOptions,
      background,
      representation,
      colorPreset,
      geometry,
      component,
      colorBy,
      colorByOptions,
      opacity,
      progress,
      localFile,
      clear,
      url,
      loadFromUrl,
      extensions: GEOMETRY_EXTENSIONS,
      serverDialog,
      serverFolder,
      serverFiles,
      openServerDialog,
      onServerDirChanged,
      onServerFilesSelected,
      reloadServerFiles,
      toggleDataset,
      loadFromFile,
    }
  }
});

</script>
<style>
/*.vtk-content {
  height:400px;
  width:400px;
}*/
.root-container {
  padding: 10px;
}
</style>