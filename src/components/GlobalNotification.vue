<script lang="ts">

import { defineComponent, onMounted, watch } from 'vue';
import { useGlobalNotification } from 'src/stores/dtiplayground';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';

export default defineComponent({
  components: { 
  },
  setup () {
    const $n = useGlobalNotification();
    const $q = useQuasar();
    const { message } = storeToRefs($n);
    watch(message, () => {
      $q.notify(message.value);
    });
    onMounted(async () => {
    });
    // renderless: it only relays store messages to Quasar notify
    return () => null;
  }
});

</script>