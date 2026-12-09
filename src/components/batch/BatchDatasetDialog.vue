<template>
  <q-dialog :model-value="modelValue" @update:model-value="$emit('update:modelValue', $event)" full-width>
    <q-card v-if="row" class="dataset-card column no-wrap">
      <q-card-section class="row items-center q-pb-sm">
        <div>
          <div class="text-h6">{{ row.id }}</div>
          <div class="text-caption text-grey-8">{{ datasetFolder }}</div>
        </div>
        <q-space />
        <q-badge :color="stateColor(row.state)" class="q-mr-md text-body2">{{ row.state }}</q-badge>
        <q-btn flat round dense icon="close" v-close-popup />
      </q-card-section>
      <q-tabs v-model="tab" dense align="left" class="text-primary" no-caps>
        <q-tab name="status" label="Status" />
        <q-tab name="logs" label="Logs" />
        <q-tab name="protocol" label="Protocol" />
        <q-tab name="inputs" label="Inputs" />
        <q-tab name="qc" label="QC" />
      </q-tabs>
      <q-separator />
      <q-card-section class="col scroll">
        <div v-if="tab === 'status'">
          <div class="text-caption text-grey-8 q-mb-sm">
            <template v-if="row.stateSource === 'status file'">From {{ statusFile }}.</template>
            <template v-else-if="row.stateSource === 'status.tsv'">
              No readable {{ statusFile }}: the state is the one of batch/status.tsv, written by the last
              <code>dmriprep batch-status</code> / <code>batch-report</code>.
            </template>
            <template v-else>No status file ({{ statusFile }}): the dataset has not been started (or its folder is not
              readable).</template>
            A recorded 'running' state is not checked: the task may have ended without updating it
            (<code>dmriprep batch-status</code> checks it).
          </div>
          <q-markup-table dense flat bordered class="q-mb-md" style="max-width: 700px">
            <tbody>
              <tr v-for="item in statusItems" :key="item[0]"><td class="text-weight-medium">{{ item[0] }}</td><td>{{ item[1] }}</td></tr>
            </tbody>
          </q-markup-table>
          <template v-if="statusText !== null">
            <div class="text-subtitle2">batch_status.yml</div>
            <pre class="file">{{ statusText }}</pre>
          </template>
        </div>
        <div v-else-if="tab === 'logs'">
          <q-inner-loading :showing="logsLoading" />
          <div v-if="!logsLoading && logs.length">
            <q-select dense outlined emit-value map-options v-model="logIndex" :options="logOptions" class="q-mb-sm" style="max-width: 700px" />
            <div class="text-caption text-grey-8 q-mb-xs">{{ logs[logIndex]?.path }}</div>
            <div v-if="logs[logIndex]?.text === null" class="text-grey-7">Not found (or not readable).</div>
            <template v-else>
              <div v-if="logTruncated" class="text-caption text-grey-7">Last {{ LOG_TAIL }} lines of {{ logLineCount }}</div>
              <pre class="file">{{ logShown }}</pre>
            </template>
          </div>
        </div>
        <div v-else-if="tab === 'protocol'">
          <div class="text-caption text-grey-8">{{ protocolFile }}<br>Planned from {{ row.protocol }}</div>
          <pre v-if="protocolText !== null" class="file">{{ protocolText }}</pre>
          <div v-else class="text-grey-7">Protocol file not found.</div>
        </div>
        <div v-else-if="tab === 'inputs'">
          <q-markup-table dense flat bordered style="max-width: 1000px">
            <tbody>
              <tr><td>subject</td><td>{{ row.subject }}</td></tr>
              <tr><td>session</td><td>{{ row.session }}</td></tr>
              <tr><td>output folder</td><td>{{ datasetFolder }}</td></tr>
              <tr><td>output file base</td><td>{{ row.output_file_base }}</td></tr>
              <tr><td>image 1</td><td>{{ row.image_1 }}</td></tr>
              <tr v-if="row.image_2"><td>image 2</td><td>{{ row.image_2 }}</td></tr>
              <tr v-if="row.overrides"><td>protocol overrides</td><td><code>{{ row.overrides }}</code></td></tr>
            </tbody>
          </q-markup-table>
        </div>
        <div v-else-if="tab === 'qc'">
          <div class="text-grey-8 q-mb-sm">
            Output folder: <code>{{ datasetFolder }}</code>
            <q-btn flat dense size="sm" color="primary" icon="open_in_new" label="Open in QC Results"
                   :to="{ path: '/qc', query: { dir: datasetFolder } }" />
          </div>
          <QcResultsPanel v-if="datasetFolder" :key="datasetFolder" :output-dir="datasetFolder" />
        </div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script lang="ts">
import { computed, defineComponent, PropType, ref, watch } from 'vue';
import { readTextOrNull } from 'src/api/files';
import { DatasetRow, formatDuration, STATE_COLORS } from 'src/batch/status';
import { loadDatasetLogs, LogFile } from 'src/batch/load';
import * as L from 'src/batch/layout';
import QcResultsPanel from 'src/components/qc/QcResultsPanel.vue';

const LOG_TAIL = 2000;

export default defineComponent({
  name: 'BatchDatasetDialog',
  components: { QcResultsPanel },
  props: {
    modelValue: { type: Boolean, default: false },
    out: { type: String, required: true },
    row: { type: Object as PropType<DatasetRow | null>, default: null },
    initialTab: { type: String, default: 'status' }, // tab shown when the dialog opens (status, logs, protocol, inputs, qc)
  },
  emits: ['update:modelValue'],
  setup(props) {
    const tab = ref('status');
    const statusText = ref<string | null>(null);
    const protocolText = ref<string | null>(null);
    const logs = ref<LogFile[]>([]);
    const logIndex = ref(0);
    const logsLoading = ref(false);
    let loadedFor = '';

    const datasetFolder = computed(() => (props.row ? L.datasetDir(props.out, props.row.output_dir) : ''));
    const statusFile = computed(() => (props.row ? L.statusPath(props.out, props.row.output_dir) : ''));
    const protocolFile = computed(() => (props.row ? L.protocolPath(props.out, props.row.id) : ''));

    async function load() {
      const row = props.row;
      if (!row || !props.modelValue) return;
      const key = `${props.out}|${row.id}`;
      if (loadedFor === key) return;
      loadedFor = key;
      statusText.value = null; protocolText.value = null; logs.value = []; logIndex.value = 0;
      statusText.value = row.hasStatusFile ? await readTextOrNull(statusFile.value) : null;
      protocolText.value = await readTextOrNull(protocolFile.value);
      logsLoading.value = true;
      try {
        logs.value = await loadDatasetLogs(props.out, row);
        // the first log that exists
        const first = logs.value.findIndex((l) => l.text !== null);
        logIndex.value = first < 0 ? 0 : first;
      } finally { logsLoading.value = false; }
    }
    watch(() => [props.modelValue, props.row?.id, props.out], (nv, ov) => {
      if (!props.modelValue) { loadedFor = ''; return; }
      if (!ov || !ov[0] || nv[1] !== ov[1]) tab.value = props.initialTab;
      load();
    }, { immediate: true });

    const statusItems = computed(() => {
      const r = props.row;
      if (!r) return [];
      const s = r.status;
      const items: [string, string][] = [
        ['state', r.state + (r.stateSource !== 'status file' ? ` (${r.stateSource === 'none' ? 'no status file' : 'from status.tsv'})` : '')],
        ['last batch-status / batch-report', r.lastCheckedState || '—'],
        ['started', s.started ?? ''], ['finished', s.finished ?? ''],
        ['duration', formatDuration(r.durationSeconds) + (r.state === 'running' ? ' (since the recorded start)' : '')],
        ['host', s.host ?? ''], ['pid', s.pid !== undefined ? String(s.pid) : ''], ['SLURM job', s.slurm_job_id ?? ''],
        ['exit code', s.exit_code !== undefined && s.exit_code !== null ? String(s.exit_code) : ''], ['error', s.error ?? ''],
      ];
      return items.filter((i) => i[1] !== '');
    });

    const logOptions = computed(() => logs.value.map((l, i) => ({
      label: l.label + (l.text === null ? ' — not found' : ''), value: i,
    })));
    const logLines = computed(() => (logs.value[logIndex.value]?.text ?? '').split('\n'));
    const logLineCount = computed(() => logLines.value.length);
    const logTruncated = computed(() => logLines.value.length > LOG_TAIL);
    // strip ANSI color codes of the dmriprep logger
    // eslint-disable-next-line no-control-regex
    const logShown = computed(() => logLines.value.slice(-LOG_TAIL).join('\n').replace(/\u001b\[[0-9;]*m/g, ''));

    const stateColor = (s: string) => STATE_COLORS[s] ?? 'grey-7';

    return {
      tab, statusText, protocolText, logs, logIndex, logsLoading, logOptions, logShown, logTruncated, logLineCount,
      datasetFolder, statusFile, protocolFile, statusItems, stateColor, LOG_TAIL,
    };
  },
});
</script>

<style scoped>
.dataset-card {
  height: 85vh;
  max-width: 1400px;
}
.file {
  font-family: monospace;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
  background: #f5f5f5;
  padding: 8px;
  border-radius: 4px;
}
</style>
