<template>
  <q-page padding class="protocol-compare">
    <div class="text-h6 q-mb-sm">Protocol comparison</div>
    <div class="row q-col-gutter-sm items-end">
      <div class="col-12 col-md-5">
        <RemoteFileInput v-model="draftA" :root="rootOf(draftA)" :extensions="EXTENSIONS" label="A (old): protocol file (.yml)" />
      </div>
      <div class="col-auto">
        <q-btn flat round icon="swap_horiz" :disable="!draftA && !draftB" @click="swap"><q-tooltip>Swap A and B</q-tooltip></q-btn>
      </div>
      <div class="col-12 col-md-5">
        <RemoteFileInput v-model="draftB" :root="rootOf(draftB || draftA)" :extensions="EXTENSIONS" label="B (new): protocol file (.yml)" />
      </div>
      <div class="col-auto">
        <q-btn color="primary" icon="compare_arrows" label="Compare" :disable="!draftA || !draftB" :loading="loading" @click="apply" />
      </div>
    </div>
    <div class="text-caption text-grey-8 q-mt-xs">
      e.g. the protocol of a batch dataset (&lt;output&gt;/batch/protocols/&lt;id&gt;.yml) and the protocols.yml it was made from.
    </div>

    <div v-for="(e, i) in loadErrors" :key="i" class="text-negative q-mt-sm"><q-icon name="error_outline" /> {{ e }}</div>

    <template v-if="result">
      <div class="row items-center q-gutter-sm q-mt-md">
        <q-chip dense square color="green-2" :label="`${result.counts.added} added`" />
        <q-chip dense square color="red-2" :label="`${result.counts.removed} removed`" />
        <q-chip dense square color="amber-2" :label="`${result.counts.changed} changed`" />
        <q-chip dense square color="blue-2" :label="`${result.counts.moved} moved`" />
        <q-chip dense square :label="`${result.counts.unchanged} unchanged`" />
        <q-space />
        <q-toggle dense v-model="hideUnchanged" label="Hide unchanged" />
        <q-toggle dense v-model="loose" label="Ignore '4' vs 4">
          <q-tooltip>Values with the same text but a different type (number or text) count as unchanged</q-tooltip>
        </q-toggle>
      </div>
      <div v-for="(w, i) in result.warnings" :key="'w' + i" class="text-warning q-mt-xs"><q-icon name="warning" /> {{ w }}</div>
      <div v-if="identical" class="text-positive q-mt-md"><q-icon name="check_circle" /> The protocols are the same.</div>

      <q-card v-if="showVersion || ioShown.length" flat bordered class="q-mt-md">
        <q-card-section class="q-py-sm row items-center">
          <div class="text-subtitle2">Execution (io)</div>
          <q-badge v-if="ioChanged" class="q-ml-sm" color="amber-8" label="changed" />
        </q-card-section>
        <q-markup-table dense flat separator="horizontal" class="param-table">
          <thead><tr><th class="text-left">Parameter</th><th class="text-left">A (old)</th><th class="text-left">B (new)</th></tr></thead>
          <tbody>
            <tr v-if="showVersion && result.version" :class="rowClass(result.version)">
              <td>version</td><td>{{ fmt(result.version.a) }}</td><td>{{ fmt(result.version.b) }}</td>
            </tr>
            <tr v-for="p in ioShown" :key="p.path" :class="rowClass(p)">
              <td>{{ p.path }}</td><td>{{ fmt(p.a) }}</td><td>{{ fmt(p.b) }}<q-badge v-if="p.typeOnly" class="q-ml-xs" outline color="grey-7" label="type" /></td>
            </tr>
          </tbody>
        </q-markup-table>
      </q-card>

      <div class="text-subtitle1 q-mt-md">Pipeline <span class="text-caption text-grey-8">(order of B; removed modules at their place in A)</span></div>
      <div v-if="!modulesShown.length" class="text-grey-8">No module {{ hideUnchanged ? 'differs' : 'in the pipelines' }}.</div>
      <q-card v-for="m in modulesShown" :key="m.key" flat bordered class="q-mt-sm" :class="`module-${m.status}`">
        <q-card-section class="q-py-sm row items-center q-gutter-sm">
          <div class="text-caption text-grey-8 position">{{ position(m) }}</div>
          <div class="text-subtitle2">{{ m.name }}<span v-if="m.occurrence > 1" class="text-grey-7"> ({{ m.occurrence }}.)</span></div>
          <q-badge :color="STATUS_COLOR[m.status]" :label="m.status" />
          <q-badge v-if="m.moved" color="blue-7" :label="`moved: A #${(m.indexA ?? 0) + 1} → B #${(m.indexB ?? 0) + 1}`" />
          <q-space />
          <div v-if="m.status === 'changed'" class="text-caption text-grey-8">{{ changedCount(m) }} parameter(s) differ</div>
        </q-card-section>
        <template v-if="m.status === 'added' || m.status === 'removed'">
          <q-expansion-item v-if="m.params.length" dense switch-toggle-side header-class="text-caption text-grey-8"
                            :label="`${m.params.length} parameter(s)`">
            <q-markup-table dense flat separator="horizontal" class="param-table">
              <tbody>
                <tr v-for="p in m.params" :key="p.path"><td>{{ p.path }}</td><td>{{ fmt(m.status === 'added' ? p.b : p.a) }}</td></tr>
              </tbody>
            </q-markup-table>
          </q-expansion-item>
        </template>
        <q-markup-table v-else-if="paramsShown(m).length" dense flat separator="horizontal" class="param-table">
          <thead><tr><th class="text-left">Parameter</th><th class="text-left">A (old)</th><th class="text-left">B (new)</th></tr></thead>
          <tbody>
            <tr v-for="p in paramsShown(m)" :key="p.path" :class="rowClass(p)">
              <td>{{ p.path }}</td>
              <td>{{ fmt(p.a) }}</td>
              <td>{{ fmt(p.b) }}<q-badge v-if="p.typeOnly" class="q-ml-xs" outline color="grey-7" label="type" /></td>
            </tr>
          </tbody>
        </q-markup-table>
      </q-card>
    </template>
  </q-page>
</template>

<script lang="ts">
import { computed, defineComponent, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import RemoteFileInput from 'src/components/RemoteFileInput.vue';
import { readYaml } from 'src/api/files';
import { ChangeStatus, diffProtocols, formatValue, ModuleDiff, ParamDiff } from 'src/protocols/diff';

const STATUS_COLOR: Record<ChangeStatus, string> = { added: 'green-7', removed: 'red-7', changed: 'amber-8', unchanged: 'grey-6' };
const EXTENSIONS = ['.yml', '.yaml'];

// Comparison of two protocol files of the server. The files are kept in the route query (?a=&b=) so that the page
// can be linked (e.g. from the batch dashboard) and reloaded.
export default defineComponent({
  name: 'ProtocolCompare',
  components: { RemoteFileInput },
  setup() {
    const route = useRoute();
    const router = useRouter();
    const q = (name: string) => (typeof route.query[name] === 'string' ? (route.query[name] as string) : '');
    const draftA = ref<string | null>(q('a') || null);
    const draftB = ref<string | null>(q('b') || null);
    const docA = ref<unknown>(undefined);
    const docB = ref<unknown>(undefined);
    const loadErrors = ref<string[]>([]);
    const loading = ref(false);
    const hideUnchanged = ref(true);
    const loose = ref(true);

    async function readProtocol(path: string, label: string): Promise<unknown> {
      try {
        return await readYaml(path);
      } catch (e: any) {
        loadErrors.value.push(`${label}: ${path} could not be read${e?.message ? ` (${e.message})` : ''}`);
        return undefined;
      }
    }
    async function load(a: string, b: string) {
      loading.value = true;
      loadErrors.value = [];
      try {
        const [da, db] = await Promise.all([readProtocol(a, 'A'), readProtocol(b, 'B')]);
        docA.value = da;
        docB.value = db;
      } finally {
        loading.value = false;
      }
    }
    function apply() {
      const a = (draftA.value || '').trim();
      const b = (draftB.value || '').trim();
      if (!a || !b) return;
      if (a !== q('a') || b !== q('b')) router.replace({ query: { ...route.query, a, b } }).catch(() => undefined);
      load(a, b);
    }
    function swap() {
      const t = draftA.value;
      draftA.value = draftB.value;
      draftB.value = t;
      if (draftA.value && draftB.value) apply();
    }
    watch(() => [route.query.a, route.query.b], () => {
      const a = q('a');
      const b = q('b');
      if (a && b && (a !== draftA.value || b !== draftB.value)) {
        draftA.value = a;
        draftB.value = b;
        load(a, b);
      }
    });
    if (draftA.value && draftB.value) load(draftA.value, draftB.value);

    const result = computed(() => (docA.value !== undefined && docB.value !== undefined
      ? diffProtocols(docA.value, docB.value, { loose: loose.value }) : null));
    const visible = (p: ParamDiff) => !hideUnchanged.value || p.status !== 'unchanged';
    const ioShown = computed(() => (result.value ? result.value.io.filter(visible) : []));
    const ioChanged = computed(() => !!result.value && result.value.io.some((p) => p.status !== 'unchanged'));
    const showVersion = computed(() => !!result.value?.version && visible(result.value.version));
    const modulesShown = computed(() => (result.value ? result.value.modules.filter((m) => !hideUnchanged.value
      || m.status !== 'unchanged' || m.moved) : []));
    const identical = computed(() => !!result.value && !ioChanged.value && !result.value.orderChanged
      && (!result.value.version || result.value.version.status === 'unchanged')
      && result.value.modules.every((m) => m.status === 'unchanged'));
    const paramsShown = (m: ModuleDiff) => m.params.filter(visible);
    const changedCount = (m: ModuleDiff) => m.params.filter((p) => p.status !== 'unchanged').length;
    const position = (m: ModuleDiff) => (m.indexB !== null ? `B #${m.indexB + 1}` : `A #${(m.indexA ?? 0) + 1}`);
    const rowClass = (p: ParamDiff) => `param-${p.status}`;
    const rootOf = (path: string | null) => {
      const p = (path || '').trim();
      return p.startsWith('/') ? (p.replace(/\/[^/]*$/, '') || '/') : '/';
    };

    return {
      EXTENSIONS, STATUS_COLOR, draftA, draftB, loadErrors, loading, hideUnchanged, loose, apply, swap, result, ioShown,
      ioChanged, showVersion, modulesShown, identical, paramsShown, changedCount, position, rowClass, rootOf, fmt: formatValue,
    };
  },
});
</script>

<style scoped>
.param-table td { font-family: monospace; font-size: 12px; white-space: pre-wrap; word-break: break-all; vertical-align: top; }
.param-table td:first-child { width: 35%; }
.param-added td { background: #e8f5e9; }
.param-removed td { background: #ffebee; }
.param-changed td { background: #fff8e1; }
.module-added { border-left: 4px solid #43a047; }
.module-removed { border-left: 4px solid #e53935; }
.module-changed { border-left: 4px solid #ffb300; }
.position { min-width: 3.5em; }
</style>
