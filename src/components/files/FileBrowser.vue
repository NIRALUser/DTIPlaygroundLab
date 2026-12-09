<template>
  <div class="file-browser column no-wrap" @keydown="onRootKeydown">
    <!-- address row -->
    <div class="file-browser__bar row no-wrap items-center q-gutter-x-xs q-px-sm q-py-xs">
      <q-btn flat dense round icon="view_sidebar" :color="sideOpen ? 'primary' : 'grey-7'" aria-label="Show or hide the side panel"
             @click="sideOpen = !sideOpen">
        <q-tooltip>{{ sideOpen ? 'Hide' : 'Show' }} places, favorites and folders</q-tooltip>
      </q-btn>
      <q-btn flat dense round icon="arrow_upward" aria-label="Parent folder" :disable="!currentDir || currentDir === '/'" @click="goUp">
        <q-tooltip>Parent folder (Backspace, Alt+↑)</q-tooltip>
      </q-btn>
      <FileAddressBar ref="addressBar" :path="currentDir || '/'" :dirs-only="directory" @navigate="onTypedPath"
                      @editing="onAddressEditing" />
      <q-btn flat dense round icon="refresh" aria-label="Reload" :loading="loading" @click="reload">
        <q-tooltip>Reload the folder</q-tooltip>
      </q-btn>
      <q-btn flat dense round :icon="currentIsFavorite ? 'star' : 'star_outline'" :color="currentIsFavorite ? 'amber-8' : 'grey-7'"
             class="file-browser__fav-current" :disable="!currentDir"
             :aria-label="currentIsFavorite ? 'Remove this folder from favorites' : 'Add this folder to favorites'"
             @click="toggleFavoriteCurrent">
        <q-tooltip>{{ currentIsFavorite ? 'Remove this folder from favorites' : 'Add this folder to favorites' }}</q-tooltip>
      </q-btn>
    </div>

    <div class="col row no-wrap file-browser__body">
      <FileSidePanel v-if="sideOpen" class="file-browser__side" :class="{ 'file-browser__side--overlay': narrow }"
                     :current-dir="currentDir" :root="openRoot" :show-hidden="showHidden"
                     @navigate="onSideNavigate" @open-file="onSideOpenFile" />

      <div class="col column no-wrap file-browser__main" @mousedown="if (narrow && sideOpen) sideOpen = false;">
        <!-- list tools -->
        <div class="row no-wrap items-center q-gutter-x-sm q-px-sm q-py-xs file-browser__tools">
          <q-input ref="filterInput" v-model="filter" dense outlined clearable debounce="100" class="file-browser__filter"
                   placeholder="Filter names" aria-label="Filter names" @keydown="onFilterKeydown">
            <template #prepend><q-icon name="filter_list" size="18px" /></template>
          </q-input>
          <q-btn flat dense no-caps :icon="descending ? 'arrow_downward' : 'arrow_upward'" label="Name"
                 aria-label="Sort by name" @click="descending = !descending">
            <q-tooltip>Sorted by name {{ descending ? 'Z–A' : 'A–Z' }} (folders first)</q-tooltip>
          </q-btn>
          <q-space />
          <q-toggle v-if="normalizedExtensions" v-model="onlyMatching" dense size="sm" class="text-caption"
                    :label="`Only ${normalizedExtensions.join(' ')}`" />
          <q-toggle v-if="hasHiddenEntries || showHidden" v-model="showHidden" dense size="sm" class="text-caption" label="Hidden" />
        </div>

        <q-banner v-if="error" dense class="bg-red-1 text-negative q-mx-sm q-mb-xs file-browser__error" role="alert">
          <template #avatar><q-icon name="error_outline" color="negative" /></template>
          {{ error }}
          <template #action>
            <q-btn flat dense round size="sm" icon="close" aria-label="Dismiss" @click="error = null" />
          </template>
        </q-banner>

        <div class="col column no-wrap relative-position file-browser__listwrap">
          <FileList ref="list" class="col" :items="items" :selected="selection.paths" :focus="focus" :multiple="multiple"
                    :selectable="isSelectable" :favorites="favoritePaths" show-star
                    @row-click="onRowClick" @row-dblclick="onRowDblClick" @row-check="onRowCheck" @row-star="onRowStar"
                    @list-keydown="onListKeydown">
            <template #empty>
              <span v-if="loading">Loading…</span>
              <span v-else-if="filter">Nothing matches “{{ filter }}”.</span>
              <span v-else-if="entries.length && hiddenCount === entries.length">Only hidden entries here.</span>
              <span v-else-if="entries.length && normalizedExtensions && onlyMatching">No {{ normalizedExtensions.join(' / ') }} files here.</span>
              <span v-else>This folder is empty.</span>
            </template>
          </FileList>
          <q-inner-loading :showing="loading && !entries.length" />
        </div>
      </div>
    </div>

    <!-- footer -->
    <div class="file-browser__footer row no-wrap items-center q-px-sm q-py-xs q-gutter-x-sm">
      <div class="col ellipsis text-caption text-grey-8 file-browser__status">
        <template v-if="multiple && selection.paths.length">
          {{ selection.paths.length }} selected
          <q-btn flat dense no-caps size="sm" color="primary" label="Clear" class="q-ml-xs" @click="clearSelection" />
        </template>
        <template v-else>{{ statusText }}</template>
      </div>
      <q-btn flat no-caps label="Cancel" @click="$emit('cancel')" />
      <q-btn v-if="directory" no-caps :outline="selectedEntries.length > 0" :unelevated="!selectedEntries.length" color="primary"
             icon="check" label="Use this folder" class="file-browser__use-folder" :disable="!currentDir" @click="confirm(true)">
        <q-tooltip>{{ currentDir }}</q-tooltip>
      </q-btn>
      <q-btn v-if="!directory || selectedEntries.length" unelevated no-caps color="primary" class="file-browser__confirm"
             :icon="directory ? 'drive_file_move' : 'check'" :disable="!selectedEntries.length" @click="confirm(false)">
        <span class="ellipsis file-browser__confirm-label">{{ confirmLabel }}</span>
      </q-btn>
    </div>
  </div>
</template>

<script lang="ts">
// Server file browser (the body of RemoteFileSelectDialog): address bar with breadcrumbs and typed paths, side panel
// (places, favorites, recent folders, folder tree), a filterable, sortable single-column list with keyboard
// navigation and file / folder / multiple selection.
//
// Emits 'confirm' with the chosen entries [{path, name, is_dir, is_real}], 'cancel', and 'changed-dir' with each
// folder shown.
import { computed, defineComponent, nextTick, onMounted, PropType, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import FileList from './FileList.vue';
import FileAddressBar from './FileAddressBar.vue';
import FileSidePanel from './FileSidePanel.vue';
import { FileEntry, isHidden, normalizeExtensions, typeAheadIndex, viewEntries, ViewEntry } from 'src/files/entries';
import { baseName, normalizePath, parentOf } from 'src/files/paths';
import { clickSelect, emptySelection, moveFocus, retainSelection, selectAll, Selection, toggleSelect } from 'src/files/selection';
import { errorText } from 'src/files/listing';
import { serverFiles } from 'src/files/remote';
import { useFavoritesStore } from 'src/stores/favorites';
import { RECENT_FILES_KIND, useRecentStore } from 'src/stores/recent';

export interface PickedEntry { path: string; name: string; is_dir: boolean; is_real: boolean }

export default defineComponent({
  name: 'FileBrowser',
  components: { FileList, FileAddressBar, FileSidePanel },
  props: {
    root: { type: String, default: '/' },
    multiple: { type: Boolean, default: false },
    directory: { type: Boolean, default: false },
    extensions: { type: Array as PropType<unknown[] | null>, default: null },
    // folder to open at (the last folder of the dialog), null: the root
    startDir: { type: String as PropType<string | null>, default: null },
    // a path to open at and select (the caller's current value)
    initialPath: { type: String as PropType<string | null>, default: null },
  },
  emits: ['confirm', 'cancel', 'changed-dir'],
  setup(props, { emit }) {
    const $q = useQuasar();
    const favorites = useFavoritesStore();
    const recent = useRecentStore();

    const currentDir = ref<string | null>(null);
    const entries = ref<FileEntry[]>([]);
    const loading = ref(false);
    const error = ref<string | null>(null);
    const filter = ref<string | null>('');
    const showHidden = ref(false);
    const onlyMatching = ref(true);
    const descending = ref(false);
    const selection = ref<Selection>(emptySelection());
    const focus = ref(-1);
    const narrow = computed(() => $q.screen.lt.md);
    const sideOpen = ref(!narrow.value);
    const addressEditing = ref(false);
    // the root when the browser opened (the "Start" place; callers often echo changed-dir into the root)
    const openRoot = props.root;
    const list = ref<InstanceType<typeof FileList> | null>(null);
    const addressBar = ref<InstanceType<typeof FileAddressBar> | null>(null);
    const filterInput = ref<any>(null);
    let request = 0;
    let lastEmitted: string | null = null;

    const normalizedExtensions = computed(() => normalizeExtensions(props.extensions as unknown[] | null));
    const items = computed<ViewEntry[]>(() => viewEntries(entries.value, {
      filter: filter.value ?? '',
      showHidden: showHidden.value,
      extensions: normalizedExtensions.value,
      onlyMatching: onlyMatching.value,
      descending: descending.value,
    }));
    function isSelectable(item: ViewEntry): boolean {
      return props.directory ? item.entry.is_dir : (!item.entry.is_dir && item.matches);
    }
    const selItems = computed(() => items.value.map((v) => ({ path: v.entry.path, selectable: isSelectable(v) })));
    const byPath = computed(() => new Map(entries.value.map((e) => [e.path, e])));
    const selectedEntries = computed(() => selection.value.paths.map((p) => byPath.value.get(p)).filter((e): e is FileEntry => !!e));
    const hiddenCount = computed(() => entries.value.filter((e) => isHidden(e.name)).length);
    const hasHiddenEntries = computed(() => hiddenCount.value > 0);
    const favoritePaths = computed(() => favorites.items.map((f) => f.path));
    const currentIsFavorite = computed(() => !!currentDir.value && favorites.has(currentDir.value));

    const confirmLabel = computed(() => {
      const sel = selectedEntries.value;
      const what = props.directory ? 'folder' : 'file';
      if (!sel.length) return 'Select';
      if (sel.length === 1) return `Select ${props.directory ? 'folder ' : ''}“${sel[0].name}”`;
      return `Select ${sel.length} ${what}s`;
    });
    const statusText = computed(() => {
      if (!currentDir.value) return '';
      const dirs = items.value.filter((v) => v.entry.is_dir).length;
      const files = items.value.length - dirs;
      const shown = `${dirs} folder${dirs === 1 ? '' : 's'}, ${files} file${files === 1 ? '' : 's'}`;
      const hidden = entries.value.length - items.value.length;
      return hidden > 0 ? `${shown} (${hidden} not shown)` : shown;
    });

    function setListing(dir: string, list_: FileEntry[]) {
      const changed = dir !== currentDir.value;
      currentDir.value = dir;
      entries.value = list_;
      error.value = null;
      if (changed) {
        filter.value = '';
        selection.value = emptySelection();
        focus.value = -1;
      } else {
        selection.value = retainSelection(selItems.value, selection.value);
        focus.value = Math.min(focus.value, items.value.length - 1);
      }
      if (dir !== lastEmitted) {
        lastEmitted = dir;
        emit('changed-dir', dir);
      }
    }
    function selectName(name: string) {
      const i = items.value.findIndex((v) => v.entry.name === name);
      if (i < 0) return;
      focus.value = i;
      selection.value = clickSelect(selItems.value, emptySelection(), i, props.multiple);
      nextTick(() => list.value?.scrollTo(i));
    }

    // Show *path*: a folder, or a file (its folder, with the file selected). Keeps the current folder and shows an
    // error if the path is missing or cannot be read. Returns true on success.
    async function navigate(path: string, select?: string): Promise<boolean> {
      const p = normalizePath(path);
      const req = ++request;
      loading.value = true;
      try {
        const probe = await serverFiles.probe(p, true);
        if (req !== request) return false;
        if (probe.kind === 'missing') {
          error.value = `${p} does not exist or cannot be read.`;
          return false;
        }
        if (probe.kind === 'file') {
          const siblings = await serverFiles.list(probe.parent, true).catch(() => probe.entries);
          if (req !== request) return false;
          setListing(probe.parent, siblings);
          selectName(probe.name);
        } else {
          setListing(p, probe.entries);
          if (select) selectName(select);
        }
        return true;
      } catch (e) {
        if (req === request) error.value = `Cannot open ${p}: ${errorText(e)}`;
        return false;
      } finally {
        if (req === request) loading.value = false;
      }
    }
    async function reload() {
      if (currentDir.value) await navigate(currentDir.value);
    }
    function goUp() {
      const d = currentDir.value;
      if (!d || d === '/') return;
      navigate(parentOf(d), baseName(d));
    }
    function focusList() {
      nextTick(() => list.value?.focusList());
    }
    // leaving the path field (Escape, Enter) gives the keyboard back to the list, unless the focus went elsewhere
    function onAddressEditing(v: boolean) {
      addressEditing.value = v;
      if (!v) {
        nextTick(() => {
          const a = document.activeElement;
          if (!a || a === document.body) focusList();
        });
      }
    }
    async function onTypedPath(path: string) {
      await navigate(path);
      focusList();
    }
    function onSideNavigate(path: string) {
      navigate(path);
      if (narrow.value) sideOpen.value = false;
    }
    function onSideOpenFile(path: string) {
      navigate(parentOf(path), baseName(path));
      if (narrow.value) sideOpen.value = false;
    }

    // Opening: at the folder of initialPath (with it selected) if given, else at startDir, else at the root (the most
    // recent folder when the root is just '/'). A folder that fails shows the error and falls back to the root, then '/'.
    async function open() {
      const value = (props.initialPath ?? '').trim();
      if (value.startsWith('/')) {
        const p = normalizePath(value);
        if (p !== '/' && await navigate(parentOf(p), baseName(p))) { focusList(); return; }
        error.value = null;
      }
      const root = normalizePath(props.root || '/');
      let start = props.startDir ? normalizePath(props.startDir) : root;
      if (!props.startDir && root === '/') start = recent.get(RECENT_FILES_KIND)[0] ?? '/';
      if (!await navigate(start)) {
        const failed = error.value;
        if (start === root || !await navigate(root)) await navigate('/');
        if (failed) error.value = failed;
      }
      focusList();
    }
    onMounted(open);
    // the caller changed the root while the browser is shown (changed-dir echoes are ignored)
    watch(() => props.root, (nv) => {
      const r = normalizePath(nv || '/');
      if (currentDir.value !== null && r !== currentDir.value) navigate(r);
    });

    // --- selection
    function clearSelection() {
      selection.value = emptySelection();
    }
    function onRowClick(index: number, ev: MouseEvent) {
      focus.value = index;
      const ctrl = ev.ctrlKey || ev.metaKey;
      selection.value = clickSelect(selItems.value, selection.value, index, props.multiple, { ctrl, shift: ev.shiftKey });
    }
    function onRowCheck(index: number) {
      focus.value = index;
      selection.value = toggleSelect(selItems.value, selection.value, index);
    }
    function activate(index: number) {
      const v = items.value[index];
      if (!v) return;
      if (v.entry.is_dir) {
        navigate(v.entry.path);
        return;
      }
      if (!props.directory && isSelectable(v)) {
        if (!selection.value.paths.includes(v.entry.path) || !props.multiple) {
          selection.value = clickSelect(selItems.value, selection.value, index, props.multiple);
        }
        confirm(false);
      }
    }
    function onRowDblClick(index: number) {
      activate(index);
    }
    function onRowStar(index: number) {
      const v = items.value[index];
      if (v) favorites.toggle({ path: v.entry.path, name: v.entry.name, is_dir: v.entry.is_dir });
    }
    function toggleFavoriteCurrent() {
      const d = currentDir.value;
      if (d) favorites.toggle({ path: d, name: baseName(d), is_dir: true });
    }

    function confirm(useCurrentFolder: boolean) {
      let out: PickedEntry[];
      if (props.directory && (useCurrentFolder || !selectedEntries.value.length)) {
        if (!currentDir.value) return;
        out = [{ path: currentDir.value, name: baseName(currentDir.value), is_dir: true, is_real: true }];
      } else {
        out = selectedEntries.value.map((e) => ({ path: e.path, name: e.name, is_dir: e.is_dir, is_real: true }));
      }
      if (!out.length) return;
      if (currentDir.value) recent.add(RECENT_FILES_KIND, currentDir.value);
      emit('confirm', out);
    }

    // --- keyboard
    let typed = '';
    let typedAt = 0;
    function setFocus(i: number, ev?: KeyboardEvent) {
      if (i < 0) return;
      focus.value = i;
      const mods = { shift: !!ev?.shiftKey && props.multiple, ctrl: false };
      if (!(ev && (ev.ctrlKey || ev.metaKey))) selection.value = clickSelect(selItems.value, selection.value, i, props.multiple, mods);
      list.value?.scrollTo(i);
    }
    function onListKeydown(ev: KeyboardEvent) {
      const n = items.value.length;
      const ctrl = ev.ctrlKey || ev.metaKey;
      switch (ev.key) {
        case 'ArrowDown':
        case 'ArrowUp':
          if (ev.altKey) {
            if (ev.key === 'ArrowUp') { ev.preventDefault(); goUp(); }
            return;
          }
          ev.preventDefault();
          setFocus(moveFocus(n, focus.value, ev.key === 'ArrowDown' ? 1 : -1), ev);
          return;
        case 'PageDown':
        case 'PageUp':
          ev.preventDefault();
          setFocus(moveFocus(n, focus.value, ev.key === 'PageDown' ? 10 : -10), ev);
          return;
        case 'Home':
        case 'End':
          ev.preventDefault();
          setFocus(ev.key === 'Home' ? (n ? 0 : -1) : n - 1, ev);
          return;
        case 'Enter':
          ev.preventDefault();
          // Ctrl+Enter confirms (in a folder picker: the selected subfolder, or else the current folder)
          if (ctrl) confirm(false);
          else if (focus.value >= 0) activate(focus.value);
          else confirm(false);
          return;
        case 'Backspace':
          ev.preventDefault();
          goUp();
          return;
        case ' ':
          if (props.multiple && focus.value >= 0) {
            ev.preventDefault();
            onRowCheck(focus.value);
          }
          return;
        default:
          break;
      }
      if (ctrl && ev.key.toLowerCase() === 'a') {
        if (props.multiple) {
          ev.preventDefault();
          selection.value = selectAll(selItems.value);
        }
        return;
      }
      if (ctrl || ev.altKey || ev.key.length !== 1) return;
      if (ev.key === '/') {
        ev.preventDefault();
        addressBar.value?.startEdit('/');
        return;
      }
      // type-ahead
      const now = Date.now();
      typed = now - typedAt > 800 ? ev.key : typed + ev.key;
      typedAt = now;
      const i = typeAheadIndex(items.value.map((v) => v.entry.name), typed, Math.max(focus.value, typed.length === 1 ? focus.value : 0));
      if (i >= 0) {
        ev.preventDefault();
        setFocus(i);
      }
    }
    function onRootKeydown(ev: KeyboardEvent) {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'l') {
        ev.preventDefault();
        addressBar.value?.startEdit();
      }
    }
    function onFilterKeydown(ev: KeyboardEvent) {
      if (ev.key === 'Escape' && filter.value) {
        // clear the filter instead of closing the dialog
        ev.stopPropagation();
        ev.preventDefault();
        filter.value = '';
      } else if (ev.key === 'ArrowDown' || ev.key === 'Enter') {
        ev.preventDefault();
        if (items.value.length) setFocus(focus.value >= 0 ? focus.value : 0);
        focusList();
      }
    }
    // the shown items changed (filter, sort, hidden): keep only visible selected entries
    watch(items, () => {
      if (focus.value >= items.value.length) focus.value = items.value.length - 1;
      selection.value = retainSelection(selItems.value, selection.value);
    });
    watch(narrow, (v) => { if (v) sideOpen.value = false; });

    return {
      currentDir, entries, loading, error, filter, showHidden, onlyMatching, descending, selection, focus, sideOpen, narrow,
      addressEditing, openRoot, list, addressBar, filterInput, normalizedExtensions, items, isSelectable, selectedEntries, hiddenCount,
      hasHiddenEntries, favoritePaths, currentIsFavorite, confirmLabel, statusText,
      navigate, reload, goUp, open, onTypedPath, onAddressEditing, onSideNavigate, onSideOpenFile, clearSelection, onRowClick, onRowCheck,
      onRowDblClick, onRowStar, toggleFavoriteCurrent, confirm, onListKeydown, onRootKeydown, onFilterKeydown, focusList,
    };
  },
});
</script>

<style scoped>
.file-browser {
  height: 100%;
  min-height: 0;
}
.file-browser__bar {
  border-bottom: 1px solid rgba(0, 0, 0, 0.12);
}
.file-browser__body {
  min-height: 0;
  position: relative;
}
.file-browser__side {
  width: 260px;
  flex: none;
  border-right: 1px solid rgba(0, 0, 0, 0.12);
  background: #fafafa;
}
.file-browser__side--overlay {
  position: absolute;
  z-index: 5;
  top: 0;
  bottom: 0;
  left: 0;
  max-width: 85%;
  box-shadow: 2px 0 8px rgba(0, 0, 0, 0.2);
}
.file-browser__main {
  min-width: 0;
  min-height: 0;
}
.file-browser__filter {
  width: 240px;
  max-width: 45%;
}
.file-browser__listwrap {
  min-height: 0;
}
.file-browser__footer {
  border-top: 1px solid rgba(0, 0, 0, 0.12);
}
.file-browser__confirm-label {
  max-width: 280px;
  display: inline-block;
}
</style>
