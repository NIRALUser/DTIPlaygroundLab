import { boot } from 'quasar/wrappers';
import { VueShowdownPlugin } from 'vue-showdown';

// Registers <VueShowdown> for rendering markdown (Docs page, Module Editor). API calls go through
// src/api/client.ts; the unused $axios/$api globals of the Quasar starter template were removed.
export default boot(({ app }) => {
  app.use(VueShowdownPlugin);
});
