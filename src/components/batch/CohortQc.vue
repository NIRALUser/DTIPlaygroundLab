<template>
  <div class="cohort-qc">
    <div v-if="!options.length" class="text-grey-7">The QC table has no numeric values.</div>
    <template v-else>
      <div class="row items-center q-gutter-sm q-mb-xs">
        <q-select v-model="metric" dense outlined emit-value map-options :options="options" label="Value"
                  style="min-width: 320px" options-dense />
        <q-select v-model="sideChoice" dense outlined emit-value map-options :options="sideOptions" label="Mark unusual"
                  style="min-width: 200px" />
        <div v-if="main.stats" class="text-caption text-grey-8">
          {{ main.stats.n }} dataset(s)<span v-if="main.stats.missing">, {{ main.stats.missing }} without a value</span>
          · median {{ fmt(main.stats.median) }} · IQR {{ fmt(main.stats.q1) }} – {{ fmt(main.stats.q3) }}
          · <span :class="main.outliers.length ? 'text-negative text-weight-bold' : ''">{{ main.outliers.length }} unusual</span>
        </div>
      </div>
      <div class="text-caption text-grey-8 q-mb-xs">
        <template v-if="side === null">No values are marked.</template>
        <template v-else>
          Marked in red: more than 3 scaled MADs from the median ({{ sideText }}; dashed lines), the rule of
          <code>dmriprep batch-report</code><span v-if="main.stats && main.stats.n < 5"> (needs 5 values)</span>.
          <span v-if="!reportMarked">batch-report does not mark this value: it changes with age and acquisition, so an
            unusual value here is a hint rather than a QC failure.</span>
        </template>
        Hover a dot for its dataset, click it for the dataset details.
      </div>
      <CohortChart :cohort="main" :height="190" @select="(p) => $emit('open', p.id)" />
      <div v-if="main.outliers.length" class="q-mt-xs">
        <span class="text-caption text-grey-8 q-mr-sm">Unusual:</span>
        <q-chip v-for="p in main.outliers.slice(0, 30)" :key="p.row" dense square clickable color="red-1" text-color="negative"
                icon="flag" @click="$emit('open', p.id)">{{ p.id }}: {{ fmt(p.value) }}</q-chip>
        <span v-if="main.outliers.length > 30" class="text-caption text-grey-8">and {{ main.outliers.length - 30 }} more</span>
      </div>

      <div v-if="minis.length" class="q-mt-md">
        <div class="text-subtitle2">Overview <span class="text-caption text-grey-8">(click a title to show it above)</span></div>
        <div class="row q-col-gutter-md">
          <div v-for="c in minis" :key="c.column" class="col-12 col-sm-6 col-md-4 col-lg-3">
            <div class="cohort-mini-title text-caption cursor-pointer ellipsis" :class="c.column === metric ? 'text-primary text-weight-bold' : ''"
                 :title="`${c.label} (${c.column})`" @click="metric = c.column">
              {{ c.label }}
              <span v-if="c.outliers.length" class="text-negative"> · {{ c.outliers.length }} unusual</span>
            </div>
            <CohortChart :cohort="c" :height="80" compact @select="(p) => $emit('open', p.id)" />
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, PropType, ref, watch } from 'vue';
import { Table } from 'src/utils/table';
import {
  cohortOf, defaultMetrics, metricLabel, metricSide, numericColumns, reportMarks, Side, sideLabel,
} from 'src/batch/cohort';
import { formatValue } from 'src/qc/parsers';
import CohortChart from 'src/components/batch/CohortChart.vue';

// Cohort QC of batch/qc_table.tsv: one value across the datasets, and mini-charts of the default values.
// Emits 'open' with the id of a dataset.
export default defineComponent({
  name: 'CohortQc',
  components: { CohortChart },
  props: {
    table: { type: Object as PropType<Table>, required: true },
  },
  emits: ['open'],
  setup(props) {
    const defaults = computed(() => defaultMetrics(props.table));
    const columns = computed(() => numericColumns(props.table));
    const options = computed(() => {
      const rest = columns.value.filter((c) => !defaults.value.includes(c));
      return [...defaults.value, ...rest].map((c) => ({ label: `${metricLabel(c)} (${c})`, value: c }));
    });
    const metric = ref<string>('');
    watch(options, (o) => {
      if (!o.some((x) => x.value === metric.value)) metric.value = o[0]?.value ?? '';
    }, { immediate: true });

    // 'auto': the side of the metric
    const sideChoice = ref<'auto' | 'none' | 0 | 1 | -1>('auto');
    const side = computed<Side | null>(() => (sideChoice.value === 'auto' ? metricSide(metric.value)
      : sideChoice.value === 'none' ? null : sideChoice.value));
    const sideOptions = computed(() => [
      { label: `Default (${sideLabel(metricSide(metric.value))})`, value: 'auto' },
      { label: 'High values', value: 1 }, { label: 'Low values', value: -1 }, { label: 'Both sides', value: 0 },
      { label: 'None', value: 'none' },
    ]);
    const main = computed(() => cohortOf(props.table, metric.value, side.value));
    const minis = computed(() => defaults.value.map((c) => cohortOf(props.table, c)));
    const reportMarked = computed(() => reportMarks(metric.value));
    const sideText = computed(() => sideLabel(side.value));

    return { options, metric, sideChoice, sideOptions, side, main, minis, reportMarked, sideText, fmt: formatValue };
  },
});
</script>

<style scoped>
.cohort-mini-title { line-height: 1.3; }
</style>
