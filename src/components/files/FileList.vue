<template>
  <div ref="rootEl" class="file-list column no-wrap" tabindex="0" role="listbox"
       :aria-multiselectable="multiple ? 'true' : 'false'" :aria-activedescendant="focus >= 0 ? rowId(focus) : undefined"
       @keydown="$emit('list-keydown', $event)">
    <div v-if="!items.length" class="file-list__empty text-grey-7 q-pa-md">
      <slot name="empty">This folder is empty.</slot>
    </div>
    <q-virtual-scroll v-else ref="scroller" class="col file-list__scroll" :items="items" :virtual-scroll-item-size="rowHeight"
                      :virtual-scroll-slice-size="40" v-slot="{ item, index }">
      <div :key="item.entry.path" :id="rowId(index)" role="option" :aria-selected="selectedSet.has(item.entry.path) ? 'true' : 'false'"
           class="file-row row no-wrap items-center"
           :class="{
             'file-row--selected': selectedSet.has(item.entry.path),
             'file-row--focus': index === focus,
             'file-row--dim': !selectable(item),
           }"
           :style="{ height: rowHeight + 'px' }"
           :data-path="item.entry.path"
           :title="item.entry.path"
           @mousedown="onMouseDown"
           @click="$emit('row-click', index, $event)"
           @dblclick="$emit('row-dblclick', index, $event)">
        <div v-if="multiple" class="file-row__check">
          <q-checkbox v-if="selectable(item)" dense size="xs" :model-value="selectedSet.has(item.entry.path)"
                      :aria-label="`Select ${item.entry.name}`" @click.stop @update:model-value="$emit('row-check', index)" />
        </div>
        <q-icon :name="info(item).icon" :color="info(item).color" size="20px" class="q-mx-sm" />
        <div class="col ellipsis file-row__name">{{ item.entry.name }}</div>
        <q-btn v-if="showStar" flat dense round size="sm" class="file-row__star"
               :class="{ 'file-row__star--on': favoriteSet.has(item.entry.path) }"
               :icon="favoriteSet.has(item.entry.path) ? 'star' : 'star_outline'"
               :color="favoriteSet.has(item.entry.path) ? 'amber-8' : 'grey-6'"
               :aria-label="favoriteSet.has(item.entry.path) ? `Remove ${item.entry.name} from favorites` : `Add ${item.entry.name} to favorites`"
               @click.stop="$emit('row-star', index)" @dblclick.stop />
      </div>
    </q-virtual-scroll>
  </div>
</template>

<script lang="ts">
// Single-column list of folder entries (virtual scrolling: fast with thousands of entries). Presentational: the
// parent owns the selection, focus and keyboard handling (list-keydown).
import { computed, defineComponent, PropType, ref } from 'vue';
import type { QVirtualScroll } from 'quasar';
import { KIND_INFO, ViewEntry } from 'src/files/entries';

let instances = 0;

export default defineComponent({
  name: 'FileList',
  props: {
    items: { type: Array as PropType<ViewEntry[]>, required: true },
    selected: { type: Array as PropType<string[]>, default: () => [] },
    focus: { type: Number, default: -1 },
    multiple: { type: Boolean, default: false },
    // which entries can be selected
    selectable: { type: Function as PropType<(item: ViewEntry) => boolean>, default: () => true },
    favorites: { type: Array as PropType<string[]>, default: () => [] },
    showStar: { type: Boolean, default: false },
    rowHeight: { type: Number, default: 32 },
  },
  emits: ['row-click', 'row-dblclick', 'row-check', 'row-star', 'list-keydown'],
  setup(props) {
    const uid = `file-list-${(instances += 1)}`;
    const rootEl = ref<HTMLElement | null>(null);
    const scroller = ref<QVirtualScroll | null>(null);
    const selectedSet = computed(() => new Set(props.selected));
    const favoriteSet = computed(() => new Set(props.favorites));
    const rowId = (i: number) => `${uid}-row-${i}`;
    const info = (item: ViewEntry) => KIND_INFO[item.kind];

    // scroll as little as needed to show row *index*
    function scrollTo(index: number) {
      if (index < 0 || !scroller.value) return;
      const el = scroller.value.$el as HTMLElement;
      const h = props.rowHeight;
      const top = index * h;
      if (top < el.scrollTop) scroller.value.scrollTo(index, 'start-force');
      else if (top + h > el.scrollTop + el.clientHeight) scroller.value.scrollTo(index, 'end-force');
    }
    function focusList() {
      rootEl.value?.focus({ preventScroll: true });
    }
    // shift-click would select the page text
    function onMouseDown(ev: MouseEvent) {
      if (ev.shiftKey || ev.detail > 1) ev.preventDefault();
      focusList();
    }
    return { rootEl, scroller, selectedSet, favoriteSet, info, rowId, scrollTo, focusList, onMouseDown };
  },
});
</script>

<style scoped>
.file-list {
  outline: none;
  min-height: 0;
  user-select: none;
}
.file-list:focus-visible {
  box-shadow: inset 0 0 0 2px rgba(25, 118, 210, 0.35);
}
.file-list__scroll {
  min-height: 0;
}
.file-row {
  cursor: pointer;
  padding-right: 4px;
  border-radius: 4px;
}
.file-row:hover {
  background: rgba(0, 0, 0, 0.04);
}
.file-row--selected,
.file-row--selected:hover {
  background: rgba(25, 118, 210, 0.14);
}
.file-row--focus {
  box-shadow: inset 0 0 0 1px var(--q-primary);
}
.file-row--dim {
  color: #9e9e9e;
}
.file-row--dim .q-icon {
  opacity: 0.5;
}
.file-row__check {
  width: 28px;
  padding-left: 6px;
}
.file-row__name {
  min-width: 0;
}
.file-row__star {
  visibility: hidden;
}
.file-row:hover .file-row__star,
.file-row--focus .file-row__star,
.file-row__star--on {
  visibility: visible;
}
</style>
