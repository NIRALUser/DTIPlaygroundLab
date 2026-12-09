<template>
  <div class="address-bar col">
    <div v-if="!editing" class="address-bar__box row no-wrap items-center">
      <div ref="crumbsEl" class="address-bar__crumbs col row no-wrap items-center" role="navigation" aria-label="Current folder"
           title="Click to type a path (Ctrl+L)" @click.self="startEdit()">
        <template v-for="(c, i) in crumbs" :key="c.path">
          <q-icon v-if="i > 1" name="chevron_right" size="16px" color="grey-6" class="address-bar__sep" />
          <q-btn flat dense no-caps class="address-bar__crumb" :class="{ 'text-weight-bold': i === crumbs.length - 1 }"
                 :icon="i === 0 ? 'dns' : undefined" :label="i === 0 ? undefined : c.label"
                 :aria-label="i === 0 ? 'Computer root /' : c.label" :data-crumb="c.path"
                 @click="$emit('navigate', c.path)" />
        </template>
        <div class="col self-stretch address-bar__rest" @click="startEdit()" />
      </div>
      <q-btn flat dense round size="sm" icon="edit" color="grey-7" aria-label="Type a path" @click="startEdit()">
        <q-tooltip>Type or paste a path (Ctrl+L)</q-tooltip>
      </q-btn>
    </div>
    <div v-else class="address-bar__edit">
      <q-input ref="inputEl" v-model="text" dense outlined autofocus spellcheck="false" autocomplete="off"
               class="address-bar__input" aria-label="Path" placeholder="/path/to/folder or file — Tab completes, Enter opens"
               @keydown="onKeydown" @blur="onBlur" @update:model-value="scheduleSuggest">
        <template #append>
          <q-btn flat dense round size="sm" icon="arrow_forward" aria-label="Go" @mousedown.prevent @click="submit" />
        </template>
      </q-input>
      <div v-if="suggestions.length" class="address-bar__suggest shadow-4" role="listbox" @mousedown.prevent>
        <div v-for="(s, i) in suggestions" :key="s.path" role="option" :aria-selected="i === active ? 'true' : 'false'"
             class="address-bar__option row no-wrap items-center" :class="{ 'address-bar__option--active': i === active }"
             @click="choose(i)">
          <q-icon :name="s.is_dir ? 'folder' : 'description'" :color="s.is_dir ? 'amber-8' : 'grey-6'" size="18px" class="q-mr-sm" />
          <span class="ellipsis">{{ s.name }}{{ s.is_dir ? '/' : '' }}</span>
        </div>
        <div v-if="more > 0" class="text-caption text-grey-7 q-px-sm">… {{ more }} more</div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
// Address bar of the file browser: the current folder as clickable breadcrumbs, or (click, Ctrl+L, '/') a path
// field with Tab completion from the listing of the typed path's folder (debounced, cached).
import { computed, defineComponent, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import type { QInput } from 'quasar';
import { breadcrumbs, completePath, completionCandidates, splitForCompletion } from 'src/files/paths';
import type { FileEntry } from 'src/files/entries';
import { serverFiles } from 'src/files/remote';

const MAX_SUGGESTIONS = 50;

export default defineComponent({
  name: 'FileAddressBar',
  props: {
    path: { type: String, default: '/' },
    dirsOnly: { type: Boolean, default: false },
  },
  emits: ['navigate', 'editing'],
  setup(props, { emit }) {
    const editing = ref(false);
    const text = ref('');
    const inputEl = ref<QInput | null>(null);
    const crumbsEl = ref<HTMLElement | null>(null);
    const suggestions = ref<FileEntry[]>([]);
    const more = ref(0);
    const active = ref(-1);
    const crumbs = computed(() => breadcrumbs(props.path));
    let timer: ReturnType<typeof setTimeout> | null = null;
    let suggestReq = 0;

    function startEdit(initial?: string) {
      text.value = initial ?? (props.path === '/' ? '/' : `${props.path}/`);
      suggestions.value = [];
      active.value = -1;
      editing.value = true;
      emit('editing', true);
      nextTick(() => {
        const el = inputEl.value?.nativeEl as HTMLInputElement | undefined;
        el?.focus();
        el?.setSelectionRange(text.value.length, text.value.length);
      });
    }
    function stopEdit() {
      if (!editing.value) return;
      editing.value = false;
      suggestions.value = [];
      if (timer) { clearTimeout(timer); timer = null; }
      emit('editing', false);
    }
    async function loadSuggestions() {
      const req = ++suggestReq;
      const { dir, prefix } = splitForCompletion(text.value);
      let entries: FileEntry[];
      try { entries = await serverFiles.list(dir); } catch (e) { entries = []; }
      if (req !== suggestReq || !editing.value) return;
      const hits = completionCandidates(entries, prefix, props.dirsOnly);
      // nothing to suggest for an exact, complete folder name
      suggestions.value = hits.slice(0, MAX_SUGGESTIONS);
      more.value = Math.max(0, hits.length - MAX_SUGGESTIONS);
      active.value = -1;
    }
    function scheduleSuggest() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; loadSuggestions(); }, 200);
    }
    async function complete() {
      const { dir } = splitForCompletion(text.value);
      let entries: FileEntry[];
      try { entries = await serverFiles.list(dir); } catch (e) { return; }
      const r = completePath(text.value, entries, props.dirsOnly);
      text.value = r.text;
      await loadSuggestions();
    }
    function submit() {
      const p = text.value.trim();
      if (!p) return;
      stopEdit();
      emit('navigate', p);
    }
    function choose(i: number) {
      const s = suggestions.value[i];
      if (!s) return;
      if (s.is_dir) {
        text.value = `${s.path}/`;
        loadSuggestions();
        nextTick(() => (inputEl.value?.nativeEl as HTMLInputElement | undefined)?.focus());
      } else {
        text.value = s.path;
        submit();
      }
    }
    function onKeydown(ev: KeyboardEvent) {
      if (ev.key === 'Tab' && !ev.shiftKey) {
        ev.preventDefault();
        if (active.value >= 0) choose(active.value); else complete();
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        if (active.value >= 0 && suggestions.value[active.value]) {
          text.value = suggestions.value[active.value].path;
          submit();
        } else {
          submit();
        }
      } else if (ev.key === 'Escape') {
        // stop here: the dialog closes on Escape otherwise
        ev.stopPropagation();
        ev.preventDefault();
        if (suggestions.value.length) { suggestions.value = []; active.value = -1; } else stopEdit();
      } else if (ev.key === 'ArrowDown' && suggestions.value.length) {
        ev.preventDefault();
        active.value = Math.min(suggestions.value.length - 1, active.value + 1);
      } else if (ev.key === 'ArrowUp' && suggestions.value.length) {
        ev.preventDefault();
        active.value = Math.max(-1, active.value - 1);
      }
      ev.stopPropagation(); // keys typed here are not list shortcuts
    }
    function onBlur() {
      // leave the field when the focus goes elsewhere (clicks on suggestions keep it: mousedown.prevent)
      setTimeout(() => {
        const el = inputEl.value?.nativeEl as HTMLInputElement | undefined;
        if (editing.value && document.activeElement !== el) stopEdit();
      }, 150);
    }
    // keep the last crumb visible
    const toEnd = () => {
      const el = crumbsEl.value;
      if (el) el.scrollLeft = el.scrollWidth;
    };
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(toEnd) : null;
    watch(crumbsEl, (el, old) => {
      if (old) resize?.unobserve(old);
      if (el) resize?.observe(el);
    });
    watch([() => props.path, editing], async () => {
      await nextTick();
      toEnd();
    }, { immediate: true });
    onBeforeUnmount(() => {
      if (timer) clearTimeout(timer);
      resize?.disconnect();
    });
    return { editing, text, inputEl, crumbsEl, crumbs, suggestions, more, active, startEdit, stopEdit, scheduleSuggest,
      onKeydown, onBlur, submit, choose };
  },
});
</script>

<style scoped>
.address-bar {
  position: relative;
  min-width: 0;
}
.address-bar__box {
  min-height: 36px;
  border: 1px solid rgba(0, 0, 0, 0.18);
  border-radius: 4px;
  padding: 0 2px;
  background: white;
}
.address-bar__crumbs {
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  cursor: text;
}
.address-bar__sep {
  flex: none;
}
.address-bar__crumb {
  flex: none;
  padding: 0 4px;
  min-height: 28px;
}
.address-bar__rest {
  min-width: 24px;
}
.address-bar__edit {
  position: relative;
}
.address-bar__suggest {
  position: absolute;
  left: 0;
  right: 0;
  top: 100%;
  z-index: 10;
  background: white;
  max-height: 260px;
  overflow-y: auto;
  border-radius: 0 0 4px 4px;
}
.address-bar__option {
  padding: 4px 8px;
  cursor: pointer;
}
.address-bar__option:hover,
.address-bar__option--active {
  background: rgba(25, 118, 210, 0.12);
}
</style>
