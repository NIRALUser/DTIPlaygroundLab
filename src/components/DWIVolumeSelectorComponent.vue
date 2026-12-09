<template>
  <div v-if="imageMeta" class="q-pa-md" :style="{ 'min-height':'100vh', 'width':'100%' }">
      <q-markup-table
      flat bordered
      virtual-scroll
      :rows="image_rows">
      <template v-for="(row, inde) in image_rows" :key="inde">
        <tr>
          <td v-for="index in row" :key="index">
            <img class="image-ar" :src="imageUrl(index)" @click="imageSelect($event, index)"/>
            <div :style="{'text-align':'center', 'font-weight':'bold', 'background-color': labelColor(index)}">
              DWI {{ index }}<span v-if="suggestedFor(index)"> (QC)</span>
              <q-tooltip v-if="suggestedFor(index)">Suggested from QC: {{ suggestedFor(index) }}</q-tooltip>
            </div>
            <q-item-section>
              <q-range thumb-size="13px" :model-value="thresholdFor(index)" @update:model-value="singleImageThresh($event, index)" :min="displayRange(index)[0]" :max="displayRange(index)[1]" />
            </q-item-section>
          </td>
        </tr>
      </template>

      </q-markup-table>
  </div>
</template>

<script lang='ts'>
import { defineComponent, ref, onBeforeMount, onMounted, onUnmounted, watchEffect, computed, watch, reactive } from 'vue';
import lodash from 'lodash';
import { storeToRefs } from 'pinia';
import { useDMRIVolumeSelector_DWIVolumeSelector } from 'src/stores/dmrivolumeselector';

export default defineComponent({
props: {
modelValue: {
  type: Number,
  default: 0,
},
imageMeta: {
  type: Object,
},
title: {
  type: String,
},
baseUrl: {
  type: String,
  default: 'http://localhost:6543/api/v1/dwi'
},
sliceIndex: {
  type: Number,
  default: 0,
},
axisIndex: {
  type: Number,
  default: 0,
},
width: {
  type: Number,
  default: 300,
},
height: {
  type: Number,
  default: 300,
},
num_col: {
  type: Number,
  default: 5,
},
selected_images: {
  type: Array,
  default: () => [],
},
// QC suggestions awaiting review: volume index -> reasons
suggested: {
  type: Object,
  default: () => ({}),
},
},
components: { 
          },
setup (props, ctx) {
const $r = useDMRIVolumeSelector_DWIVolumeSelector();
const image_computed = computed(() => props.imageMeta);
const slice_computed = computed(() => props.sliceIndex);
const number_col = computed(() => props.num_col);
// const pagination =  { rowsPerPage: 0 };
const image_rows = ref<any>([]); // rows of gradient indices
const selected_images = computed(() => props.selected_images);
// Per-gradient {min, max} set by the user's range sliders; kept until another file is loaded.
const thresholds = ref<Record<number, {min: number, max: number}>>({});
watch(() => props.imageMeta?.filename, () => {
  thresholds.value = {};
});
watch(image_computed, (nv_ov) => {
  populateTable();
});

// Backend takes integer min/max (type=int); keep min < max so float-valued images
// don't collapse to min=max=0.
function integerRange(min: number, max: number) {
  const lo = Math.floor(Number(min) || 0);
  let hi = Math.ceil(Number(max) || 0);
  if (hi <= lo) hi = lo + 1;
  return [lo, hi];
}

function displayRange(index: number) {
  const range = props.imageMeta.meta.info.volume_display_ranges[index];
  return integerRange(range[0], range[1]);
}

function thresholdFor(index: number) {
  const [min, max] = displayRange(index);
  return thresholds.value[index] ?? { min, max };
}

function imageUrl(index: number) {
  const t = thresholdFor(index);
  const [min, max] = integerRange(t.min, t.max);
  return `${props.baseUrl}/${props.imageMeta.filename.replaceAll('/','_')}/${index}/${props.axisIndex}/${slice_computed.value}?min=${min}&max=${max}`;
}

function populateTable() {
  if(props.imageMeta) {
    const cols = Math.max(1, Math.floor(number_col.value) || 1);
    const rows: number[][] = [];
    for (let i = 0; i < props.imageMeta.meta.gradients.length; i += cols) {
      rows.push(lodash.range(i, Math.min(i + cols, props.imageMeta.meta.gradients.length)));
    }
    image_rows.value = rows;
  }
}

function imageSelect(event: MouseEvent, index: number) {
  if (event.shiftKey) return;
  ctx.emit('selected', Number(index));
}

function suggestedFor(index: number): string {
  return (props.suggested as Record<number, string>)[Number(index)] || '';
}

function labelColor(index: number): string {
  if (selected_images.value?.includes(Number(index))) return '#1976D2';
  return suggestedFor(index) ? '#F2C037' : 'white';
}

function singleImageThresh(event: any, index: number) {
  thresholds.value = { ...thresholds.value, [index]: { min: event.min, max: event.max } };
}
watch(number_col, (nv, ov) => {
  populateTable();
});
onBeforeMount(async () => {
});
onMounted(async () => {
  if(props.imageMeta) {
    // sliceIndex.value = 0;
    populateTable();    
  }
});
onUnmounted(() => {
});
return {
  image_rows,
  image_computed,
  imageUrl,
  displayRange,
  thresholdFor,
  imageSelect,
  singleImageThresh,
  suggestedFor,
  labelColor,
};
}
});

</script>
<style scoped>
.image-container {
display:flex;
position: relative;
width: 100%;
}
.image-ar {
display: flex;
width: 100%;
position: relative;
margin: auto;
padding: auto;
}
.my-sticky-dynamic {
  height: 410px
}
.remove_max {
  max-width: none !important;
}

</style>