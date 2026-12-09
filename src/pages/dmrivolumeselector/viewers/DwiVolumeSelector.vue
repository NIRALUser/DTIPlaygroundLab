<template>
  <div class="q-pa-auto content-body">
    <div class="q-pa-auto row">
      <div class="col-12">
        <RemoteFileInput :root="root" v-on:changed-dir="onChangedDir" ref="fileDialog"  v-model="selectedFile"/>
      </div>
      <template v-if="!loading">
          <div class="col-12" v-if="imageMeta">
          <q-dialog v-model="prep_dialog" persistent :loading="prepProgress" >           
            <q-card id="small_prep" style="width: 34vw" :loading="!prepProgress">
              <q-card-section>
                <div class="text-h6" style="text-align: center;">Run DMRIPrep</div>
              </q-card-section>
              <q-card-section>
                <RemoteFileInput :root="root" v-on:changed-dir="onChangedDir" ref="fileDialog" directory v-model="output_path" label="Output Directory"/>
              </q-card-section>
              <q-card-actions style="width:50%; float:left;">
                <template v-if="prepProgress">
                  <q-spinner-cube
                    size="md"
                    color="primary"
                  />
                </template>
                <template v-if="prepSuccessful">
                  <q-icon name="check_circle_outline"
                    size="md" color="green">
                    <q-tooltip anchor="center right" self="center left" :offset="[10, 10]">
                      <strong>Prep was Succesful</strong>
                    </q-tooltip>
                  </q-icon>
                </template>
                <template v-else-if="prepFailed">
                  <q-icon name="highlight_off"
                    size="md" color="red">
                    <q-tooltip anchor="center right" self="center left" :offset="[10, 10]">
                      <strong>Prep failed</strong>
                    </q-tooltip>
                  </q-icon>
                </template>
              </q-card-actions>
              <q-card-actions style="width:50%; float:right;">
                <q-btn align="right" :loading="prepProgress" :disable="prepProgress" flat label="Close" color="red" v-close-popup @click="closePrep"></q-btn>
                <q-btn align="right" :loading="prepProgress" :disable="prepProgress || output_path_temp.length < 1" flat label="Execute" color="green" @click="execute"></q-btn>
              </q-card-actions>
            </q-card>
          </q-dialog>
             <q-expansion-item
                expand-icon-toggle
                icon="info"
                header-class="text-accent bg-grey-3"
                label="DWI Header"
                dense
              >
                    <q-item dense v-for="(v,k) in imageMeta.meta.info" :key="k">
                      <q-item-section side>{{k}}</q-item-section>
                      <q-item-section>{{v}}</q-item-section>
                    </q-item>

              </q-expansion-item> 
             <q-expansion-item
                expand-icon-toggle
                icon="gradient"
                header-class="text-accent bg-grey-3"
                label="Gradients"
                dense
              >
                    <q-table
                      ref="gradTable"
                      class="noselect"
                      v-if="imageMeta"
                      :rows="imageMeta.meta.gradients"
                      row-key="index"
                      dense
                      :pagination = "pagination"
                      :columns="[{name:'index', align:'left', sortable: true, field:'index',label:'Index'},
                                 {name:'b_value', align:'left',sortable: true, field:'b_value', label:'B-Value'},
                                 {name:'gradient', align:'left', sortable: false, field:'gradient',label:'NRRD Gradient'},
                                 {name:'nifti_gradient', align:'left', sortable: false, field:'nifti_gradient',label:'NIFTI Gradient'},
                                 {name:'baseline', align:'left', sortable: true, field:'baseline',label:'Baseline'}
                      ]"
                    >
                      <template v-slot:body="props">
                        <q-tr :props="props">
                          <q-td key="index">
                            {{ props.row.index }}
                          </q-td> 
                          <q-td key="b_value">
                            {{ props.row.b_value.toFixed(1) }}
                          </q-td>
                          <q-td key="gradient">
                            {{ props.row.gradient.map((x: number) => parseFloat(x.toFixed(4))) }}
                          </q-td>
                          <q-td key="nifti_gradient" >
                            {{ props.row.nifti_gradient.map((x: number) => parseFloat(x.toFixed(4))) }}
                          </q-td>
                          <q-td key="baseline">
                            <q-icon name="checked" color="secondary" v-if="props.row.baseline"/>
                          </q-td>
                        </q-tr>
                      </template>
                    </q-table>
              </q-expansion-item> 
              <q-expansion-item
                v-model="qcOpen"
                expand-icon-toggle
                icon="rule"
                header-class="text-accent bg-grey-3"
                label="Suggest from QC"
                :caption="qcCaption"
                dense
              >
                <div class="q-pa-sm">
                  <div class="text-caption text-grey-8 q-mb-xs">
                    Pre-selects suspicious volumes from the QC files of a dmriprep run of this image. Review them below or
                    in the thumbnails (marked "(QC)"); only accepted volumes are added to the selected gradients.
                  </div>
                  <div class="row items-center q-col-gutter-sm">
                    <div class="col">
                      <RemoteFileInput :root="root" v-on:changed-dir="onChangedDir" directory v-model="qcRoot" label="dmriprep run output folder"/>
                    </div>
                    <div class="col-auto">
                      <q-btn color="primary" dense icon="auto_fix_high" label="Suggest from QC" :loading="qcLoading" :disable="!qcRoot" @click="runQcAnalysis"/>
                    </div>
                  </div>
                  <div v-if="qcRootDerived" class="text-caption text-grey-7">Run folder found from the path of the loaded image.</div>

                  <q-expansion-item dense dense-toggle icon="tune" label="Rules" class="q-mt-sm" header-class="text-grey-9">
                    <div class="q-pa-sm">
                      <div class="text-subtitle2">Eddy motion (EDDY_motion.tsv)</div>
                      <div class="row items-center q-gutter-sm">
                        <q-checkbox dense v-model="qcRules.fdEnabled" label="Framewise displacement >"/>
                        <q-input dense type="number" step="0.1" style="width: 90px" suffix="mm" v-model.number="qcRules.fdMax" :disable="!qcRules.fdEnabled"/>
                      </div>
                      <div class="text-caption text-grey-7">FD is the motion from the previous volume: the volume after a jump is flagged too.</div>
                      <div class="row items-center q-gutter-sm">
                        <q-checkbox dense v-model="qcRules.outlierSlicesEnabled" label="Eddy outlier slices ≥"/>
                        <q-input dense type="number" style="width: 90px" v-model.number="qcRules.outlierSlicesMin" :disable="!qcRules.outlierSlicesEnabled"/>
                      </div>
                      <div class="text-subtitle2 q-mt-sm">Neighboring DWI correlation (IMAGE_ndc.tsv)</div>
                      <div class="row items-center q-gutter-sm">
                        <span>Stage</span>
                        <q-btn-toggle dense no-caps size="sm" v-model="qcRules.ndcStage" toggle-color="primary"
                          :options="[{label: 'raw input', value: 'raw'}, {label: 'preprocessed', value: 'preprocessed'}]"/>
                      </div>
                      <div class="row items-center q-gutter-sm">
                        <q-checkbox dense v-model="qcRules.ndcEnabled" label="NDC more than"/>
                        <q-input dense type="number" step="0.5" style="width: 70px" v-model.number="qcRules.ndcMadLimit" :disable="!qcRules.ndcEnabled"/>
                        <span>scaled MADs below the median of its shell</span>
                      </div>
                      <div class="row items-center q-gutter-sm">
                        <q-checkbox dense v-model="qcRules.ndcMinEnabled" label="NDC <"/>
                        <q-input dense type="number" step="0.05" style="width: 90px" v-model.number="qcRules.ndcMin" :disable="!qcRules.ndcMinEnabled"/>
                      </div>
                      <div class="row items-center q-gutter-sm">
                        <q-checkbox dense v-model="qcRules.badSlicesEnabled" label="Bad slices ≥"/>
                        <q-input dense type="number" style="width: 90px" v-model.number="qcRules.badSlicesMin" :disable="!qcRules.badSlicesEnabled"/>
                      </div>
                      <div class="text-subtitle2 q-mt-sm">Tensor fit (DTI_fit.tsv)</div>
                      <div class="row items-center q-gutter-sm">
                        <q-checkbox dense v-model="qcRules.fitEnabled" label="Fit R² more than"/>
                        <q-input dense type="number" step="0.5" style="width: 70px" v-model.number="qcRules.fitMadLimit" :disable="!qcRules.fitEnabled"/>
                        <span>scaled MADs below the median of its shell</span>
                      </div>
                      <div class="row items-center q-gutter-sm">
                        <q-checkbox dense v-model="qcRules.poorFitSlicesEnabled" label="Poorly fitted slices ≥"/>
                        <q-input dense type="number" style="width: 90px" v-model.number="qcRules.poorFitSlicesMin" :disable="!qcRules.poorFitSlicesEnabled"/>
                      </div>
                      <div class="text-subtitle2 q-mt-sm">Pipeline modules (result_history.yml)</div>
                      <q-checkbox dense v-model="qcRules.moduleExclusionsEnabled" label="Volumes the run's modules excluded (SLICE_Check, INTERLACE_Check, ...; not BASELINE_Average)"/>
                      <div class="q-mt-sm"><q-btn flat dense size="sm" color="primary" label="Reset to defaults" @click="resetQcRules"/></div>
                    </div>
                  </q-expansion-item>

                  <div v-if="qcError" class="text-negative q-mt-sm">{{ qcError }}</div>
                  <template v-if="qcRun && qcTarget">
                    <q-banner dense rounded class="q-mt-sm" :class="qcTarget.usable ? (qcTarget.how === 'assumed' ? 'bg-orange-1' : 'bg-blue-1') : 'bg-red-1'">
                      <template v-slot:avatar>
                        <q-icon :name="qcTarget.usable ? (qcTarget.how === 'assumed' ? 'warning' : 'link') : 'link_off'" :color="qcTarget.usable ? (qcTarget.how === 'assumed' ? 'orange' : 'primary') : 'negative'"/>
                      </template>
                      <div>Volume indexes: {{ qcTarget.note }}</div>
                      <div v-if="!qcTarget.usable">No volumes are suggested.</div>
                    </q-banner>
                    <div v-for="n in qcRun.notes" :key="n" class="text-caption text-orange-9">{{ n }}</div>
                    <q-list dense class="q-mt-xs">
                      <q-item v-for="s in qcResult?.sources || []" :key="s.id" dense>
                        <q-item-section avatar>
                          <q-icon :name="sourceIcon(s.state)" :color="sourceColor(s.state)" size="xs"/>
                        </q-item-section>
                        <q-item-section>
                          <q-item-label>{{ s.label }}<span v-if="s.state === 'used'">: {{ s.flagged }} volume(s) flagged</span><span v-else>: {{ s.state }}</span></q-item-label>
                          <q-item-label caption v-if="s.note">{{ s.note }}</q-item-label>
                          <q-item-label caption v-if="s.path && s.state !== 'missing'">{{ s.path }}</q-item-label>
                        </q-item-section>
                      </q-item>
                    </q-list>
                    <div v-if="qcResult && qcResult.notInImage.length" class="text-caption text-grey-8">
                      Flagged original volume(s) {{ qcResult.notInImage.join(', ') }} are not in the loaded image (already removed).
                    </div>
                    <template v-if="qcTarget.usable">
                      <div class="row items-center q-gutter-sm q-mt-sm">
                        <div class="text-bold">{{ qcRows.length }} suggested volume(s), {{ qcPendingRows.length }} to review</div>
                        <q-btn dense size="sm" color="positive" label="Accept all" :disable="!qcPendingRows.length" @click="acceptQc(qcPendingRows.map((r) => r.index))"/>
                        <q-btn dense size="sm" flat color="negative" label="Dismiss all" :disable="!qcPendingRows.length" @click="dismissQc(qcPendingRows.map((r) => r.index))"/>
                        <q-btn dense size="sm" flat color="grey-8" :label="`Restore dismissed (${qcDismissed.length})`" v-if="qcDismissed.length" @click="qcDismissed = []"/>
                      </div>
                      <q-markup-table dense flat bordered class="q-mt-xs" v-if="qcRows.length">
                        <thead>
                          <tr>
                            <th class="text-left">Volume</th>
                            <th class="text-left">Original index</th>
                            <th class="text-left">b-value</th>
                            <th class="text-left">Reasons</th>
                            <th class="text-left">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr v-for="r in qcRows" :key="r.index" :class="r.status === 'dismissed' ? 'text-grey-6' : ''">
                            <td>DWI {{ r.index }}</td>
                            <td>{{ r.original }}</td>
                            <td>{{ r.bval === null ? '' : r.bval }}</td>
                            <td>
                              <q-chip v-for="(x, i) in r.reasons" :key="i" dense square size="sm" color="orange-2">{{ x.text }}</q-chip>
                            </td>
                            <td>
                              <template v-if="r.status === 'selected'"><q-icon name="check" color="primary"/> selected</template>
                              <template v-else-if="r.status === 'dismissed'">
                                dismissed <q-btn flat dense size="sm" label="Restore" @click="restoreQc(r.index)"/>
                              </template>
                              <template v-else>
                                <q-btn dense size="sm" color="positive" label="Accept" @click="acceptQc([r.index])"/>
                                <q-btn dense flat size="sm" color="negative" label="Dismiss" @click="dismissQc([r.index])"/>
                              </template>
                            </td>
                          </tr>
                        </tbody>
                      </q-markup-table>
                    </template>
                  </template>
                </div>
              </q-expansion-item>
         
              <div class="row q-pa-none">
                <div class="col-sm-10 col-xs-12 ">
                  <q-item v-if="sag_check">
                    <DWIVolumeSelectorComponent title="Sagittal" @selected="updateSelected"  :selected_images="selected_images" :suggested="qcPendingMap" :image-meta="imageMeta" :width="image_size.width" :height="image_size.height" :base-url="`${baseurl}/api/v1/dwi`" :axis-index="0" :slice-index="slices.x" :num_col="columns"/>
                  </q-item>
                  <q-item v-if="cor_check">
                    <DWIVolumeSelectorComponent title="Coronal" @selected="updateSelected" :selected_images="selected_images" :suggested="qcPendingMap" :image-meta="imageMeta" :width="image_size.width" :height="image_size.height" :base-url="`${baseurl}/api/v1/dwi`" :axis-index="1" :slice-index="slices.y" :num_col="columns"/>
                  </q-item>
                  <q-item v-if="axi_check">
                    <DWIVolumeSelectorComponent title="Axial" @selected="updateSelected" :selected_images="selected_images" :suggested="qcPendingMap" :image-meta="imageMeta" :width="image_size.width" :height="image_size.height" :base-url="`${baseurl}/api/v1/dwi`" :axis-index="2" :slice-index="slices.z" :num_col="columns"/>
                  </q-item>
                </div>
                <div class="col-sm-2 col-xs-12 ">
                  <q-item>
                    <q-item-section>
                      <q-checkbox v-model="sag_check" label="Sagittal" @update:model-value="updateSag"/>
                    </q-item-section>
                  </q-item>
                  <q-item>
                    <q-item-section>
                      <q-checkbox v-model="cor_check" label="Coronal" @update:model-value="updateCor"/>
                    </q-item-section>
                  </q-item>
                  <q-item>
                    <q-item-section>
                      <q-checkbox v-model="axi_check" label="Axial" @update:model-value="updateAxi"/>
                    </q-item-section>
                  </q-item>
                  <q-item>
                    <q-item-section>
                      <q-slider class="slider" v-model="slide_value" :min="0" :max="imageMeta.meta.info.sizes[current_slice]-1" @change="updateSlice" label />
                    </q-item-section>
                  </q-item>
                  <q-item>
                    <q-item-section>
                      <q-input
                      v-model.number="slice_index"
                      type="number"
                      label="Slice"
                      :rules="[(val: number) => val < imageMeta!.meta.info.sizes[current_slice] || `Max Value of ${imageMeta!.meta.info.sizes[current_slice]}`]"
                    ></q-input>
                    </q-item-section>
                  </q-item>
                  <q-item>
                    <q-input
                      v-model.number="num_col"
                      type="number"
                      label="Number of Columns"
                      :rules="[val => val < 10 || 'Max Value of 10']"
                      hint="Max Value of 10"
                    ></q-input>
                  </q-item>
                  <q-item>
                    <q-input
                    type="textarea"
                    disable
                    v-model="selected_str"
                    label="Selected Gradients"
                    ></q-input>
                  </q-item>
                  <q-item>
                    <q-btn
                    color="primary"
                    size="13px"
                    label="Copy Gradients"
                    dense
                    @click="copyToClipBoard"
                    >
                    </q-btn>
                  </q-item>
                  <q-item>
                    <q-btn
                    color="primary"
                    size="13px"
                    label="Run DMRI Prep"
                    dense
                    @click="prepDialog"
                    >
                    </q-btn>
                  </q-item>
                </div>
              </div>
          </div>
      </template>
      <template v-else>
         <q-spinner-hourglass
            color="secondary"
            size="4em"
        />
      </template>
    </div>
    

  </div>
</template>

<script lang='ts'>
import { defineComponent, ref, onBeforeMount, onMounted, onUnmounted, computed, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar, type QTable } from 'quasar';
import { useClientStore } from 'src/stores/dtiplayground';
import { useDMRIVolumeSelector_DWIVolumeSelector } from 'src/stores/dmrivolumeselector';
import RemoteFileInput from 'src/components/RemoteFileInput.vue';
import type { DwiImageMeta } from 'src/api/dwi';
import DWIVolumeSelectorComponent from 'src/components/DWIVolumeSelectorComponent.vue';
import { useDMRIPrep } from 'src/stores/dmriprep';
import { DEFAULT_RULES, suggestVolumes, normalizePath, SourceStatus, Suggestion } from 'src/qc/exclusion';


export default defineComponent({
  props: {
  },
  components: { 
                RemoteFileInput,
                DWIVolumeSelectorComponent,
              },
  setup () {
    // const root = ref<string>('/');
    const $c = useClientStore();
    const $q = useQuasar();
    const $r = useDMRIVolumeSelector_DWIVolumeSelector();
    const $p = useDMRIPrep();
    const fileDialog = ref<InstanceType<typeof RemoteFileInput> | null>(null);
    const range_holder = ref<any>({min:0, max:10000});
    const { root,
            slices,
            image_size,
            loading,
            imageMeta,
            pagination,      
            inProgress,  
            selectedFile,
            qcRoot,
            qcDerivedRoot,
            qcRules,
            qcRun,
            qcTarget,
            qcLoading,
            qcError,
            qcDismissed } = storeToRefs($r);

    const { inProgress : prepProgress, 
            isSuccessful : prepSuccessful,
            execution_command, 
            isFailed : prepFailed } = storeToRefs($p);

    const currentFilename = ref<string>('_');
    const gradientIndex = ref<number|null>(0);
    const baseurl = ref<string|null>(null);
    const gradTable = ref<QTable | null>(null);
    const sag_check = ref<boolean>(true);
    const cor_check = ref<boolean>(false);
    const axi_check = ref<boolean>(false);
    const num_col = ref<number>(5);
    const columns = ref<number>(5); // sanitised num_col passed to the components
    const slice_index = ref<number>(0);
    const slide_value = ref<number>(0);
    const current_slice = ref<number>(0);
    const selected_str = ref<string>('');
    const selected_images = ref<any>([]);
    const prep_dialog = ref<boolean>(false);
    const output_path = ref<string>('');
    const output_path_temp = ref<string>('');
    const prep_pipeline = [{ 
      name: 'MANUAL_Exclude', 
      value: { 
        options: {
          overwrite: false,
          skip: false,
          write_image: false,
        },
        protocol: {
          gradientsToExclude: '',
        }
      }
    
    }];
    const execution_prep = {
      baseline_threshold: 10,
      input_image_1: '',
      input_image_2: null,
      no_output_image: false,
      num_threads: 1,
      output_directory: '',
      output_filename_base: null,
      output_format: null,
    }

    function onChangedDir(ev: string) {
      root.value = ev;
    }

    // ---- Suggest from QC
    const qcOpen = ref<boolean>(false);
    const qcRootDerived = computed(() => !!qcRoot.value && qcRoot.value === qcDerivedRoot.value);
    const qcResult = computed(() => (qcRun.value && qcTarget.value ? suggestVolumes(qcRun.value, qcTarget.value, qcRules.value) : null));
    type QcRow = Suggestion & { status: 'pending' | 'selected' | 'dismissed' };
    const qcRows = computed<QcRow[]>(() => (qcResult.value?.suggestions || []).map((s) => ({
      ...s,
      status: selected_images.value.includes(s.index) ? 'selected' : (qcDismissed.value.includes(s.index) ? 'dismissed' : 'pending'),
    })));
    const qcPendingRows = computed(() => qcRows.value.filter((r) => r.status === 'pending'));
    // pending suggestions for the thumbnails: index -> reasons
    const qcPendingMap = computed(() => Object.fromEntries(qcPendingRows.value.map((r) => [r.index, r.reasons.map((x) => x.text).join('; ')])));
    const qcCaption = computed(() => {
      if (qcLoading.value) return 'Reading the QC files ...';
      if (!qcResult.value) return qcRoot.value ? `Run folder: ${qcRoot.value}` : 'Choose a dmriprep run output folder';
      if (!qcTarget.value?.usable) return 'The volumes of the run can\'t be matched to this image';
      return `${qcRows.value.length} suggested, ${qcPendingRows.value.length} to review`;
    });
    async function runQcAnalysis() {
      const file = selectedFile.value;
      const n = imageMeta.value?.meta?.gradients?.length;
      if (!file || !n || !qcRoot.value) return;
      await $r.analyzeQc(file, n);
    }
    function setSelected(list: number[]) {
      selected_images.value = Array.from(new Set(list)).sort((a, b) => a - b);
      selected_str.value = selected_images.value.toString();
    }
    function acceptQc(indexes: number[]) {
      setSelected([...selected_images.value, ...indexes]);
      qcDismissed.value = qcDismissed.value.filter((i) => !indexes.includes(i));
    }
    function dismissQc(indexes: number[]) {
      qcDismissed.value = Array.from(new Set([...qcDismissed.value, ...indexes]));
    }
    function restoreQc(index: number) {
      qcDismissed.value = qcDismissed.value.filter((i) => i !== index);
    }
    function resetQcRules() {
      qcRules.value = { ...DEFAULT_RULES };
    }
    function sourceIcon(state: SourceStatus['state']) {
      return { used: 'check_circle', missing: 'remove_circle_outline', unusable: 'error', disabled: 'block' }[state];
    }
    function sourceColor(state: SourceStatus['state']) {
      return { used: 'positive', missing: 'grey', unusable: 'negative', disabled: 'grey' }[state];
    }
    // the user picked another folder: the previous result belongs to the old one
    watch(qcRoot, (nv) => {
      if (qcRun.value && normalizePath(nv || '') !== qcRun.value.root) {
        qcRun.value = null;
        qcTarget.value = null;
      }
    });
    function updateSelected(ev: number) {
      const copy_selected = selected_images.value;
      if (selected_images.value.includes(ev)) {
        const index = selected_images.value.indexOf(ev);
        copy_selected.splice(index, 1);
      } else {
        copy_selected.push(ev);
      }
      copy_selected.sort((a: number, b: number) => a - b);
      selected_images.value = copy_selected
      selected_str.value = selected_images.value.toString();
    }
    function updateSag(ev: boolean) {
      if (ev) {
        current_slice.value = 0;
        slice_index.value = slices.value.x;
        cor_check.value = false;
        axi_check.value = false;
      }
    }
    function updateCor(ev: boolean) {
      if (ev) {
        current_slice.value = 1;
        slice_index.value = slices.value.y;
        sag_check.value = false;
        axi_check.value = false;
      }
    }
    function updateAxi(ev: boolean) {
      if (ev) {
        current_slice.value = 2;
        slice_index.value = slices.value.z;
        sag_check.value = false;
        cor_check.value = false;
      }
    }
    function updateSlice(ev: number) {
      slice_index.value = ev;
    }
    function copyToClipBoard() {
      navigator.clipboard.writeText(selected_str.value);
    }
    async function closePrep() {
      $p.reset();
    }
    async function prepDialog() {
      prep_dialog.value = true;
    }

    async function execute() {
      prep_pipeline[0].value.protocol.gradientsToExclude = selected_str.value;
      // Pass our own pipeline/execution so the shared DMRI Prep store state is left untouched.
      const localExecution = {
        ...execution_prep,
        output_directory: output_path.value,
        input_image_1: selectedFile.value,
      };
      await $p.execute({ pipeline: prep_pipeline, execution: localExecution });
    }
    watch(selectedFile, async (nv) => {
      // console.log(nv);
      if(nv) {
        inProgress.value = true;
        const res = await $r.loadImageAsCache(nv);
        if (res === null) return; // superseded by a newer load, which owns the state
        if (!res) {
          inProgress.value = false;
          $q.notify({message: `Failed to load ${nv}`, timeout: 20000, color : 'red', actions: [{icon: 'close'}]});
          return;
        }
        // console.log(res);
        const meta: DwiImageMeta = res.data;
        imageMeta.value = meta;
        // console.log(imageMeta.value);
        currentFilename.value = meta.filename.replaceAll('/','_');
        
        inProgress.value = false;
        slices.value = {
          x:Math.floor(meta.meta.info.image_size[0]/2),
          y:Math.floor(meta.meta.info.image_size[1]/2),
          z:Math.floor(meta.meta.info.image_size[2]/2),
          g:0,
        }
        // Seed the slice box from the axis that is currently selected, not always sagittal.
        slice_index.value = [slices.value.x, slices.value.y, slices.value.z][current_slice.value] ?? slices.value.x;
        selected_images.value = []
        selected_str.value = '';
        $r.resetQc();
        $r.deriveQcRoot(nv);
      }
    });
    watch(output_path, async (nv) => {
      output_path_temp.value = nv;
      if (!nv) {
        output_path_temp.value = '';
      }
    });
    watch(slice_index, async (nv) => {
      // Ignore empty/invalid input; otherwise force an integer within the active axis.
      if (typeof nv !== 'number' || !Number.isFinite(nv)) return;
      const size = imageMeta.value?.meta.info.sizes[current_slice.value];
      let clamped = Math.max(0, Math.round(nv));
      if (size) clamped = Math.min(clamped, size - 1);
      if (clamped !== nv) {
        slice_index.value = clamped;
        return;
      }
      slide_value.value = nv;
      if (current_slice.value === 0) slices.value.x = nv;
      if (current_slice.value === 1) slices.value.y = nv;
      if (current_slice.value === 2) slices.value.z = nv;        
    });
    watch(num_col, (nv) => {
      if (typeof nv !== 'number' || !Number.isFinite(nv)) return;
      const clamped = Math.max(1, Math.round(nv));
      if (clamped !== nv) {
        num_col.value = clamped;
        return;
      }
      columns.value = nv;
    });
    watch(selected_images, async (nv) => {
      console.log(nv);
    });
    onBeforeMount(async () => {
    });
    // The backend DWI cache is shared with the DWI Viewer: when coming back to this
    // page with an image already shown, reload it so the cache matches what is displayed.
    async function reloadCache() {
      const file = selectedFile.value;
      if (!file || !imageMeta.value) return;
      inProgress.value = true;
      const res = await $r.loadImageAsCache(file);
      if (res === null) return;
      inProgress.value = false;
      if (!res) {
        $q.notify({message: `Failed to reload ${file}`, timeout: 20000, color : 'red', actions: [{icon: 'close'}]});
        return;
      }
      if (selectedFile.value === file) imageMeta.value = res.data;
    }
    onMounted(async () => {
      reloadCache();
      const client = await $c.client;
      await $p.initialize();
      baseurl.value = await client.serverURL;
      // console.log(baseurl.value);
      if (baseurl.value ==='/') {
        baseurl.value = `http://${window.location.host}`;
      }
      // console.log(baseurl.value);
    });
    onUnmounted(() => {
    });
    return {
      root,
      selectedFile,
      fileDialog,
      imageMeta,
      gradientIndex,
      loading,
      slices,
      image_size,
      pagination,
      sag_check,
      cor_check,
      axi_check,
      num_col,
      columns,
      slice_index,
      current_slice,
      slide_value,
      selected_images,
      selected_str,
      range_holder,
      
      // slider 
      updateSlice,

      //
      onChangedDir,
      updateSelected,
      copyToClipBoard,

      // suggest from QC
      qcOpen,
      qcRoot,
      qcRootDerived,
      qcRules,
      qcRun,
      qcTarget,
      qcLoading,
      qcError,
      qcDismissed,
      qcResult,
      qcRows,
      qcPendingRows,
      qcPendingMap,
      qcCaption,
      runQcAnalysis,
      acceptQc,
      dismissQc,
      restoreQc,
      resetQcRules,
      sourceIcon,
      sourceColor,
      

      //dmriprep
      execute,
      prepDialog,
      closePrep,
      prep_dialog,
      output_path,
      output_path_temp,
      prep_pipeline,
      execution_command,
      prepProgress,
      prepSuccessful,
      prepFailed,
      
      //env
      baseurl,

      //refs
      gradTable,

      //checkbox
      updateSag,
      updateCor,
      updateAxi,
    }
  }
});

</script>
<style scoped>
.img {
  margin-right: 5px;
}
.slider {
/*  max-width: 240px;*/
}
</style>