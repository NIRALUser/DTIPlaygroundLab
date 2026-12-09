// Types of the QC results viewer (artifacts found in a DTIPlayground output folder).

export type SectionId = 'motion' | 'image' | 'registration' | 'profileqc' | 'profiles' | 'viewers' | 'logs' | 'other';

export const SECTIONS: { id: SectionId; label: string; icon: string }[] = [
  { id: 'motion', label: 'Motion & eddy', icon: 'directions_run' },
  { id: 'image', label: 'Image QC', icon: 'image_search' },
  { id: 'registration', label: 'Registration QC', icon: 'layers' },
  { id: 'profileqc', label: 'Profile QC', icon: 'rule' },
  { id: 'profiles', label: 'Profiles', icon: 'show_chart' },
  { id: 'viewers', label: 'Images & fiber tracts (viewers)', icon: 'view_in_ar' },
  { id: 'logs', label: 'Logs', icon: 'article' },
  { id: 'other', label: 'Other tables / images', icon: 'folder' },
];

// How an artifact is shown:
//  summary   one-row table of summary values (EDDY_QC, IMAGE_QC, DTI_fit_QC, DENOISE_QC, GIBBS_QC, QC_report.csv)
//  motion    per volume motion table (EDDY_motion.tsv)        ndc  per volume neighboring DWI correlation (IMAGE_ndc.tsv)
//  fit       per volume tensor fit (DTI_fit.tsv)              table  any table (flag columns highlighted)
//  regqc     registration_qc.csv                              profileqc  profile_qc_<ref>.csv   excluded  excluded_cases.csv
//  profile   profile table (<tract>_<metric>.csv)             agebinstats  <tract>_<metric>_agebinstats.csv
//  image     one PNG/JPG                                      gallery  a folder of images (listed when opened)
//  log       text file (tail)                                 status  status.json / batch_status.yml
//  pdf       a PDF (download link)
//  dwi       a DWI image (link to the DWI viewer)              fibers  a folder of .vtk / .vtp fibers (link to the tract viewer)
export type ArtifactKind = 'summary' | 'motion' | 'ndc' | 'fit' | 'table' | 'regqc' | 'profileqc' | 'excluded'
  | 'profile' | 'agebinstats' | 'image' | 'gallery' | 'log' | 'status' | 'pdf' | 'dwi' | 'fibers';

export interface QcArtifact {
  section: SectionId;
  kind: ArtifactKind;
  path: string;
  name: string;
  label: string;
  // what the file is (e.g. 'eddy_qc'); a module-folder original is dropped when the output-root copy of the same
  // role exists (the pipeline copies module outputs to <out>/<base>_<postfix>.<ext>)
  role: string;
  source: 'root' | 'module' | 'other';
  group?: string; // folder the file is in, relative to the output folder
  primary?: boolean; // opened by default
  tract?: string; // profiles
  metric?: string;
  files?: string[]; // fibers: the fiber files of the folder when it was listed (and they are few)
}

export interface QcDiscovery {
  root: string;
  artifacts: QcArtifact[];
  listed: number; // folders listed
  truncated: boolean; // the folder budget ran out
  rootExists: boolean;
}
