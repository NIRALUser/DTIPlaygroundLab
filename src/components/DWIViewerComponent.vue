<template>
      <div v-if="imageMeta" class="image-container bg-black"  :style="{ 'width':width+'px', 'height': height+'px'}">
          <img class="image-ar"   :src="imageUrl"/>
      </div>
</template>

<script lang='ts'>
import { defineComponent, ref, onBeforeMount, onMounted, onUnmounted, watchEffect, computed, watch, reactive } from 'vue';
import lodash from 'lodash';
import { storeToRefs } from 'pinia';
import { useDMRIViewer_TractViewer, useDMRIViewer_DWIViewer } from 'src/stores/dmriviewer';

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
    gradientIndex: {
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
    threshold: {
      type: Object,
    }
  },
  components: { 
              },
  setup (props, ctx) {
    const $r = useDMRIViewer_DWIViewer();
    const imageUrl = ref<string|null>(null);
    // Backend takes integer min/max (type=int); keep min < max so float-valued images
    // don't collapse to min=max=0.
    function integerRange(min: number, max: number) {
      const lo = Math.floor(Number(min) || 0);
      let hi = Math.ceil(Number(max) || 0);
      if (hi <= lo) hi = lo + 1;
      return [lo, hi];
    }
    function updateImage() {
      if (!props.imageMeta || !props.threshold) return;
      const [min, max] = integerRange(props.threshold.min, props.threshold.max);
      imageUrl.value = `${props.baseUrl}/${props.imageMeta.filename.replaceAll('/','_')}/${props.gradientIndex}/${props.axisIndex}/${props.sliceIndex}?min=${min}&max=${max}`;
    }
    // Single watcher over all URL inputs so a gradient change that also updates the
    // threshold results in one request, not one per changed prop.
    watch(() => [props.imageMeta, props.baseUrl, props.gradientIndex, props.axisIndex, props.sliceIndex,
                 props.threshold?.min, props.threshold?.max], () => {
      updateImage();
    });
    onBeforeMount(async () => {
    });
    onMounted(async () => {
      if(props.imageMeta) {
        // sliceIndex.value = 0;
        updateImage();        
      }
    });
    onUnmounted(() => {
    });
    return {
      imageUrl,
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
</style>