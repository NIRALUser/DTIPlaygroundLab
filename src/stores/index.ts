import { defineStore } from '#q-app'
import { createPinia } from 'pinia'
// import Client from 'src/api/client';
// import { SERVER_URL } from 'src/environments';

/*
 * Quasar CLI already declares the `router` store property (.quasar/pinia.d.ts).
 * When adding new properties to stores, extend the `PiniaCustomProperties` interface.
 * @see https://pinia.vuejs.org/core-concepts/plugins.html#typing-new-store-properties
 */

/*
 * If not building with SSR mode, you can
 * directly export the Store instantiation;
 *
 * The function below can be async too; either use
 * async/await or return a Promise which resolves
 * with the Store instance.
 */

export default defineStore((/* { ssrContext } */) => {
  const pinia = createPinia()

  // You can add Pinia plugins here
  // pinia.use(SomePiniaPlugin)

  return pinia
})
