<template>
  <q-page padding>
    <div class="text-h5 q-pb-md">Processes</div>
    <ProcessPanel auto-refresh-default/>
  </q-page>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import ProcessPanel from 'src/components/ProcessPanel.vue';

export default defineComponent({
  components: { ProcessPanel },
});
</script>
