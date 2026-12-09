<template>
  <div class="log-text">
    <div class="row items-center q-gutter-sm q-mb-xs no-wrap">
      <div class="text-subtitle2 text-bold ellipsis" :title="title">{{ title }}</div>
      <q-badge v-if="counts.errors" color="negative" :label="`${counts.errors} error line(s)`" />
      <q-badge v-if="counts.warnings" color="orange-8" :label="`${counts.warnings} warning line(s)`" />
      <q-space />
      <q-input dense outlined clearable v-model="search" placeholder="Show lines containing" class="log-search" />
      <q-toggle dense v-model="problemsOnly" label="Errors / warnings" />
      <q-btn v-if="!follow" dense flat icon="vertical_align_bottom" color="primary" @click="toEnd">
        <q-tooltip>Scroll to the end and follow new lines</q-tooltip>
      </q-btn>
    </div>
    <div class="text-caption text-grey-8">
      <span v-if="!filtering">
        <template v-if="view.truncated">Last {{ view.lines.length }} of {{ view.total }} lines</template>
        <template v-else>{{ view.total }} line(s)</template>
      </span>
      <span v-else>{{ view.matched }} matching line(s) of {{ view.total }}<template v-if="view.truncated">, last {{ view.lines.length }} shown</template></span>
      <q-btn v-if="view.truncated" dense flat size="sm" color="primary" label="Show all" @click="showAll = true" />
      <q-btn v-if="showAll && maxLines < view.total" dense flat size="sm" color="primary" :label="`Show last ${maxLines}`" @click="showAll = false" />
    </div>
    <pre ref="pre" class="log-pre" :style="{ maxHeight: height }" @scroll="onScroll"><span
      v-for="l in view.lines" :key="l.n" :class="levelClass(l.level)"><template v-if="filtering"><span class="log-n">{{ l.n }}</span><template
        v-for="(p, i) in parts(l.text)" :key="i"><mark v-if="p.match">{{ p.text }}</mark><template v-else>{{ p.text }}</template></template></template><template
        v-else>{{ l.text }}</template>
</span></pre>
  </div>
</template>

<script lang="ts">
import { defineComponent, computed, nextTick, onMounted, ref, watch } from 'vue';
import { countProblems, filterLogLines, highlightParts, isAtBottom, LineLevel } from 'src/pipeline/logLines';

// Read-only view of a log given as text (e.g. the live log of a run): search with highlighting, errors / warnings
// only, coloured problem lines. Keeps scrolled to the end as text arrives, unless the user scrolled up.
export default defineComponent({
  name: 'LogText',
  props: {
    text: { type: String, default: '' },
    title: { type: String, default: 'Execution Log' },
    // lines shown without "Show all" (the end of the log)
    maxLines: { type: Number, default: 2000 },
    height: { type: String, default: '320px' },
  },
  setup(props) {
    const search = ref<string | null>('');
    const problemsOnly = ref(false);
    const showAll = ref(false);
    const follow = ref(true);
    const pre = ref<HTMLElement | null>(null);

    const filtering = computed(() => !!(search.value || '').trim() || problemsOnly.value);
    const view = computed(() => filterLogLines(props.text, {
      search: search.value || '', problemsOnly: problemsOnly.value, maxLines: showAll.value ? Infinity : props.maxLines,
    }));
    const counts = computed(() => countProblems(props.text));
    const parts = (t: string) => highlightParts(t, search.value);
    const levelClass = (level: LineLevel) => (level === 'error' ? 'text-negative' : level === 'warning' ? 'log-warn' : '');

    function scrollToEnd() {
      const el = pre.value;
      if (el) el.scrollTop = el.scrollHeight;
    }
    function onScroll() {
      const el = pre.value;
      if (el) follow.value = isAtBottom(el.scrollTop, el.clientHeight, el.scrollHeight);
    }
    function toEnd() {
      follow.value = true;
      scrollToEnd();
    }
    watch(() => props.text, async () => {
      if (!follow.value) return;
      await nextTick();
      scrollToEnd();
    });
    // a new filter shows its last lines
    watch([search, problemsOnly], async () => {
      await nextTick();
      toEnd();
    });
    onMounted(scrollToEnd);

    return { search, problemsOnly, showAll, follow, pre, filtering, view, counts, parts, levelClass, onScroll, toEnd };
  },
});
</script>

<style scoped>
.log-text { padding: 8px 16px; }
.log-search { min-width: 200px; }
.log-pre {
  font-family: monospace; font-size: 12px; line-height: 1.35; background: #f9f9f9; border: 1px solid #e0e0e0;
  border-radius: 4px; padding: 8px; overflow: auto; white-space: pre-wrap; word-break: break-all; margin: 0;
}
.log-warn { color: #a86b00; }
.log-n { color: #9e9e9e; display: inline-block; min-width: 4em; user-select: none; }
mark { background: #fff176; color: inherit; padding: 0; }
</style>
