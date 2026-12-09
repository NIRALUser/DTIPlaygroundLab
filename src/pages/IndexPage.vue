<template>
  <q-page>
    <div class="row">
      <div class="col-12 text-center noselect">
        <q-item v-for="link in linksList" :key="link.link" class="q-pa-none" clickable @click="pushTo(link.link)">
          <q-item-section class="text-primary text-uppercase">
            <q-btn flat>{{ link.title}} </q-btn>
          </q-item-section>
          <q-separator/>
        </q-item>
      </div>
    </div>
  </q-page>
</template>

<script lang="ts">

import { defineComponent, onMounted, watch, watchEffect } from 'vue';
import { useRouter } from 'vue-router';
import { useGlobalVariables } from 'src/stores/dtiplayground';

const linksList = [
  {
    title: 'DMRI Prep ',
    caption: 'Pipelined QC processor',
    icon: 'visibility',
    link: '/dmriprep'
  },
  {
    title: 'DMRI Atlas Builder',
    caption: 'Register and average diffusion tensor images',
    icon: 'build',
    link: '/dmriatlasbuilder'
  },
  {
    title: 'DMRI Viewer',
    caption: 'DMRI Image viewer',
    icon: 'image',
    link: '/dmriviewer'
  },
  {
    title: 'DMRI Volume Selector',
    caption: 'DMRI Volume Selector',
    icon: 'image',
    link: '/dmrivolumeselector'
  },
  {
    title: 'DMRI Fiber Profile',
    caption: 'DMRI Fiber Profile',
    icon: 'image',
    link: '/dmrifiberprofile'
  },
  {
    title: 'QC Results',
    caption: 'QC tables, motion, registration and profile QC of an output folder',
    icon: 'fact_check',
    link: '/qc'
  },
  {
    title: 'Batch Dashboard',
    caption: 'Status of a dmriprep BIDS / batch run (local or SLURM)',
    icon: 'dashboard',
    link: '/batch'
  },
  {
    title: 'Command Builder',
    caption: 'Build dmriprep batch and fiber profile analysis commands',
    icon: 'terminal',
    link: '/commands'
  },
  {
    title: 'Protocol Comparison',
    caption: 'Differences between two protocol files (modules, parameters, order)',
    icon: 'compare_arrows',
    link: '/protocols/compare'
  },
  {
    title: 'Running Processes',
    caption: 'Runs started from this UI',
    icon: 'memory',
    link: '/processes'
  },
  {
    title: 'Module Editor',
    caption: 'Edit custom modules and test',
    icon: 'code',
    link: '/moduleeditor'
  },
  {
    title: 'Documentations',
    caption: 'DTI Playground Documentations',
    icon: 'info_outline',
    link: '/docs'
  },
];

export default defineComponent({
  props: [],
  components: { },
  setup (props, ctx) {
    const $g = useGlobalVariables();
    const router = useRouter();
    function pushTo(href) {
      console.log(href);
      router.push(href);
    }
    onMounted(() => {
      $g.setApplicationName(null);
    });
    return {
      linksList,
      pushTo,
    };
  }
});

</script>
