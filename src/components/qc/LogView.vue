<template>
  <div class="qc-log">
    <div class="row items-center q-gutter-sm q-mb-xs">
      <div class="text-caption text-grey-8 ellipsis" :title="path">{{ path }}</div>
      <q-space />
      <q-input dense outlined clearable v-model="search" placeholder="Show lines containing" style="min-width: 200px" />
      <q-toggle dense v-model="problemsOnly" label="Errors / warnings" />
      <q-btn dense flat icon="refresh" @click="load" :loading="loading"><q-tooltip>Reload</q-tooltip></q-btn>
    </div>
    <div v-if="loading && text === null" class="row items-center q-gutter-sm text-grey-8"><q-spinner size="20px" /><span>Loading ...</span></div>
    <div v-else-if="text === null" class="text-grey-8">The file could not be read (missing or not a text file).</div>
    <div v-else-if="!text.trim()" class="text-grey-8">The file is empty.</div>
    <template v-else>
      <div v-if="partial" class="text-caption text-warning">
        Large file ({{ bytes(totalBytes) }}): only its last {{ bytes(tailBytes) }} are loaded<span v-if="!canLoadAll">; the whole file is too large to show here</span>.
        <q-btn v-if="canLoadAll" dense flat size="sm" color="primary" label="Load the whole file" @click="loadAll" />
      </div>
      <div class="text-caption text-grey-8">
        <span v-if="!search && !problemsOnly">Last {{ shown.shown }} of {{ shown.total }} loaded lines</span>
        <span v-else>{{ visibleLines.length }} matching line(s)</span>
        <q-btn v-if="!search && !problemsOnly && shown.shown < shown.total" dense flat size="sm" color="primary" label="Show more" @click="lineCount += 1000" />
        <q-btn v-if="!search && !problemsOnly && shown.shown < shown.total" dense flat size="sm" color="primary" label="Show all loaded" @click="lineCount = Infinity" />
      </div>
      <pre ref="pre" class="qc-pre"><span v-for="(l, i) in visibleLines" :key="i" :class="lineClass(l)">{{ l }}
</span></pre>
    </template>
  </div>
</template>

<script lang="ts">
import { defineComponent, ref, computed, onMounted, watch, nextTick } from 'vue';
import { readTextOrNull, readTail, fileSize } from 'src/api/files';
import { formatBytes, LOG_TAIL_BYTES, SMALL_TABLE_BYTES } from 'src/qc/summarize';
import { tail } from 'src/qc/parsers';

const PROBLEM = /error|warning|exception|traceback|failed/i;

// Monospace view of the end of a text file (logs, module reports).
export default defineComponent({
  name: 'LogView',
  props: {
    path: { type: String, required: true },
    lines: { type: Number, default: 400 },
  },
  setup(props) {
    const text = ref<string | null>(null);
    const loading = ref(false);
    const lineCount = ref(props.lines);
    const search = ref('');
    const problemsOnly = ref(false);
    const pre = ref<HTMLElement | null>(null);
    const partial = ref(false);
    const totalBytes = ref<number | null>(null);
    const canLoadAll = computed(() => totalBytes.value !== null && totalBytes.value <= SMALL_TABLE_BYTES);
    // the end of the file (byte range); the whole file only on request, and only when it is not large
    async function load() {
      loading.value = true;
      try {
        const t = await readTail(props.path, LOG_TAIL_BYTES);
        text.value = t.text;
        partial.value = t.truncated;
        totalBytes.value = t.totalBytes;
      } catch (e) {
        totalBytes.value = await fileSize(props.path);
        text.value = totalBytes.value !== null && totalBytes.value <= SMALL_TABLE_BYTES ? await readTextOrNull(props.path) : null;
        partial.value = false;
      }
      loading.value = false;
      await nextTick();
      if (pre.value) pre.value.scrollTop = pre.value.scrollHeight;
    }
    async function loadAll() {
      if (!canLoadAll.value) return;
      loading.value = true;
      const all = await readTextOrNull(props.path);
      if (all !== null) { text.value = all; partial.value = false; lineCount.value = Infinity; }
      loading.value = false;
    }
    onMounted(load);
    watch(() => props.path, load);
    const shown = computed(() => tail(text.value || '', lineCount.value));
    const visibleLines = computed(() => {
      const s = (search.value || '').toLowerCase();
      if (!s && !problemsOnly.value) return shown.value.text.split('\n');
      return (text.value || '').split(/\r?\n/).filter((l) => (!s || l.toLowerCase().includes(s)) && (!problemsOnly.value || PROBLEM.test(l)));
    });
    const lineClass = (l: string) => (/error|exception|traceback|failed/i.test(l) ? 'text-negative' : /warning/i.test(l) ? 'qc-warn' : '');
    return { text, loading, lineCount, search, problemsOnly, pre, load, loadAll, shown, visibleLines, lineClass, partial, totalBytes,
      canLoadAll, tailBytes: LOG_TAIL_BYTES, bytes: formatBytes };
  },
});
</script>

<style scoped>
.qc-pre {
  font-family: monospace; font-size: 12px; line-height: 1.35; background: #f9f9f9; border: 1px solid #e0e0e0;
  border-radius: 4px; padding: 8px; max-height: 480px; overflow: auto; white-space: pre-wrap; word-break: break-all; margin: 0;
}
.qc-warn { color: #a86b00; }
</style>
