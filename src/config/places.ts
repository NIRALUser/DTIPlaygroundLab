// Lab folders listed under "Places" in the server file browser (besides Home, the computer root and the folder the
// dialog was opened with). Edit this list for your site; an entry is shown only if the server can list it.
export interface PlaceConfig {
  label: string;
  path: string; // absolute path on the DTIPlayground server
  icon?: string; // material icon name (default: 'folder_special')
}

export const LAB_PLACES: PlaceConfig[] = [
  { label: 'DTI devel', path: '/NIRAL/devel/linux/DTI' },
  { label: 'Projects', path: '/proj' },
];
