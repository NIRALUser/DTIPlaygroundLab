
export function validateParameters(params: any) {
  if (!params) return false;
  // if (!(params.affine_atlas && params.diffeomorphic_atlas && params.final_resample && params.execution)) return false;
  if (!params.output_directory) return false;
  if (params.output_directory.trim() === '') return false;
  if (!params.input_datasheet) return false;
  if (String(params.input_datasheet).trim() === '') return false;
  return true;
}


export const  validateFiberProfileParams = validateParameters;
