
export function validateParameters(params: any): boolean {
  if (!params) return false;
  // if (!(params.affine_atlas && params.diffeomorphic_atlas && params.final_resample && params.execution)) return false;  
  if (!params.execution.m_OutputPath) return false;
  if (params.execution.m_OutputPath === '') return false;
  return true;
}

export function validateTree(qtree: any): boolean {
  if (!qtree) return false;
  if (qtree.children.length < 1 && qtree.files.length < 2) return false;
  return true;
}

export function validateAtlasParams(params: any, qtree: any): boolean {
  // both checks always run (as with the former bitwise '&')
  const paramsOk = validateParameters(params);
  const treeOk = validateTree(qtree);
  return paramsOk && treeOk;
}