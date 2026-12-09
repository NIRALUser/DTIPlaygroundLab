<template>
  <div class="remote-file-navigator column no-wrap">
    <div class="row no-wrap items-center q-px-xs">
      <q-btn flat dense round size="sm" icon="arrow_upward" aria-label="Parent folder" :disable="currentRoot === '/'" @click="goUp" />
      <div class="col ellipsis text-caption text-grey-8" :title="currentRoot">{{ currentRoot }}</div>
      <q-btn flat dense round size="sm" icon="refresh" aria-label="Reload" @click="changeRoot(currentRoot)" />
    </div>
    <div v-if="errorMessage" class="text-negative text-caption q-px-sm">{{ errorMessage }}</div>
    <FileList ref="list" class="col" :items="items" :selected="selectedFiles.map((f) => f.path)" :focus="focus"
              :multiple="multiple" :selectable="isSelectable"
              @row-click="onRowClick" @row-dblclick="onRowDblClick" @row-check="onRowCheck" @list-keydown="onKeydown" />
  </div>
</template>

<script lang="ts">
// Compact server folder browser (a single list; used by the module editor). Double-click opens a folder or emits
// 'open-file' with the path of a file. Emits 'changed-dir' / 'update:root' when the folder changes and
// 'update:modelValue' with the selected entries. changeRoot(path) and currentRoot are exposed.
import { computed, defineComponent, onMounted, ref, watch } from 'vue';
import FileList from './files/FileList.vue';
import type { FileEntry, ViewEntry } from 'src/files/entries';
import { normalizeExtensions, viewEntries } from 'src/files/entries';
import { clickSelect, emptySelection, moveFocus, Selection, toggleSelect } from 'src/files/selection';
import { baseName, parentOf } from 'src/files/paths';
import { errorText } from 'src/files/listing';
import { serverFiles } from 'src/files/remote';

type RemoteFile = FileEntry & { is_real?: boolean };

export default defineComponent({
  name: 'RemoteFileNavigator',
  components: { FileList },
  props: {
    modelValue: { type: Array, required: false },
    cols: { type: Number, required: false, default: 1 }, // unused (kept for compatibility)
    root: { type: String, required: false, default: '/' },
    multiple: { type: Boolean, required: false, default: false },
    directory: { type: Boolean, required: false, default: false },
    extensions: { type: Array, default: null },
    singlecolumn: { type: Boolean, default: false }, // the list is always one column now
  },
  emits: ['update:modelValue', 'changed-dir', 'update:root', 'open-file'],
  setup(props, ctx) {
    const files = ref<RemoteFile[]>([]);
    const currentRoot = ref<string>(props.root);
    const errorMessage = ref<string | null>(null);
    const selection = ref<Selection>(emptySelection());
    const focus = ref(-1);
    const list = ref<InstanceType<typeof FileList> | null>(null);
    let request = 0;
    let pendingRoot: string | null = null;

    const items = computed(() => viewEntries(files.value, {
      extensions: normalizeExtensions(props.extensions as unknown[] | null), onlyMatching: true,
    }));
    const isSelectable = (v: ViewEntry) => (props.directory ? v.entry.is_dir : !v.entry.is_dir);
    const selItems = computed(() => items.value.map((v) => ({ path: v.entry.path, selectable: isSelectable(v) })));
    const selectedFiles = computed<RemoteFile[]>(() => {
      const byPath = new Map(files.value.map((f) => [f.path, f]));
      return selection.value.paths.map((p) => byPath.get(p)).filter((f): f is RemoteFile => !!f)
        .map((f) => ({ ...f, is_real: true }));
    });

    async function loadDir(rootdir: string, emitChange: boolean, select?: string) {
      const req = ++request;
      pendingRoot = rootdir;
      let entries: FileEntry[];
      try {
        entries = await serverFiles.list(rootdir, true);
      } catch (e) {
        if (req !== request) return;
        pendingRoot = null;
        errorMessage.value = `Cannot list ${rootdir}: ${errorText(e)}`;
        return;
      }
      if (req !== request) return;
      pendingRoot = null;
      errorMessage.value = null;
      selection.value = emptySelection();
      focus.value = -1;
      currentRoot.value = rootdir;
      files.value = entries;
      if (select) {
        const i = items.value.findIndex((v) => v.entry.name === select);
        if (i >= 0) { focus.value = i; list.value?.scrollTo(i); }
      }
      if (emitChange) {
        ctx.emit('changed-dir', currentRoot.value);
        ctx.emit('update:root', currentRoot.value);
      }
    }
    function changeRoot(rootdir: string) {
      return loadDir(rootdir, true);
    }
    function goUp() {
      loadDir(parentOf(currentRoot.value), true, baseName(currentRoot.value));
    }
    function onRowClick(index: number, ev: MouseEvent) {
      focus.value = index;
      selection.value = clickSelect(selItems.value, selection.value, index, props.multiple,
        { ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey });
    }
    function onRowCheck(index: number) {
      selection.value = toggleSelect(selItems.value, selection.value, index);
    }
    function onRowDblClick(index: number) {
      const v = items.value[index];
      if (!v) return;
      if (v.entry.is_dir) changeRoot(v.entry.path); else ctx.emit('open-file', v.entry.path);
    }
    function onKeydown(ev: KeyboardEvent) {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        const i = moveFocus(items.value.length, focus.value, ev.key === 'ArrowDown' ? 1 : -1);
        if (i >= 0) {
          focus.value = i;
          selection.value = clickSelect(selItems.value, selection.value, i, props.multiple, { shift: ev.shiftKey });
          list.value?.scrollTo(i);
        }
      } else if (ev.key === 'Enter' && focus.value >= 0) {
        ev.preventDefault();
        onRowDblClick(focus.value);
      } else if (ev.key === 'Backspace') {
        ev.preventDefault();
        goUp();
      }
    }

    watch(selectedFiles, (nv) => { ctx.emit('update:modelValue', nv); });
    watch(() => props.root, (nv) => {
      // skip the echo of the folder already shown (or being loaded)
      if (nv === currentRoot.value && pendingRoot === null) return;
      if (nv === pendingRoot) return;
      changeRoot(nv);
    });
    onMounted(() => { loadDir(props.root, false); });
    return { files, currentRoot, errorMessage, selectedFiles, focus, items, list, isSelectable, changeRoot, goUp,
      onRowClick, onRowCheck, onRowDblClick, onKeydown };
  },
});
</script>

<style scoped>
.remote-file-navigator {
  height: 100%;
  min-height: 200px;
}
</style>
