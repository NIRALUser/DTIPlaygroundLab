// Response of /api/v1/files/load for a DWI (the "data" of loadImageAsCache), as used by the DWI
// viewer and the volume selector. Only the fields the UI reads are listed.
export interface DwiGradient {
  index: number;
  b_value: number;
  gradient: number[];
  nifti_gradient: number[];
  baseline: boolean;
  [key: string]: any;
}

export interface DwiImageInfo {
  sizes: number[];
  image_size: number[];
  display_range: number[];
  volume_display_ranges: number[][];
  [key: string]: any;
}

export interface DwiImageMeta {
  filename: string;
  meta: {
    info: DwiImageInfo;
    gradients: DwiGradient[];
    [key: string]: any;
  };
}
