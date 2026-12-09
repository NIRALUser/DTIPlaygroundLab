// Links from the atlas builder page to the pages that show its output (see src/pipeline/links.ts).
import { outputDirOf } from 'src/pipeline/links';

// Output folder of the atlas builder parameters (execution.m_OutputPath, '' when not set).
export function atlasOutputDir(parameters: any): string {
  return outputDirOf({ output_directory: parameters?.execution?.m_OutputPath });
}
