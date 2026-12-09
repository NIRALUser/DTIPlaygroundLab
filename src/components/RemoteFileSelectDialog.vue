<template>
  <div>
    <q-dialog v-model="isOpen" :maximized="$q.screen.xs" transition-show="fade" transition-hide="fade" @hide="initialPath = null">
      <q-card class="remote-file-dialog column no-wrap" :class="{ 'remote-file-dialog--full': $q.screen.xs }"
              :data-title="title">
        <div class="remote-file-dialog__title row no-wrap items-center bg-primary text-white q-pl-md q-pr-xs">
          <q-icon :name="directory ? 'folder_open' : multiple ? 'library_add_check' : 'insert_drive_file'" size="20px" class="q-mr-sm" />
          <div class="col ellipsis text-subtitle1">{{ title }}</div>
          <q-btn flat dense round icon="close" aria-label="Close" v-close-popup />
        </div>
        <FileBrowser class="col" :root="root" :multiple="multiple" :directory="directory" :extensions="extensions"
                     :start-dir="lastDir" :initial-path="initialPath"
                     @changed-dir="onChangedDir" @confirm="onConfirm" @cancel="closeModal(false)" />
      </q-card>
    </q-dialog>
  </div>
</template>

<script lang="ts">
// Dialog to pick files or folders on the DTIPlayground server (see components/files/FileBrowser.vue).
//
//   <RemoteFileSelectDialog ref="dlg" v-model="picked" :root="dir" @changed-dir="dir = $event"
//                           [multiple] [directory] [:extensions="['.yml']"] />
//   dlg.value.openModal()            // or openModal('/path/value') to open at that file / folder, selected
//
// v-model / update:modelValue: the confirmed entries [{path, name, is_dir, is_real}] (emitted on confirm only).
// changed-dir: each folder shown. The dialog reopens at the last folder shown unless the root changed meanwhile.
import { computed, defineComponent, PropType, ref, watch } from 'vue';
import FileBrowser, { PickedEntry } from 'src/components/files/FileBrowser.vue';
import { normalizePath } from 'src/files/paths';

export default defineComponent({
  name: 'RemoteFileSelectDialog',
  components: { FileBrowser },
  props: {
    modelValue: { type: Array, required: false, default: () => [] },
    multiple: { type: Boolean, required: false, default: false },
    directory: { type: Boolean, required: false, default: false },
    root: { type: String, required: false, default: '/' },
    extensions: { type: Array as PropType<unknown[] | null>, default: null },
  },
  emits: ['update:modelValue', 'changed-dir'],
  setup(props, ctx) {
    const isOpen = ref(false);
    const lastDir = ref<string | null>(null);
    const initialPath = ref<string | null>(null);
    const selectedFiles = ref<PickedEntry[]>([]);

    const title = computed(() => {
      if (props.directory) return props.multiple ? 'Select folders' : 'Select a folder';
      const what = props.multiple ? 'Select files' : 'Select a file';
      const exts = (props.extensions || []).map((e) => String(e)).join(', ');
      return exts ? `${what} (${exts})` : what;
    });

    function onChangedDir(dir: string) {
      lastDir.value = dir;
      ctx.emit('changed-dir', dir);
    }
    // a new root from the caller (not the echo of changed-dir) is where the dialog opens next
    watch(() => props.root, (r) => {
      if (lastDir.value !== null && normalizePath(r || '/') !== lastDir.value) lastDir.value = null;
    });
    function onConfirm(entries: PickedEntry[]) {
      selectedFiles.value = entries;
      ctx.emit('update:modelValue', entries);
      isOpen.value = false;
    }
    // closeModal(true) confirms what was last picked (kept for compatibility)
    function closeModal(save: boolean) {
      if (save) ctx.emit('update:modelValue', selectedFiles.value);
      isOpen.value = false;
    }
    // path: optional current value (file or folder) to open at, selected
    function openModal(path?: string | null) {
      selectedFiles.value = [];
      initialPath.value = typeof path === 'string' && path.trim() ? path.trim() : null;
      isOpen.value = true;
    }
    return { isOpen, lastDir, initialPath, selectedFiles, title, onChangedDir, onConfirm, closeModal, openModal };
  },
});
</script>

<style scoped>
.remote-file-dialog {
  width: 80vw;
  max-width: 80vw;
  height: 75vh;
  max-height: 75vh;
  min-width: min(360px, 96vw);
}
.remote-file-dialog--full {
  width: 100vw;
  max-width: 100vw;
  height: 100%;
  max-height: 100%;
}
.remote-file-dialog__title {
  min-height: 40px;
}
@media (max-width: 1100px) {
  .remote-file-dialog:not(.remote-file-dialog--full) {
    width: 94vw;
    max-width: 94vw;
    height: 85vh;
    max-height: 85vh;
  }
}
</style>
