<template>
  <div class="qc-profiles">
    <div class="row items-center q-gutter-sm q-mb-sm">
      <q-select v-if="sets.length > 1" dense outlined v-model="set" :options="sets" label="Folder" style="min-width: 260px" />
      <q-select dense outlined v-model="metric" :options="metrics" label="Metric" style="min-width: 120px" />
      <q-select dense outlined v-model="tract" :options="tracts" label="Tract" style="min-width: 220px"
                use-input input-debounce="0" @filter="filterTracts" />
      <div class="text-caption text-grey-8">{{ profileArtifacts.length }} profile table(s) in {{ sets.length }} folder(s)</div>
    </div>
    <div v-if="!selected" class="text-grey-8">No profile table for this metric and tract.</div>
    <template v-else>
      <div class="text-caption text-grey-8 ellipsis q-mb-xs" :title="selected.path">{{ selected.path }}</div>
      <div v-if="loading" class="row items-center q-gutter-sm text-grey-8"><q-spinner size="20px" /><span>Loading ...</span></div>
      <div v-else-if="error" class="text-negative">{{ error }}</div>
      <div v-else-if="!profile || !profile.cases.length" class="text-grey-8">The profile table is empty.</div>
      <template v-else>
        <div v-if="partial" class="text-caption text-warning">{{ partial }}</div>
        <LineChart :x="profile.arc" :series="series" :title="`${tract} ${metric}: ${profile.cases.length} profile(s)`"
                   x-label="Arc length" :y-label="metric || ''" :height="280" />
        <div v-if="ageBins && ageBins.bins.length" class="q-mt-md">
          <LineChart :x="ageBins.arc" :series="ageSeries" :title="`Age-bin means (${ageBinArtifact?.name})`"
                     x-label="Arc length" :y-label="metric || ''" :height="220" />
        </div>
        <q-expansion-item dense icon="table_chart" label="Table" header-class="text-primary">
          <QcTable v-if="table" :table="table" />
        </q-expansion-item>
      </template>
    </template>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType, ref, computed, watch } from 'vue';
import { readTableLimited } from 'src/qc/load';
import { formatBytes } from 'src/qc/summarize';
import { Table } from 'src/utils/table';
import { QcArtifact } from 'src/qc/types';
import { parseProfile, profileMean, parseAgeBinStats, ProfileData } from 'src/qc/parsers';
import LineChart from 'src/components/qc/LineChart.vue';
import QcTable from 'src/components/qc/QcTable.vue';

const dirname = (p: string) => p.replace(/\/[^/]*$/, '');
async function readTableOrNull(path: string): Promise<Table | null> {
  try { return (await readTableLimited(path)).table; } catch (e) { return null; }
}

// Along-tract profiles: one table at a time (folder / metric / tract), all cases with their mean, and the age-bin
// means of profile QC when they are next to the table.
export default defineComponent({
  name: 'ProfilesView',
  components: { LineChart, QcTable },
  props: {
    artifacts: { type: Array as PropType<QcArtifact[]>, required: true },
  },
  setup(props) {
    const profileArtifacts = computed(() => props.artifacts.filter((a) => a.kind === 'profile'));
    const setOf = (a: QcArtifact) => dirname(dirname(a.path));
    const sets = computed(() => Array.from(new Set(profileArtifacts.value.map(setOf))));
    const set = ref<string | null>(null);
    const metric = ref<string | null>(null);
    const tract = ref<string | null>(null);
    const tractFilter = ref('');
    const inSet = computed(() => profileArtifacts.value.filter((a) => setOf(a) === set.value));
    const metrics = computed(() => Array.from(new Set(inSet.value.map((a) => a.metric as string))).sort());
    const allTracts = computed(() => Array.from(new Set(inSet.value.filter((a) => a.metric === metric.value).map((a) => a.tract as string))).sort());
    const tracts = computed(() => allTracts.value.filter((t) => t.toLowerCase().includes(tractFilter.value.toLowerCase())));
    function filterTracts(val: string, update: (fn: () => void) => void) { update(() => { tractFilter.value = val || ''; }); }

    watch(sets, (s) => { if (!set.value || !s.includes(set.value)) set.value = s[0] ?? null; }, { immediate: true });
    watch(metrics, (ms) => {
      if (!metric.value || !ms.includes(metric.value)) metric.value = ms.find((m) => /^fa$/i.test(m)) ?? ms[0] ?? null;
    }, { immediate: true });
    watch(allTracts, (ts) => { if (!tract.value || !ts.includes(tract.value)) tract.value = ts[0] ?? null; }, { immediate: true });

    const selected = computed(() => inSet.value.find((a) => a.metric === metric.value && a.tract === tract.value) || null);
    const ageBinArtifact = computed(() => props.artifacts.find((a) => a.kind === 'agebinstats' && selected.value
      && a.path === selected.value.path.replace(/\.csv$/i, '_agebinstats.csv')) || null);

    const loading = ref(false);
    const error = ref('');
    const table = ref<Table | null>(null);
    const profile = ref<ProfileData | null>(null);
    const ageBins = ref<ReturnType<typeof parseAgeBinStats> | null>(null);
    const partial = ref('');
    watch(selected, async (a) => {
      table.value = null; profile.value = null; ageBins.value = null; error.value = ''; partial.value = '';
      if (!a) return;
      loading.value = true;
      try {
        const lt = await readTableLimited(a.path);
        if (selected.value !== a) return;
        const t = lt.table;
        partial.value = lt.preview ? `Large file (${formatBytes(lt.totalBytes)}): only its first ${t.rows.length} rows are shown.` : '';
        table.value = t;
        profile.value = parseProfile(t);
        const ab = ageBinArtifact.value ? await readTableOrNull(ageBinArtifact.value.path) : null;
        if (ab && selected.value === a) ageBins.value = parseAgeBinStats(ab);
      } catch (e) {
        error.value = `${a.name} could not be read.`;
      } finally {
        loading.value = false;
      }
    }, { immediate: true });

    const series = computed(() => {
      const p = profile.value;
      if (!p) return [];
      return [...p.cases.map((c) => ({ name: c.id, values: c.values })), { name: 'mean', values: profileMean(p), emphasis: true }];
    });
    const ageSeries = computed(() => (ageBins.value ? ageBins.value.bins.map((b) => ({ name: `${b.label} mean`, values: b.mean })) : []));

    return { profileArtifacts, sets, set, metric, tract, metrics, tracts, filterTracts, selected, ageBinArtifact, loading, error,
      table, profile, ageBins, series, ageSeries, partial };
  },
});
</script>
