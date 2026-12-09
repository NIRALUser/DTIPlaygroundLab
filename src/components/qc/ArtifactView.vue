<template>
  <div class="qc-artifact">
    <!-- files that are not tables -->
    <ImageGallery v-if="artifact.kind === 'image'" :files="[artifact.path]" />
    <ImageGallery v-else-if="artifact.kind === 'gallery'" :dir="artifact.path" />
    <LogView v-else-if="artifact.kind === 'log'" :path="artifact.path" />
    <div v-else-if="artifact.kind === 'pdf'" class="row items-center q-gutter-sm">
      <q-btn outline color="primary" icon="picture_as_pdf" label="Open PDF" type="a" :href="url" target="_blank" :disable="!url" />
      <span class="text-caption text-grey-8">{{ artifact.path }} (opens or downloads in the browser; not found if the step did not write it)</span>
    </div>
    <div v-else-if="link" class="row items-center q-gutter-sm">
      <q-btn outline color="primary" no-caps :icon="artifact.kind === 'dwi' ? 'view_in_ar' : 'timeline'"
             :label="artifact.kind === 'dwi' ? 'Open in DWI viewer' : 'Open in tract viewer'" :to="link" />
      <span class="text-caption text-grey-8 ellipsis" :title="artifact.path">{{ artifact.path }}<span
        v-if="artifact.files"> ({{ artifact.files.join(', ') }})</span></span>
    </div>
    <template v-else-if="artifact.kind === 'status'">
      <div v-if="loading" class="row items-center q-gutter-sm text-grey-8"><q-spinner size="20px" /><span>Loading ...</span></div>
      <div v-else-if="error" class="text-negative">{{ error }}</div>
      <q-markup-table v-else flat bordered dense separator="cell" class="qc-kv">
        <tbody>
          <tr v-for="(v, k) in statusData" :key="k">
            <td class="text-grey-8">{{ k }}</td>
            <td>
              <q-chip v-if="k === 'status' || k === 'state'" dense square :color="stateColor(String(v))" text-color="white">{{ v }}</q-chip>
              <span v-else>{{ typeof v === 'object' ? JSON.stringify(v) : v }}</span>
            </td>
          </tr>
        </tbody>
      </q-markup-table>
    </template>

    <!-- tables -->
    <template v-else>
      <div v-if="loading" class="row items-center q-gutter-sm text-grey-8"><q-spinner size="20px" /><span>Loading {{ artifact.name }} ...</span></div>
      <div v-else-if="error" class="text-negative">{{ error }}</div>
      <div v-else-if="!table || !table.columns.length" class="text-grey-8">The table {{ artifact.name }} is empty.</div>
      <template v-else>
        <!-- large file: first rows only, whole file streamed on demand -->
        <div v-if="preview" class="q-mb-sm">
          <q-banner dense class="bg-orange-1">
            Large file ({{ bytes(totalBytes) }}): showing the first {{ table.rows.length }} rows only. Sorting, filtering and
            the counts below apply to these rows<span v-if="whole"> unless marked "whole file"</span>.
            <template v-slot:action>
              <q-btn v-if="!scanning" dense flat color="primary" icon="query_stats" :label="whole ? 'Summarize again' : 'Summarize whole file'" @click="scan" />
              <q-btn v-else dense flat color="negative" icon="stop" label="Cancel" @click="cancelScan" />
            </template>
          </q-banner>
          <div v-if="scanning" class="q-mt-xs">
            <q-linear-progress :value="progress" size="10px" color="primary" />
            <div class="text-caption text-grey-8">Reading the whole file: {{ bytes(scannedBytes) }} of {{ bytes(totalBytes) }}, {{ scannedRows }} rows</div>
          </div>
          <div v-if="scanError" class="text-negative">{{ scanError }}</div>
          <div v-if="whole" class="q-mt-xs">
            <b>Whole file:</b> {{ whole.rows }} rows<span v-if="whole.flagColumns.length">, <span class="text-negative">{{ whole.flaggedRows }} flagged</span>
            ({{ whole.flagColumns.join(', ') }})</span>.
            <q-toggle v-if="whole.flagColumns.length" dense v-model="flaggedOnly" color="negative"
                      :label="`Show the flagged rows of the whole file${whole.flaggedCapped ? ` (first ${whole.flagged.rows.length})` : ''}`" />
          </div>
        </div>
        <!-- one-row summaries -->
        <template v-if="artifact.kind === 'summary' && table.rows.length === 1 && !asTable">
          <q-markup-table v-if="paired.paired.length" flat bordered dense separator="cell" class="qc-kv q-mb-sm">
            <thead><tr><th class="text-left">Value</th><th class="text-right">Raw input</th><th class="text-right">Preprocessed</th></tr></thead>
            <tbody>
              <tr v-for="p in paired.paired" :key="p.key">
                <td :title="p.key">{{ p.label }}</td>
                <td class="text-right qc-num">{{ fmt(p.raw) }}</td>
                <td class="text-right qc-num" :class="flipWarning(p) ? 'text-negative text-weight-bold' : ''">{{ fmt(p.qced) }}</td>
              </tr>
            </tbody>
          </q-markup-table>
          <q-markup-table v-if="paired.rest.length" flat bordered dense separator="cell" class="qc-kv">
            <tbody>
              <tr v-for="e in paired.rest" :key="e.key">
                <td :title="e.key">{{ e.label }}</td>
                <td class="text-right qc-num qc-wrap">{{ fmt(e.value) }}</td>
              </tr>
            </tbody>
          </q-markup-table>
          <div v-if="flipNote" class="text-negative q-mt-xs">{{ flipNote }}</div>
          <q-btn dense flat size="sm" color="primary" label="Show as table" class="q-mt-xs" @click="asTable = true" />
        </template>

        <!-- per volume tables: charts -->
        <template v-else-if="charts.length">
          <div v-for="(c, i) in charts" :key="i" class="q-mb-md">
            <LineChart :x="c.x" :series="c.series" :title="c.title" :x-label="c.xLabel" :y-label="c.yLabel" :x-info="xInfo"
                       :height="i === 0 ? 220 : 170" />
            <div v-if="c.note" class="text-caption text-negative">{{ c.note }}</div>
          </div>
          <q-expansion-item dense icon="table_chart" label="Table" header-class="text-primary">
            <QcTable :table="table" :highlight-rows="chartMarks" />
          </q-expansion-item>
        </template>

        <!-- registration QC -->
        <template v-else-if="artifact.kind === 'regqc'">
          <div class="q-mb-sm">
            <b>{{ reg.flagged }}</b> of {{ reg.total }} session(s) flagged as registration outliers
            <span v-if="reg.rule">(rule: {{ reg.rule }})</span>.
            <span v-if="reg.topContributors.length" class="text-grey-8">Metric contributing most:
              <span v-for="[k, n] in reg.topContributors" :key="k" class="q-mr-sm">{{ k }} ({{ n }})</span></span>
          </div>
          <div v-if="reg.flaggedIds.length" class="q-mb-sm">
            <q-chip v-for="id in reg.flaggedIds" :key="id" dense square color="red-1" text-color="negative" icon="flag">{{ id }}</q-chip>
          </div>
          <QcTable :table="shownTable" />
        </template>

        <!-- profile QC -->
        <template v-else-if="artifact.kind === 'profileqc'">
          <div class="q-mb-sm">
            <b>{{ tractTotals.outliers }}</b> of {{ tractTotals.profiles }} (tract, scan) profile groups flagged
            ({{ tractTotals.value }} value outliers, {{ tractTotals.shape }} shape outliers) in {{ tractSummary.rows.length }} tract(s)
            <span class="text-grey-8">({{ scope }})</span>.
          </div>
          <q-expansion-item dense default-opened icon="summarize" :label="`Per tract (${scope})`" header-class="text-primary">
            <QcTable :table="tractSummary" :rows-per-page="10" />
          </q-expansion-item>
          <q-expansion-item dense icon="table_chart" :label="flaggedOnly && whole ? 'Flagged profiles (whole file)' : 'All profiles'" header-class="text-primary">
            <div class="text-caption text-grey-8 q-px-sm">
              <q-icon name="ssid_chart" color="primary" /> on a row: that profile against the normative mean ± SD of its age bin
              (section Profiles).
            </div>
            <QcTable :table="shownTable" :row-action="normAction" @row-action="showNorm" />
          </q-expansion-item>
        </template>

        <!-- excluded cases -->
        <template v-else-if="artifact.kind === 'excluded'">
          <div class="q-mb-sm">
            {{ whole ? whole.rows : table.rows.length }} exclusion(s) <span class="text-grey-8">({{ scope }})</span>:
            <q-chip v-for="[k, n] in reasons" :key="k" dense square color="red-1" text-color="negative">{{ k || '(no reason)' }}: {{ n }}</q-chip>
          </div>
          <QcTable :table="shownTable" />
        </template>

        <QcTable v-else :table="shownTable" />
      </template>
    </template>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType, ref, computed, onMounted, onBeforeUnmount, watch } from 'vue';
import { readJson, readYaml, fileUrl, streamTable } from 'src/api/files';
import { readTableLimited } from 'src/qc/load';
import { TableSummarizer, TableSummary, formatBytes } from 'src/qc/summarize';
import { Table } from 'src/utils/table';
import { QcArtifact } from 'src/qc/types';
import {
  perVolumeCharts, summaryEntries, pairedSummary, registrationSummary, profileQcByTract, countBy, formatValue,
  PairedEntry, column,
} from 'src/qc/parsers';
import QcTable from 'src/components/qc/QcTable.vue';
import LineChart from 'src/components/qc/LineChart.vue';
import ImageGallery from 'src/components/qc/ImageGallery.vue';
import LogView from 'src/components/qc/LogView.vue';
import { focusOfRow } from 'src/qc/norm';
import { viewerLink } from 'src/qc/viewerLinks';

// One QC artifact, loaded when the component is mounted (i.e. when its section is opened).
export default defineComponent({
  name: 'ArtifactView',
  components: { QcTable, LineChart, ImageGallery, LogView },
  props: {
    artifact: { type: Object as PropType<QcArtifact>, required: true },
  },
  // show-norm: a row of a profile QC table to show against the normative model (NormFocus)
  emits: ['show-norm'],
  setup(props, { emit }) {
    const loading = ref(false);
    const error = ref('');
    const table = ref<Table | null>(null);
    const statusData = ref<Record<string, unknown>>({});
    const url = ref('');
    const asTable = ref(false);
    const preview = ref(false);
    const totalBytes = ref<number | null>(null);
    const whole = ref<TableSummary | null>(null);
    const flaggedOnly = ref(false);
    const scanning = ref(false);
    const scanError = ref('');
    const scannedBytes = ref(0);
    const scannedRows = ref(0);
    let abort: AbortController | null = null;

    function cancelScan() { abort?.abort(); }
    onBeforeUnmount(cancelScan);
    // Stream the whole file: counts and flagged rows, without keeping the other rows
    async function scan() {
      cancelScan();
      const my = new AbortController();
      abort = my;
      scanning.value = true;
      scanError.value = '';
      scannedBytes.value = 0;
      scannedRows.value = 0;
      const s = new TableSummarizer(50000);
      try {
        await streamTable(props.artifact.path, (rows, columns) => { s.add(rows, columns); scannedRows.value += rows.length; }, {
          signal: my.signal, chunkRows: 10000,
          onProgress: (b, t) => { scannedBytes.value = b; if (t) totalBytes.value = t; },
        });
        whole.value = s.result();
      } catch (e) {
        scanError.value = my.signal.aborted ? 'Cancelled.' : `The file could not be read: ${e}`;
      } finally {
        if (abort === my) { scanning.value = false; abort = null; }
      }
    }
    const progress = computed(() => (totalBytes.value ? scannedBytes.value / totalBytes.value : 0));

    async function load() {
      const a = props.artifact;
      error.value = '';
      table.value = null;
      cancelScan();
      whole.value = null;
      flaggedOnly.value = false;
      preview.value = false;
      if (a.kind === 'pdf') { url.value = await fileUrl(a.path); return; }
      if (['image', 'gallery', 'log', 'dwi', 'fibers'].includes(a.kind)) return;
      loading.value = true;
      try {
        if (a.kind === 'status') {
          const data = /\.json$/i.test(a.path) ? await readJson(a.path) : await readYaml(a.path);
          statusData.value = data && typeof data === 'object' ? data : { value: data };
        } else {
          const t = await readTableLimited(a.path);
          table.value = t.table;
          preview.value = t.preview;
          totalBytes.value = t.totalBytes;
        }
      } catch (e) {
        error.value = `${a.name} could not be read (missing, not readable or malformed).`;
      } finally {
        loading.value = false;
      }
    }
    onMounted(load);
    watch(() => props.artifact.path, load);

    const link = computed(() => viewerLink(props.artifact));
    const normAction = { label: 'Show against the norm', icon: 'ssid_chart' };
    function showNorm(row: Record<string, string>) {
      const f = focusOfRow(row);
      if (f) emit('show-norm', f);
    }

    const charts = computed(() => (table.value ? perVolumeCharts(props.artifact.kind, table.value) : []));
    const chartMarks = computed(() => (props.artifact.kind === 'ndc' ? [] : (charts.value[0]?.series[0]?.marks || [])));
    const xInfo = computed(() => {
      const t = table.value;
      if (!t || !['motion', 'fit'].includes(props.artifact.kind)) return null;
      const b = column(t, 'bval');
      const o = column(t, 'original_index');
      return t.rows.map((_, i) => [b[i] !== null ? `b=${b[i]}` : '', o[i] !== null ? `original ${o[i]}` : ''].filter((s) => s).join(', '));
    });
    const paired = computed(() => (table.value ? pairedSummary(summaryEntries(table.value)) : { paired: [], rest: [] }));
    // QC_Report: the b-table has a higher coherence index with an axis flipped
    const flipWarning = (p: PairedEntry) => p.key === 'coherence_best_flip' && !!p.qced && p.qced !== 'none';
    const flipNote = computed(() => {
      const p = paired.value.paired.find(flipWarning);
      return p ? `The fiber coherence index is higher with the ${p.qced} axis of the b-vectors flipped: check the gradient directions.` : '';
    });
    const reg = computed(() => registrationSummary(table.value || { columns: [], rows: [] }));
    const tractRows = computed(() => whole.value?.tracts ?? profileQcByTract(table.value || { columns: [], rows: [] }));
    const scope = computed(() => (whole.value ? 'whole file' : preview.value ? `first ${table.value?.rows.length ?? 0} rows` : 'all rows'));
    const shownTable = computed<Table>(() => (flaggedOnly.value && whole.value ? whole.value.flagged : (table.value as Table)));
    const tractSummary = computed<Table>(() => {
      const rows = tractRows.value;
      return {
        columns: ['tract', 'profiles', 'value_outliers', 'shape_outliers', 'outliers'],
        rows: rows.map((r) => ({ tract: r.tract, profiles: String(r.profiles), value_outliers: String(r.value),
          shape_outliers: String(r.shape), outliers: String(r.outliers) })),
      };
    });
    const tractTotals = computed(() => tractRows.value.reduce(
      (s, r) => ({ profiles: s.profiles + r.profiles, value: s.value + r.value, shape: s.shape + r.shape, outliers: s.outliers + r.outliers }),
      { profiles: 0, value: 0, shape: 0, outliers: 0 }));
    const reasons = computed(() => whole.value?.reasons ?? (table.value ? countBy(table.value, 'reason') : []));
    const stateColor = (s: string) => (/success|done|complete|finished/i.test(s) ? 'positive'
      : /fail|error/i.test(s) ? 'negative' : /running|pending|queued/i.test(s) ? 'warning' : 'grey-7');

    return { loading, error, table, statusData, url, asTable, charts, chartMarks, xInfo, paired, flipWarning, flipNote, reg,
      tractSummary, tractTotals, reasons, stateColor, fmt: formatValue, preview, totalBytes, whole, flaggedOnly, scanning,
      scanError, scannedBytes, scannedRows, progress, scan, cancelScan, scope, shownTable, bytes: formatBytes, link, normAction,
      showNorm };
  },
});
</script>

<style scoped>
.qc-kv { max-width: 760px; }
.qc-num { font-variant-numeric: tabular-nums; }
.qc-wrap { white-space: normal; word-break: break-all; }
</style>
