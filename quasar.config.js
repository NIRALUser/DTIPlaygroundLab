// Configuration for your app
// https://quasar.dev/quasar-cli-vite/quasar-config-file

import { defineConfig } from '#q-app'

export default defineConfig((ctx) => {
  return {
    // https://quasar.dev/quasar-cli-vite/prefetch-feature
    // preFetch: true,

    // app boot file (/src/boot)
    // --> boot files are part of "main.js"
    // https://quasar.dev/quasar-cli-vite/boot-files
    boot: [
      'showdown',
    ],

    // https://quasar.dev/quasar-cli-vite/quasar-config-file#css
    css: [
      'app.scss'
    ],

    // https://github.com/quasarframework/quasar/tree/dev/extras
    extras: [
      // 'ionicons-v4',
      // 'mdi-v5',
      // 'fontawesome-v6',
      // 'eva-icons',
      // 'themify',
      // 'line-awesome',
      // 'roboto-font-latin-ext', // this or either 'roboto-font', NEVER both!

      'roboto-font', // optional, you are not bound to it
      'material-icons', // optional, you are not bound to it
    ],

    // Full list of options: https://quasar.dev/quasar-cli-vite/quasar-config-file#build
    build: {
      target: {
        browser: [ 'es2019', 'edge88', 'firefox78', 'chrome87', 'safari13.1' ],
        node: 'node22'
      },

      vueRouterMode: 'hash', // available values: 'hash', 'history'

      // @quasar/app-vite v3 defaults this to false; the third-party components
      // (vue-prism-editor, vuedraggable, vue-showdown) are written with the Options API.
      vueOptionsAPI: true,

      // @quasar/app-vite v3 only injects the "@/" alias; keep the v1 aliases this code imports from.
      alias: {
        src: ctx.appPaths.srcDir,
        components: ctx.appPaths.resolve.src('components'),
        layouts: ctx.appPaths.resolve.src('layouts'),
        pages: ctx.appPaths.resolve.src('pages'),
      },

      typescript: {
        // Quasar's "strict" adds exactOptionalPropertyTypes / noUncheckedIndexedAccess on top of
        // "strict"; tsconfig.json keeps plain "strict" like the old @quasar/app-vite v1 preset.
        strict: false,
        // `tsc` (CI type check) needs a `*.vue` module declaration.
        vueShim: true,
        extendTsConfig (tsConfig) {
          // vue-showdown's package.json "exports" hide its typings from "bundler" module resolution
          tsConfig.compilerOptions.paths['vue-showdown'] = [ './../node_modules/vue-showdown/dist/vue-showdown.d.ts' ]
        },
      },

      // publicPath: '/',
      // define: {},
      // ignorePublicFolder: true,
      // minify: false,
      // distDir

      // extendViteConf (viteConf) {},
      // viteVuePluginOptions: {},

      // vitePlugins: [
      //   [ 'package-name', { ..options.. } ]
      // ]
    },

    // Full list of options: https://quasar.dev/quasar-cli-vite/quasar-config-file#devserver
    devServer: {
      // https: true
      open: false // opens browser window automatically
    },

    // https://quasar.dev/quasar-cli-vite/quasar-config-file#framework
    framework: {
      config: {},

      // iconSet: 'material-icons', // Quasar icon set
      // lang: 'en-US', // Quasar language pack

      // For special cases outside of where the auto-import strategy can have an impact
      // (like functional components as one of the examples),
      // you can manually specify Quasar components/directives to be available everywhere:
      //
      // components: [],
      directives: [],

      // Quasar plugins
      plugins: [
        'Notify',
        'Dialog'
      ]
    },

    // animations: 'all', // --- includes all animations
    // https://quasar.dev/options/animations
    animations: [],
  }
})
