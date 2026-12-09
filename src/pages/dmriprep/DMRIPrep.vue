<template>
  <PipelinePage :config="config"/>
</template>

<script lang='ts'>
import { defineComponent } from 'vue';
import PipelinePage from 'src/pipeline/PipelinePage.vue';
import { dmriprepPageConfig } from './config';

export default defineComponent({
  components: { PipelinePage },
  setup() {
    return { config: dmriprepPageConfig };
  }
});
</script>
