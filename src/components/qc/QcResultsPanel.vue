<template>
  <div class="qc-results">
    <div class="row items-center q-gutter-sm q-mb-sm">
      <q-icon name="fact_check" size="sm" color="primary" />
      <div class="text-subtitle1 ellipsis" :title="outputDir">{{ outputDir || 'No folder' }}</div>
      <q-space />
      <div v-if="discovery && !loading" class="text-caption text-grey-8">
        {{ discovery.artifacts.length }} QC file(s) in {{ discovery.listed }} folder(s)
      </div>
      <q-btn dense flat icon="refresh" :loading="loading" :disable="!outputDir" @click="discover"><q-tooltip>Look for QC files again</q-tooltip></q-btn>
    </div>

    <div v-if="!outputDir" class="text-grey-8">Choose an output folder.</div>
    <div v-else-if="loading && !discovery" class="row items-center q-gutter-sm text-grey-8">
      <q-spinner size="24px" /><span>Looking for QC files ...</span>
    </div>
    <q-banner v-else-if="error" dense class="bg-red-1 text-negative">{{ error }}</q-banner>
    <template v-else-if="discovery">
      <q-banner v-if="!discovery.rootExists" dense class="bg-red-1 text-negative q-mb-sm">
        The folder {{ discovery.root }} does not exist, is empty or cannot be listed.
      </q-banner>
      <q-banner v-else-if="!discovery.artifacts.length" dense class="bg-grey-2 q-mb-sm">
        No QC files found in this folder. Expected: the output folder of a dmriprep run (log.txt, &lt;base&gt;_EDDY_QC.tsv,
        NN_&lt;MODULE&gt; folders), a dataset folder of a dmriprep batch, a dmrifiberprofile run (00_EXTRACT_Profile), or the
        output of qc-registration / qc-profiles.
      </q-banner>
      <q-banner v-if="discovery.truncated" dense class="bg-orange-1 text-warning q-mb-sm">
        Only the first {{ discovery.listed }} folders were searched: choose a narrower folder (e.g. one dataset folder of a batch)
        to see all its QC files.
      </q-banner>

      <q-list bordered separator class="rounded-borders">
        <q-expansion-item v-for="s in sections" :key="s.id" v-model="expanded[s.id]" :icon="s.icon" header-class="text-weight-medium"
                          :id="`qc-section-${s.id}`">
          <template v-slot:header>
            <q-item-section avatar><q-icon :name="s.icon" color="primary" /></q-item-section>
            <q-item-section>{{ s.label }}</q-item-section>
            <q-item-section side><q-badge color="grey-7" :label="s.id === 'profiles' ? profileCount : s.artifacts.length" /></q-item-section>
          </template>
          <div v-if="expanded[s.id]" class="q-pa-sm">
            <ProfilesView v-if="s.id === 'profiles'" :artifacts="s.artifacts" :focus="normFocus" />
            <q-list v-else separator>
              <q-expansion-item v-for="a in s.artifacts" :key="a.path" v-model="opened[a.path]" dense
                                :label="a.label" :caption="caption(a)" :icon="iconOf(a)" expand-separator>
                <div v-if="opened[a.path]" class="q-pa-sm">
                  <ArtifactView :artifact="a" @show-norm="showNorm" />
                </div>
              </q-expansion-item>
            </q-list>
          </div>
        </q-expansion-item>
      </q-list>
    </template>
  </div>
</template>

<script lang="ts">
import { defineComponent, ref, reactive, computed, watch, nextTick } from 'vue';
import { useQuasar } from 'quasar';
import { NormFocus } from 'src/qc/norm';
import { discoverQc } from 'src/qc/discovery';
import { QcArtifact, QcDiscovery, SECTIONS } from 'src/qc/types';
import ArtifactView from 'src/components/qc/ArtifactView.vue';
import ProfilesView from 'src/components/qc/ProfilesView.vue';

const ICONS: Record<string, string> = {
  summary: 'summarize', motion: 'show_chart', ndc: 'show_chart', fit: 'show_chart', table: 'table_chart', regqc: 'table_chart',
  profileqc: 'table_chart', excluded: 'block', dwi: 'view_in_ar', fibers: 'timeline', image: 'image', gallery: 'collections', log: 'article', status: 'info', pdf: 'picture_as_pdf',
};

// QC results of an output folder of DTIPlayground. Self-contained: give it the folder (server path).
// The folder is searched when it changes (folder listings only); files are read when their section is opened.
export default defineComponent({
  name: 'QcResultsPanel',
  components: { ArtifactView, ProfilesView },
  props: {
    outputDir: { type: String, default: '' },
  },
  emits: ['discovered'],
  setup(props, { emit }) {
    const $q = useQuasar();
    const normFocus = ref<NormFocus | null>(null);
    const discovery = ref<QcDiscovery | null>(null);
    const loading = ref(false);
    const error = ref('');
    const expanded = reactive<Record<string, boolean>>({});
    const opened = reactive<Record<string, boolean>>({});
    let token = 0;

    async function discover() {
      const dir = (props.outputDir || '').trim();
      const my = ++token;
      Object.keys(expanded).forEach((k) => delete expanded[k]);
      Object.keys(opened).forEach((k) => delete opened[k]);
      discovery.value = null;
      error.value = '';
      normFocus.value = null;
      if (!dir) return;
      loading.value = true;
      try {
        const d = await discoverQc(dir);
        if (my !== token) return;
        discovery.value = d;
        emit('discovered', d);
        d.artifacts.forEach((a) => { opened[a.path] = !!a.primary; });
        const present = SECTIONS.filter((s) => d.artifacts.some((a) => a.section === s.id)).map((s) => s.id);
        const first = present.find((id) => !['logs', 'other'].includes(id)) ?? present[0];
        if (first) expanded[first] = true;
      } catch (e) {
        if (my === token) error.value = `The folder ${dir} could not be searched: ${e}`;
      } finally {
        if (my === token) loading.value = false;
      }
    }
    watch(() => props.outputDir, discover, { immediate: true });

    const sections = computed(() => {
      const arts = discovery.value?.artifacts || [];
      return SECTIONS.map((s) => ({ ...s, artifacts: arts.filter((a) => a.section === s.id) }))
        .filter((s) => s.artifacts.length);
    });
    const profileCount = computed(() => (discovery.value?.artifacts || []).filter((a) => a.kind === 'profile').length);
    const caption = (a: QcArtifact) => (a.group ? `${a.group}/` : '') + (a.kind === 'gallery' ? '' : a.name);
    const iconOf = (a: QcArtifact) => ICONS[a.kind] || 'description';

    // a row of a profile QC table: the Profiles section with that subject against the norm
    function showNorm(f: NormFocus) {
      if (!profileCount.value) {
        $q.notify({ type: 'warning', message: 'No profile tables were found in this folder: open the folder that holds both the '
          + 'profile QC output and the (cleaned) profiles, e.g. the parent of Profiles_Stats.' });
        return;
      }
      normFocus.value = { ...f };
      expanded.profiles = true;
      nextTick(() => document.getElementById('qc-section-profiles')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
    return { discovery, loading, error, expanded, opened, discover, sections, profileCount, caption, iconOf, normFocus, showNorm };
  },
});

</script>
