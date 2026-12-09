<template>
  <q-page padding>
    <div class="row items-center q-mb-sm">
      <div class="text-h6">Batch dashboard</div>
      <q-space />
      <div v-if="data" class="text-caption text-grey-7 q-mr-md">Read {{ data.loadedAt.toLocaleTimeString() }}</div>
      <q-toggle v-model="autoRefresh" dense label="Auto-refresh" class="q-mr-sm" :disable="!dir" />
      <q-select v-model="refreshSeconds" dense borderless emit-value map-options :options="intervalOptions"
                style="min-width: 80px" class="q-mr-sm" />
      <q-btn flat dense icon="refresh" label="Refresh" no-caps :loading="loading" :disable="!dir" @click="load()" />
    </div>

    <div class="row q-col-gutter-sm items-end">
      <div class="col">
        <RemoteFileInput v-model="dirInput" directory
                         label="Batch output folder (dmriprep bids / run-batch output, with batch/manifest.tsv)" />
      </div>
      <div class="col-auto">
        <RecentFolders kind="batch" @select="(p) => { dirInput = p; openDir(); }" />
      </div>
      <div class="col-auto">
        <q-btn color="primary" no-caps label="Open" :disable="!dirInput" @click="openDir" />
      </div>
    </div>

    <q-banner dense rounded class="bg-blue-1 q-my-sm text-body2">
      <template v-slot:avatar><q-icon name="info" color="primary" /></template>
      States are shown as recorded in each dataset's batch_status.yml (or in batch/status.tsv when that file can't be
      read). This page only reads files: it cannot tell whether a dataset recorded as 'running' still has a live
      SLURM task or process, nor whether finished datasets are outdated (protocol or inputs changed since). Those
      checks need <code>dmriprep batch-status</code>
      <q-btn v-if="dir" flat dense no-caps size="sm" color="primary" label="build the command"
             :to="{ path: '/commands', query: { tool: 'dmriprep', command: 'batch-status', output_dir: dir } }" />.
    </q-banner>

    <q-banner v-if="error" dense rounded class="bg-red-1 text-negative q-mb-sm">{{ error }}</q-banner>

    <template v-if="data">
      <div class="row items-start q-col-gutter-md q-mb-sm">
        <div class="col-12 col-md-6">
          <div class="row q-gutter-sm items-center">
            <q-chip v-for="c in counts" :key="c.state" clickable :outline="!stateFilter.includes(c.state)"
                    :color="stateColor(c.state)" :text-color="stateFilter.includes(c.state) ? 'white' : undefined"
                    @click="toggleState(c.state)">
              <q-avatar :color="stateColor(c.state)" text-color="white">{{ c.count }}</q-avatar>
              {{ c.state }}
            </q-chip>
            <div class="text-caption text-grey-8">{{ data.rows.length }} dataset(s)<span v-if="noStatusCount">,
              {{ noStatusCount }} without a status file</span></div>
          </div>
        </div>
        <div class="col-12 col-md-6 text-caption text-grey-8">
          <div v-if="data.settings">
            Source: {{ data.settings.source }}
            <span v-if="data.settings.bids_dir"> — {{ data.settings.bids_dir }}</span>
            <span v-if="data.settings.datasheet"> — {{ data.settings.datasheet }}</span>
          </div>
          <div v-if="data.settings">Planned by dmriprep {{ data.settings.dmriprep_version }} on {{ data.settings.created }}
            (config {{ data.settings.config_dir }})</div>
          <div v-if="data.hasSlurmScript">SLURM job array script: {{ slurmScript }}, task logs in batch/slurm_logs/</div>
        </div>
      </div>

      <q-tabs v-model="tab" dense align="left" no-caps class="text-primary">
        <q-tab name="datasets" :label="`Datasets (${data.rows.length})`" />
        <q-tab name="skipped" :label="`Skipped (${data.skipped.length})`" />
        <q-tab name="cohort" label="Cohort QC" :disable="!data.qcTable" />
        <q-tab name="qc" label="QC table" :disable="!data.qcTable" />
        <q-tab name="report" label="QC report" :disable="!data.hasQcReport" />
        <q-tab name="slurm" label="SLURM" :disable="!data.hasSlurmScript" />
      </q-tabs>
      <q-separator class="q-mb-sm" />

      <div v-if="tab === 'datasets'">
        <q-table dense flat bordered :rows="filteredRows" :columns="columns" row-key="id" :pagination="{ rowsPerPage: 50 }"
                 :rows-per-page-options="[25, 50, 100, 0]" @row-click="(evt, row) => openRow(row)" class="cursor-pointer">
          <template v-slot:top>
            <q-input v-model="search" dense debounce="200" placeholder="Search id, subject, host, SLURM job, error"
                     style="min-width: 320px" clearable>
              <template v-slot:prepend><q-icon name="search" /></template>
            </q-input>
            <q-select v-model="stateFilter" dense multiple emit-value map-options :options="stateOptions" label="States"
                      class="q-ml-md" style="min-width: 200px" clearable />
          </template>
          <template v-slot:body-cell-state="props">
            <q-td :props="props">
              <q-badge :color="stateColor(props.row.state)">{{ props.row.state }}</q-badge>
              <span v-if="props.row.stateSource === 'status.tsv'" class="text-caption text-grey-7"> (status.tsv)</span>
              <span v-else-if="props.row.stateSource === 'none'" class="text-caption text-grey-7"> (no status file)</span>
              <span v-else-if="props.row.lastCheckedState && props.row.lastCheckedState !== props.row.state"
                    class="text-caption text-grey-7"> (last batch-status: {{ props.row.lastCheckedState }})</span>
            </q-td>
          </template>
          <template v-slot:body-cell-error="props">
            <q-td :props="props" class="ellipsis" style="max-width: 260px" :title="props.value">{{ props.value }}</q-td>
          </template>
        </q-table>
      </div>

      <div v-else-if="tab === 'skipped'">
        <div v-if="!data.skipped.length" class="text-grey-7">No skipped runs (batch/skipped.tsv).</div>
        <q-markup-table v-else dense flat bordered>
          <thead><tr><th class="text-left">name</th><th class="text-left">reason</th></tr></thead>
          <tbody><tr v-for="s in data.skipped" :key="s.name"><td>{{ s.name }}</td><td>{{ s.reason }}</td></tr></tbody>
        </q-markup-table>
      </div>

      <div v-else-if="tab === 'cohort' && data.qcTable">
        <div class="text-caption text-grey-8 q-mb-sm">
          Values of {{ qcTablePath }} across the datasets (written by <code>dmriprep batch-report</code> /
          <code>bids ... group</code>; datasets processed since then are not in it).
        </div>
        <CohortQc :table="data.qcTable" @open="openById" />
      </div>

      <div v-else-if="tab === 'qc' && data.qcTable">
        <div class="text-caption text-grey-8 q-mb-xs">
          {{ qcTablePath }} (written by <code>dmriprep batch-report</code> / <code>bids ... group</code>; the states are
          those at that time)
          <a v-if="urls.qcTable" :href="urls.qcTable" download>download</a>
        </div>
        <q-table dense flat bordered :rows="data.qcTable.rows" :columns="qcColumns" row-key="id"
                 :pagination="{ rowsPerPage: 50 }" :rows-per-page-options="[25, 50, 100, 0]" />
        <div class="row items-center q-mt-md">
          <div class="text-subtitle2 q-mr-sm">dmrifiberprofile datasheet</div>
          <template v-if="data.hasDatasheet">
            <code>{{ datasheetPath }}</code>
            <q-btn flat dense round size="sm" icon="content_copy" @click="copy(datasheetPath)"><q-tooltip>Copy the path</q-tooltip></q-btn>
            <q-btn flat dense no-caps size="sm" color="primary" label="build dmrifiberprofile run"
                   :to="{ path: '/commands', query: { tool: 'dmrifiberprofile', command: 'run', input_file_list: datasheetPath } }" />
          </template>
          <span v-else class="text-grey-7">not written yet (batch/fiberprofile_datasheet.csv)</span>
        </div>
      </div>

      <div v-else-if="tab === 'report'">
        <div class="text-caption text-grey-8 q-mb-xs">
          {{ qcReportPath }} — shown without scripts; its links to the dataset folders don't work here.
          <a v-if="urls.qcReport" :href="urls.qcReport" download>download</a>
        </div>
        <iframe v-if="reportHtml !== null" sandbox="" :srcdoc="reportHtml" class="report" title="QC report" />
        <q-inner-loading :showing="reportHtml === null && reportLoading" />
      </div>

      <div v-else-if="tab === 'slurm'">
        <div class="text-caption text-grey-8">{{ slurmScript }} (the script of the last SLURM submission; each
          slurm_ids_*.txt lists the dataset of each task of one script)</div>
        <pre class="file">{{ slurmText }}</pre>
        <div v-for="f in slurmIds" :key="f.name" class="q-mb-sm">
          <div class="text-subtitle2">{{ f.name }} ({{ f.ids.length }} task(s))</div>
          <div class="text-caption">{{ f.ids.map((id, i) => `${i + 1}: ${id}`).join(', ') }}</div>
        </div>
      </div>
    </template>

    <BatchDatasetDialog v-model="dialogOpen" :out="dir" :row="selectedRow" :initial-tab="dialogTab" />
  </q-page>
</template>

<script lang="ts">
import { computed, defineComponent, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { copyToClipboard, useQuasar } from 'quasar';
import RemoteFileInput from 'src/components/RemoteFileInput.vue';
import BatchDatasetDialog from 'src/components/batch/BatchDatasetDialog.vue';
import CohortQc from 'src/components/batch/CohortQc.vue';
import RecentFolders from 'src/components/qc/RecentFolders.vue';
import { useRecentStore } from 'src/stores/recent';
import { fileUrl, listDirOrEmpty, readTextOrNull } from 'src/api/files';
import { BatchData, loadBatch, NotABatchError } from 'src/batch/load';
import * as L from 'src/batch/layout';
import {
  basename, countStates, DatasetRow, filterRows, formatDuration, SLURM_IDS_FILE, STATE_COLORS, STATE_ORDER,
} from 'src/batch/status';

export default defineComponent({
  name: 'BatchDashboard',
  components: { RemoteFileInput, BatchDatasetDialog, CohortQc, RecentFolders },
  setup() {
    const $q = useQuasar();
    const route = useRoute();
    const router = useRouter();

    const dir = ref<string>(typeof route.query.dir === 'string' ? route.query.dir : '');
    const dirInput = ref<string>(dir.value);
    const data = ref<BatchData | null>(null);
    const loading = ref(false);
    const error = ref('');
    const tab = ref('datasets');
    const search = ref<string | null>('');
    const stateFilter = ref<string[]>([]);
    const dialogOpen = ref(false);
    const selectedRow = ref<DatasetRow | null>(null);
    const dialogTab = ref('status');
    const recent = useRecentStore();
    const reportHtml = ref<string | null>(null);
    const reportLoading = ref(false);
    const slurmText = ref('');
    const slurmIds = ref<{ name: string; ids: string[] }[]>([]);
    const urls = reactive<{ qcTable: string; qcReport: string }>({ qcTable: '', qcReport: '' });

    let generation = 0;
    // force: also while a load runs (another folder); auto-refresh skips a refresh while one is running
    async function load(force = false) {
      if (!dir.value || (loading.value && !force)) return;
      const g = ++generation;
      loading.value = true;
      try {
        const d = await loadBatch(dir.value);
        if (g !== generation) return;
        data.value = d;
        error.value = '';
        recent.add('batch', dir.value);
        if (selectedRow.value) selectedRow.value = d.rows.find((r) => r.id === selectedRow.value!.id) ?? selectedRow.value;
        urls.qcTable = d.qcTable ? await fileUrl(L.qcTablePath(dir.value)) : '';
        urls.qcReport = d.hasQcReport ? await fileUrl(L.qcReportPath(dir.value)) : '';
        if (tab.value === 'report') loadReport();
        if (tab.value === 'slurm') loadSlurm();
      } catch (e: any) {
        if (g !== generation) return;
        data.value = null;
        error.value = e instanceof NotABatchError ? e.message : `Could not read ${dir.value}: ${e?.message ?? e}`;
      } finally {
        if (g === generation) loading.value = false;
      }
    }

    async function loadReport() {
      if (!data.value?.hasQcReport) return;
      reportLoading.value = true;
      reportHtml.value = await readTextOrNull(L.qcReportPath(dir.value));
      reportLoading.value = false;
    }
    async function loadSlurm() {
      if (!data.value?.hasSlurmScript) return;
      slurmText.value = (await readTextOrNull(L.slurmScriptPath(dir.value))) ?? '';
      const entries = (await listDirOrEmpty(L.batchDir(dir.value))).filter((e) => !e.is_dir && SLURM_IDS_FILE.test(e.name))
        .sort((a, b) => b.name.localeCompare(a.name));
      slurmIds.value = await Promise.all(entries.map(async (e) => ({
        name: e.name, ids: ((await readTextOrNull(e.path)) ?? '').split(/\r?\n/).filter((l) => l.trim() !== ''),
      })));
    }
    watch(tab, (t) => {
      if (t === 'report' && reportHtml.value === null) loadReport();
      if (t === 'slurm') loadSlurm();
    });

    function openDir() {
      const d = (dirInput.value || '').trim().replace(/\/+$/, '') || '/';
      router.replace({ query: { ...route.query, dir: d } }).catch(() => undefined);
    }
    watch(() => route.query.dir, (q) => {
      const d = typeof q === 'string' ? q : '';
      if (d === dir.value && data.value) return;
      dir.value = d;
      dirInput.value = d;
      data.value = null;
      reportHtml.value = null;
      slurmText.value = '';
      slurmIds.value = [];
      error.value = '';
      load(true);
    }, { immediate: true });

    // auto-refresh
    const autoRefresh = ref(false);
    const refreshSeconds = ref(30);
    const intervalOptions = [10, 30, 60, 300].map((s) => ({ label: s < 60 ? `${s} s` : `${s / 60} min`, value: s }));
    let timer: ReturnType<typeof setInterval> | null = null;
    function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
    watch([autoRefresh, refreshSeconds], () => {
      stopTimer();
      if (autoRefresh.value) timer = setInterval(() => { load(); }, refreshSeconds.value * 1000);
    });
    onBeforeUnmount(() => { stopTimer(); generation += 1; });

    const counts = computed(() => (data.value ? countStates(data.value.rows) : []));
    const noStatusCount = computed(() => (data.value ? data.value.rows.filter((r) => !r.hasStatusFile).length : 0));
    const stateOptions = computed(() => {
      const states = new Set([...STATE_ORDER.slice(0, 4), ...counts.value.map((c) => c.state)]);
      return [...states].map((s) => ({ label: s, value: s }));
    });
    const filteredRows = computed(() => (data.value
      ? filterRows(data.value.rows, { states: stateFilter.value ?? [], text: search.value ?? '' }) : []));
    function toggleState(s: string) {
      const f = stateFilter.value ?? [];
      stateFilter.value = f.includes(s) ? f.filter((x) => x !== s) : [...f, s];
    }
    const stateColor = (s: string) => STATE_COLORS[s] ?? 'grey-7';

    const columns = [
      { name: 'id', label: 'id', field: 'id', align: 'left', sortable: true },
      { name: 'subject', label: 'subject', field: 'subject', align: 'left', sortable: true },
      { name: 'session', label: 'session', field: 'session', align: 'left', sortable: true },
      { name: 'state', label: 'state (recorded)', field: 'state', align: 'left', sortable: true },
      { name: 'started', label: 'started', field: (r: DatasetRow) => r.status.started ?? '', align: 'left', sortable: true },
      { name: 'finished', label: 'finished', field: (r: DatasetRow) => r.status.finished ?? '', align: 'left', sortable: true },
      { name: 'duration', label: 'duration', field: 'durationSeconds', align: 'right', sortable: true,
        format: (v: number | null, r: DatasetRow) => formatDuration(v) + (r.state === 'running' && v !== null ? ' …' : '') },
      { name: 'where', label: 'host / SLURM job', align: 'left', sortable: true,
        field: (r: DatasetRow) => [r.status.host, r.status.slurm_job_id ? `job ${r.status.slurm_job_id}` : ''].filter((x) => x).join(' / ') },
      { name: 'protocol', label: 'protocol', field: (r: DatasetRow) => basename(r.protocol), align: 'left', sortable: true },
      { name: 'error', label: 'error', field: (r: DatasetRow) => r.status.error ?? '', align: 'left' },
    ] as any[];

    const qcColumns = computed(() => (data.value?.qcTable?.columns ?? []).filter((c) => c !== 'output_dir').map((c) => ({
      name: c, label: c, field: c, align: c === 'id' || c === 'state' ? 'left' : 'right', sortable: true,
      sort: (a: string, b: string) => {
        const na = Number(a); const nb = Number(b);
        if (a !== '' && b !== '' && Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
        return String(a).localeCompare(String(b));
      },
    })) as any[]);

    function openRow(row: DatasetRow, tabName = 'status') {
      selectedRow.value = row;
      dialogTab.value = tabName;
      dialogOpen.value = true;
    }
    // a dataset of the cohort charts: its QC tab
    function openById(id: string) {
      const row = data.value?.rows.find((r) => r.id === id);
      if (row) openRow(row, 'qc');
      else $q.notify({ message: `${id} is not in batch/manifest.tsv`, type: 'warning' });
    }
    function copy(text: string) {
      copyToClipboard(text).then(() => $q.notify({ message: 'Copied', type: 'positive', timeout: 1000 }))
        .catch(() => $q.notify({ message: 'Copy failed', type: 'negative' }));
    }

    const qcTablePath = computed(() => L.qcTablePath(dir.value));
    const qcReportPath = computed(() => L.qcReportPath(dir.value));
    const datasheetPath = computed(() => L.fiberprofileDatasheetPath(dir.value));
    const slurmScript = computed(() => L.slurmScriptPath(dir.value));

    return {
      dir, dirInput, data, loading, error, tab, search, stateFilter, stateOptions, counts, noStatusCount, filteredRows,
      columns, qcColumns, toggleState, stateColor, openDir, load, autoRefresh, refreshSeconds, intervalOptions,
      dialogOpen, selectedRow, dialogTab, openRow, openById, copy, reportHtml, reportLoading, urls, qcTablePath, qcReportPath, datasheetPath,
      slurmScript, slurmText, slurmIds,
    };
  },
});
</script>

<style scoped>
.report {
  width: 100%;
  height: 75vh;
  border: 1px solid #ddd;
  background: white;
}
.file {
  font-family: monospace;
  font-size: 12px;
  white-space: pre-wrap;
  background: #f5f5f5;
  padding: 8px;
  border-radius: 4px;
}
</style>
