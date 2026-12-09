<template>
  <div>
      <div>
        <q-tabs
          v-model="tab"
          inline-label
          class="bg-black text-white shadow-2"
        >
<!--               <q-tab name="about" icon="info_outline"><div class="q-pa-sm text-bold gt-sn">About</div></q-tab> -->
              <q-tab name="docs" icon="content_copy"><div class="q-pa-sm text-bold gt-sm">Get Started</div></q-tab>
        </q-tabs>
      </div>
      <q-separator/>                     
      <q-tab-panels v-model="tab" animated >
        <q-tab-panel name="about">
            <div class="q-pa-auto row">
              Hello World
            </div>
        </q-tab-panel>
        <q-tab-panel name="docs">
            <div class="q-pa-auto row text-left markdown-body">
              <q-card flat>
                <q-card-section class="text-sm">
                 <q-banner v-if="readmeUnavailable" rounded class="bg-grey-2 text-body2 docs-readme-unavailable">
                   <template v-slot:avatar><q-icon name="info_outline" color="primary"/></template>
                   The README isn't available on this server (installed DTIPlayground packages don't include it).
                   Read it on GitHub:
                   <a :href="README_URL" target="_blank" rel="noopener noreferrer">DTIPlayground README</a>.
                 </q-banner>
                 <MarkdownView v-else :markdown="readme"/>
               </q-card-section>
             </q-card>
            </div>
        </q-tab-panel>
      </q-tab-panels>
  </div>

</template>

<script lang='ts'>

import { defineComponent, onMounted , ref } from 'vue';
import { useClientStore, useGlobalVariables } from 'src/stores/dtiplayground';
import "github-markdown-css";
import MarkdownView from 'src/components/MarkdownView.vue';

// The README of the DTIPlayground repository, for servers that don't serve it (see fetchReadMe).
const README_URL = 'https://github.com/NIRALUser/DTIPlayground#readme';

export default defineComponent({
  components: { MarkdownView },
  setup () {
    const $c = useClientStore();
    const $g = useGlobalVariables();
    const readme = ref<string>('');
    const readmeUnavailable = ref(false);
    const tab = ref<string>('docs');
    // /api/v1/files/get-readme reads README.md next to the dtiplayground package; a pip/conda install has
    // none there, and the server answers HTTP 500. Show a link to the README on GitHub instead.
    async function fetchReadMe() {
      try {
        const client = await $c.client;
        const { data } = await client.getReadMe();
        readme.value = typeof data === 'string' ? data : '';
        readmeUnavailable.value = !readme.value;
      } catch {
        readme.value = '';
        readmeUnavailable.value = true;
      }
    }
    onMounted(async () => {
      await fetchReadMe();
      $g.setApplicationName(null);
    });
    return {
      readme,
      readmeUnavailable,
      README_URL,
      tab
    }
  }
});

</script>