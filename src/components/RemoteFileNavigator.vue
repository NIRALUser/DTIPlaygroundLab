
<template>
  <div class="noselect q-pa-md">
    <div class="col">
        Current Directory : {{ currentRoot }}
    </div>
    <div v-if="errorMessage" class="col text-negative">
        {{ errorMessage }}
    </div>
    <div>
          <div class="truncate row">
            <!-- drag source only: files are cloned into e.g. the favorites list; no in-list reordering -->
            <VueDraggable
               :model-value="visibleFiles"
               :sort="false"
               :group="{ name: 'files', pull: 'clone' , put:false}"
            >
                  <div v-for="file in visibleFiles" :key="file.path" :class="{ 'col-md-6 col-sm-6 col-xs-12' : !singlecolumn, 'col-12': singlecolumn }">
                   <template v-if="file.is_dir">
                       <div @click.ctrl = "addSelection($event,file)"
                           @click.meta = "addSelection($event,file)"
                            @click.shift = "addSelectionUntil($event,file)"
                            @click.left.exact = "onFileSelected($event,file)"
                            @dblclick="changeRoot(file.path)"
                            :class =" { 'truncate hover' : true, 'selected' : selectedFiles.map((x) => x.path).includes(file.path) }">
                           <q-icon name="folder" color="orange"/>
                           <a  class='overflow-hidden'>{{ file.name }}</a>
                       </div>
                   </template>
                   <template v-else>
                      <div @click.ctrl = "addSelection($event,file)"
                           @click.meta = "addSelection($event,file)"
                           @click.shift = "addSelectionUntil($event,file)"
                           @click.left.exact = "onFileSelected($event,file)"
                           @dblclick="$emit('open-file',file.path)"
                           :class =" { 'truncate hover' : true, 'selected' : selectedFiles.map((x) => x.path).includes(file.path) }">
                        <q-icon name="description" color="green"/>
                        <a >{{ file.name }}</a>
                      </div>
                   </template>
                  </div>
            </VueDraggable>
         </div>
<!--          <div class="truncate row">
                  <div :class="{ 'col-md-6 col-sm-12 col-xs-12' : !singlecolumn, 'col-12': singlecolumn }" v-for="file in files" :key="file.path">
                   <template v-if="file.is_dir">
                       <div @click="addSelection($event, file)"
                            @click.ctrl = "addSelection($event,file)"
                            @click.shift = "addSelectionUntil($event,file)"
                            @click.left.exact = "onFileSelected($event,file)"
                            @dblclick="changeRoot(file.path)"
                            :class =" { 'truncate hover' : true, 'selected' : selectedFiles.map((x) => x.path).includes(file.path) }">
                           <q-icon name="folder" color="orange"/>
                           <a  class='overflow-hidden'>{{ file.name }}</a>
                       </div>
                   </template>
                   <template v-else>
                      <div @click.ctrl = "addSelection($event,file)"
                           @click.shift = "addSelectionUntil($event,file)"
                           @click.left.exact = "onFileSelected($event,file)"
                           @dblclick="$emit('open-file',file.path)"
                           :class =" { 'truncate hover' : true, 'selected' : selectedFiles.map((x) => x.path).includes(file.path) }">
                        <q-icon name="description" color="green"/>
                        <a >{{ file.name }}</a>
                      </div>
                   </template>
                  </div>
         </div> -->
    </div>
  </div>
</template>

<script lang="ts">

import { defineComponent, onMounted, ref, computed, watch } from 'vue';
import { useQuasar } from 'quasar';
import { useClientStore } from 'src/stores/dtiplayground';
import type { DirEntry } from 'src/api/files';
import lodash from 'lodash';
import { VueDraggable } from 'vue-draggable-plus';

// An entry of /api/v1/files (is_real is false for the '..' entry).
type RemoteFile = DirEntry & { is_real?: boolean, [key: string]: any };

export default defineComponent({
  props: {
    modelValue: {
      type: Array,
      required: false,
    },
    cols: {
      type: Number,
      required: false,
      default: 1
    },
    root: {
      type: String,
      required: false,
      default: '/',
    },
    multiple: {
      type: Boolean,
      required: false,
      default: false,
    },
    directory: {
      type: Boolean,
      required: false,
      default: false,
    },
    extensions: {
      type: Array,
      default: null,
    },
    singlecolumn: {
      type: Boolean,
      default: false,
    }
  },
  components: {
    VueDraggable,
  },
  setup (props, ctx) {
    const $c = useClientStore();
    const $q = useQuasar();
    const files = ref<RemoteFile[]>([]);
    const currentRoot = ref<string>(props.root);
    const selectedFiles = ref<RemoteFile[]>([]);
    const errorMessage = ref<string | null>(null);
    const root_computed = computed(() => props.root);
    let requestCounter = 0;
    let pendingRoot: string | null = null;

    // normalized extension list ('.nrrd', '.nii.gz', ...) or null for no filtering
    const normalizedExtensions = computed(() => {
      if (!props.extensions || props.extensions.length === 0) return null;
      return props.extensions.map((e: any) => {
        const ext = String(e).toLowerCase();
        return ext.startsWith('.') ? ext : '.' + ext;
      });
    });
    const visibleFiles = computed(() => {
      const exts = normalizedExtensions.value;
      if (!exts) return files.value;
      return files.value.filter((f) => f.is_dir || exts.some((ext) => String(f.name).toLowerCase().endsWith(ext)));
    });

    function isSelectable(file: RemoteFile) {
      if (!file.is_real) return false;
      return props.directory ? !!file.is_dir : !file.is_dir;
    }

    async function loadDir (rootdir: string, emitChange: boolean) {
      const reqId = ++requestCounter;
      pendingRoot = rootdir;
      let resp: any;
      try {
        const client = await $c.client;
        resp = await client.listFiles(rootdir);
      } catch (e: any) {
        if (reqId !== requestCounter) return; // stale
        pendingRoot = null;
        // keep the previous listing, show the error
        const detail = e?.response?.data?.msg || e?.response?.data?.detail || e?.message || String(e);
        errorMessage.value = `Cannot list ${rootdir}: ${detail}`;
        $q.notify({ type: 'negative', message: errorMessage.value });
        return;
      }
      if (reqId !== requestCounter) return; // a newer request superseded this one
      pendingRoot = null;
      errorMessage.value = null;
      selectedFiles.value = [];
      currentRoot.value = rootdir;
      files.value = resp.data;
      if (emitChange) {
        ctx.emit('changed-dir', currentRoot.value);
        ctx.emit('update:root', currentRoot.value);
      }
    }
    function changeRoot (rootdir: string) {
      return loadDir(rootdir, true);
    }
    function onFileSelected (_ev: Event, file: RemoteFile) {
      selectedFiles.value = [];
      if (!isSelectable(file)) return;

      selectedFiles.value.push(file);
    }
    function addSelection(_ev: Event, file: RemoteFile) {
      if (!props.multiple) return
      if (!isSelectable(file)) return;
      // toggle: ctrl/meta-click on a selected entry deselects it
      if (selectedFiles.value.some((x) => x.path === file.path)) {
        selectedFiles.value = selectedFiles.value.filter((x) => x.path !== file.path);
      } else {
        selectedFiles.value = selectedFiles.value.concat(file);
      }
    }
    function addSelectionUntil(ev: Event, file: RemoteFile) {
      if (!props.multiple) return;
      ev.preventDefault();
      const list = visibleFiles.value;
      let flist: RemoteFile[] = [];
      const previousIndex = selectedFiles.value.length > 0
        ? list.findIndex((x) => x.path === selectedFiles.value[selectedFiles.value.length - 1].path)
        : -1;
      const currentIndex = list.findIndex((x) => x.path === file.path);
      if (previousIndex >= 0 && currentIndex >= 0) {
        const minIdx = Math.min(previousIndex, currentIndex);
        const maxIdx = Math.max(previousIndex, currentIndex) + 1;
        const slice = list.slice(minIdx, maxIdx);
        flist = selectedFiles.value.concat(slice);
      } else {
        flist = selectedFiles.value.concat(file);
      }
      flist = lodash.uniqBy(flist.filter(isSelectable), 'path');
      selectedFiles.value = flist;
    }

    watch(selectedFiles, () => {
      ctx.emit('update:modelValue', selectedFiles.value);
    });
    watch(root_computed, (nv)=> {
      // skip when the parent just echoes back the directory we already show
      // (or are loading), to avoid a duplicate fetch
      if (nv === currentRoot.value && pendingRoot === null) return;
      if (nv === pendingRoot) return;
      changeRoot(nv);
    });
    onMounted(() => {
      loadDir(props.root, false);
    });
    return {
      currentRoot,
      files,
      visibleFiles,
      errorMessage,
      changeRoot,
      onFileSelected,
      addSelection,
      addSelectionUntil,
      selectedFiles,
    };
  }
});
</script>

<style>

.hover {
  color: #0000;
  background:
    linear-gradient(90deg,#1095c1 50%,#000 0)
    var(--_p,100%)/200% no-repeat;
  -webkit-background-clip: text;
          background-clip: text;
/*  transition: .1s;*/
}
.hover:hover {
  --_p: 0%;
}

.selected {

  opacity: 0.5;
}
.scroll-y {
  height: 100%;
  overflow-y: auto;
}
</style>
