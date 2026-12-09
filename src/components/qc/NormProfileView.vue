<template>
  <div class="qc-norm">
    <div class="row items-center q-gutter-sm q-mb-xs">
      <q-select dense outlined v-model="subject" :options="subjectOptions" label="Subject (profile)" style="min-width: 360px"
                use-input input-debounce="0" clearable options-dense @filter="filterSubjects">
        <template v-slot:no-option><q-item><q-item-section class="text-grey">No matching profile</q-item-section></q-item></template>
      </q-select>
      <q-select v-if="binLabels.length" dense outlined emit-value map-options v-model="binChoice" :options="binOptions"
                label="Reference" style="min-width: 220px" />
      <q-chip v-if="focus && focus.flagged" dense square color="red-1" text-color="negative" icon="flag">flagged by profile QC</q-chip>
    </div>

    <div v-if="!subject" class="text-grey-8 text-caption">
      Choose a subject to draw its profile over the normative mean ± 1 and 2 SD of its age bin
      <span v-if="!ageBins">(no age-bin stats next to this table: the mean and SD of the profiles of this table are used)</span>.
    </div>
    <template v-else>
      <div v-if="searching" class="row items-center q-gutter-sm text-grey-8"><q-spinner size="18px" /><span>Looking for {{ subject }} in the other profile tables ...</span></div>
      <div v-else-if="!subjectCase" class="q-mb-sm">
        <div class="text-warning">
          {{ subject }} is not in the {{ tract }} {{ metric }} profile table{{ otherCount ? 's of this folder' : '' }}
          (the cleaned profiles leave out the profiles flagged by profile QC).
          Give the folder of the profiles profile QC read (its <code>--profiles-dir</code>, e.g. 00_EXTRACT_Profile of the
          dmrifiberprofile run):
        </div>
        <div class="row items-center q-gutter-sm q-mt-xs">
          <RemoteFileInput v-model="extraDir" directory label="Profiles folder" style="min-width: 420px" />
          <q-btn dense color="primary" no-caps label="Look there" :disable="!extraDir" @click="lookIn(extraDir)" />
        </div>
        <div v-if="extraError" class="text-negative text-caption">{{ extraError }}</div>
      </div>
      <template v-if="subjectCase && bands">
        <div class="text-caption text-grey-8">
          Reference: <b>{{ refText }}</b><span v-if="refNote"> — {{ refNote }}</span>.
          <span v-if="dev.positions">
            {{ dev.outside2 }} of {{ dev.positions }} positions beyond 2 SD, {{ dev.outside1 }} beyond 1 SD
            (mean z {{ fmt(dev.meanZ) }}).
          </span>
          <span v-if="subjectSource && subjectSource !== tablePath" class="ellipsis" :title="subjectSource"> Profile read from {{ subjectSource }}.</span>
        </div>
        <LineChart :x="subjectCase.arc" :series="normSeries" :bands="normBands" :height="280"
                   :title="`${tract} ${metric}: ${subject}`" x-label="Arc length" :y-label="metric" />
      </template>
    </template>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, PropType, ref, watch } from 'vue';
import RemoteFileInput from 'src/components/RemoteFileInput.vue';
import LineChart, { ChartBand, ChartSeries } from 'src/components/qc/LineChart.vue';
import { listDirOrEmpty } from 'src/api/files';
import { readTableLimited } from 'src/qc/load';
import { Num, ProfileData, parseProfile } from 'src/qc/parsers';
import { SERIES_COLORS } from 'src/qc/chart';
import { formatValue } from 'src/qc/parsers';
import {
  AgeBinStats, bandsOn, binStats, chooseBin, deviation, findCase, findProfileTable, NormFocus, NormStats, overallStats,
  pooledStats,
} from 'src/qc/norm';

interface SubjectCase { id: string; arc: number[]; values: Num[] }

// One subject's profile over the normative bands (mean ± 1 and 2 SD) of its age bin.
export default defineComponent({
  name: 'NormProfileView',
  components: { LineChart, RemoteFileInput },
  props: {
    profile: { type: Object as PropType<ProfileData>, required: true },
    ageBins: { type: Object as PropType<AgeBinStats | null>, default: null },
    tract: { type: String, required: true },
    metric: { type: String, required: true },
    tablePath: { type: String, required: true },
    otherTables: { type: Array as PropType<string[]>, default: () => [] }, // other tables of this tract and metric
    focus: { type: Object as PropType<NormFocus | null>, default: null },
  },
  setup(props) {
    const subject = ref<string | null>(null);
    const filter = ref('');
    const ids = computed(() => props.profile.cases.map((c) => c.id));
    const subjectOptions = computed(() => {
      const f = filter.value.toLowerCase();
      const list = f ? ids.value.filter((id) => id.toLowerCase().includes(f)) : ids.value;
      return list.slice(0, 500);
    });
    function filterSubjects(val: string, update: (fn: () => void) => void) { update(() => { filter.value = val || ''; }); }

    // a subject from a profile QC row
    watch(() => props.focus, (f) => { if (f) subject.value = f.subject; }, { immediate: true });

    // the profile: in this table, else in the other tables of the folder, else in a folder the user gives
    const external = ref<{ path: string; c: SubjectCase } | null>(null);
    const searching = ref(false);
    const extraDir = ref<string | null>(null);
    const extraError = ref('');
    const inTable = computed<SubjectCase | null>(() => {
      if (!subject.value) return null;
      const c = findCase(props.profile.cases, subject.value);
      return c ? { id: c.id, arc: props.profile.arc, values: c.values } : null;
    });
    async function caseIn(path: string, who: string): Promise<SubjectCase | null> {
      try {
        const p = parseProfile((await readTableLimited(path)).table);
        const c = findCase(p.cases, who);
        return c ? { id: c.id, arc: p.arc, values: c.values } : null;
      } catch (e) {
        return null;
      }
    }
    let token = 0;
    watch([subject, () => props.tablePath], async () => {
      const my = ++token;
      external.value = null;
      extraError.value = '';
      const who = subject.value;
      if (!who || inTable.value) return;
      searching.value = true;
      try {
        for (const path of props.otherTables.filter((p) => p !== props.tablePath).slice(0, 8)) {
          const c = await caseIn(path, who);
          if (my !== token) return;
          if (c) { external.value = { path, c }; return; }
        }
      } finally {
        if (my === token) searching.value = false;
      }
    }, { immediate: true });
    async function lookIn(dir: string | null) {
      const who = subject.value;
      if (!dir || !who) return;
      extraError.value = '';
      searching.value = true;
      try {
        const path = await findProfileTable(dir.trim(), props.tract, props.metric, listDirOrEmpty);
        if (!path) { extraError.value = `No ${props.tract}_${props.metric}.csv in ${dir} (or its metric / tract folders).`; return; }
        const c = await caseIn(path, who);
        if (!c) { extraError.value = `${who} is not in ${path}.`; return; }
        external.value = { path, c };
      } finally {
        searching.value = false;
      }
    }
    const subjectCase = computed(() => inTable.value ?? external.value?.c ?? null);
    const subjectSource = computed(() => (inTable.value ? props.tablePath : external.value?.path ?? ''));
    const otherCount = computed(() => props.otherTables.filter((p) => p !== props.tablePath).length);

    // the reference
    const binLabels = computed(() => (props.ageBins ? props.ageBins.bins.map((b) => b.label) : []));
    const auto = computed(() => chooseBin(binLabels.value, {
      bin: props.focus && props.focus.subject === subject.value ? props.focus.bin : null,
      ageMonths: props.focus && props.focus.subject === subject.value ? props.focus.ageMonths : null,
      name: subjectCase.value?.id ?? subject.value ?? '',
    }));
    const binChoice = ref<string>('auto');
    watch(subject, () => { binChoice.value = 'auto'; });
    const binOptions = computed(() => [
      { label: auto.value.label ? `Automatic (${auto.value.label})` : 'Automatic (overall)', value: 'auto' },
      ...binLabels.value.map((l) => ({ label: `Age bin ${l}`, value: l })),
      { label: 'Overall (all ages)', value: 'overall' },
    ]);
    const reference = computed<{ stats: NormStats; label: string | null }>(() => {
      const label = binChoice.value === 'auto' ? auto.value.label : binChoice.value === 'overall' ? null : binChoice.value;
      const fromBin = label && props.ageBins ? binStats(props.ageBins, label) : null;
      if (fromBin) return { stats: fromBin, label };
      const pooled = props.ageBins ? pooledStats(props.ageBins) : null;
      return { stats: pooled ?? overallStats(props.profile, subjectCase.value?.id), label: null };
    });
    const refText = computed(() => {
      const r = reference.value;
      const n = r.stats.n ? `, N = ${r.stats.n}` : '';
      if (r.label) return `age bin ${r.label}${n}`;
      return r.stats.source === 'all age bins' ? `overall mean of all age bins${n}` : `mean of the other profiles of this table${n}`;
    });
    const refNote = computed(() => {
      const a = auto.value;
      const age = a.ageMonths !== null ? `age ${formatValue(a.ageMonths)} months` : '';
      if (binChoice.value !== 'auto') return 'chosen';
      if (!props.ageBins) return 'no age-bin stats next to this table';
      if (a.how === 'bin') return `the bin of the profile QC row${age ? ` (${age})` : ''}`;
      if (a.how === 'age') return `${age}${props.focus && props.focus.subject === subject.value ? '' : ', read from the name (ses-<months>m)'}`;
      return age ? `${age} matches no age bin` : 'no age known for this profile: no age bin matches';
    });
    const bands = computed(() => (subjectCase.value ? bandsOn(subjectCase.value.arc, reference.value.stats) : null));
    const dev = computed(() => (subjectCase.value && bands.value ? deviation(subjectCase.value.values, bands.value)
      : { positions: 0, outside1: 0, outside2: 0, meanZ: null }));
    const normSeries = computed<ChartSeries[]>(() => {
      const c = subjectCase.value;
      const b = bands.value;
      if (!c || !b) return [];
      const marks = c.values.map((v, i) => [v, i] as [Num, number]).filter(([v, i]) => v !== null
        && b.sd2.lower[i] !== null && b.sd2.upper[i] !== null && (v < (b.sd2.lower[i] as number) || v > (b.sd2.upper[i] as number)))
        .map(([, i]) => i);
      return [
        { name: 'reference mean', values: b.mean, color: '#191919', dashed: true },
        { name: c.id, values: c.values, color: SERIES_COLORS[0], marks },
      ];
    });
    const normBands = computed<ChartBand[]>(() => {
      const b = bands.value;
      if (!b) return [];
      return [
        { name: '± 2 SD', lower: b.sd2.lower, upper: b.sd2.upper, color: '#8c8c8c', opacity: 0.14 },
        { name: '± 1 SD', lower: b.sd1.lower, upper: b.sd1.upper, color: '#8c8c8c', opacity: 0.22 },
      ];
    });

    return { subject, subjectOptions, filterSubjects, searching, extraDir, extraError, lookIn, subjectCase, subjectSource,
      otherCount, binLabels, binChoice, binOptions, refText, refNote, bands, dev, normSeries, normBands, fmt: formatValue };
  },
});
</script>
