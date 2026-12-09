/**
 * Types that Quasar CLI does not add by itself. Quasar CLI generates the `*.vue` shim,
 * the `quasar` augmentations and the `import.meta.env.QUASAR_*` typings in /.quasar.
 */
interface ImportMetaEnv {}

// vtk.js ships no typings for this module
declare module '@kitware/vtk.js/Interaction/UI/FPSMonitor';
