// Links from the QC results to the viewer page (/dmriviewer):
//   /dmriviewer?tab=dwi&file=<abs path>                                  a DWI image
//   /dmriviewer?tab=tract&folder=<abs dir>[&files=<name>,<name>,...]     fibers (.vtk / .vtp) of a folder
import { QcArtifact } from 'src/qc/types';

export interface ViewerLink {
  path: string;
  query: Record<string, string>;
}

export function dwiViewerLink(file: string): ViewerLink {
  return { path: '/dmriviewer', query: { tab: 'dwi', file } };
}

export function tractViewerLink(folder: string, files?: string[]): ViewerLink {
  const query: Record<string, string> = { tab: 'tract', folder };
  // names with a comma can't be passed in the list: the whole folder is opened then
  if (files && files.length && files.every((f) => !f.includes(','))) query.files = files.join(',');
  return { path: '/dmriviewer', query };
}

export function viewerLink(a: QcArtifact): ViewerLink | null {
  if (a.kind === 'dwi') return dwiViewerLink(a.path);
  if (a.kind === 'fibers') return tractViewerLink(a.path, a.files);
  return null;
}
