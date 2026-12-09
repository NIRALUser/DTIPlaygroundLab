// SLURM execution of a command: the batch commands of dmriprep (bids, run-batch) write their own job array script
// (--slurm / --slurm-submit); any other command is wrapped in `sbatch --wrap '<command>'`.
import { CommandSchema } from './types';
import { shellJoin, shellQuote, splitLines, splitList } from './shell';

export interface SbatchSettings {
  jobName?: string;
  partition?: string;
  time?: string;        // e.g. 24:00:00
  mem?: string;         // e.g. 16G
  cpusPerTask?: number | string;
  output?: string;      // log file, e.g. slurm-%j.log
  extra?: string;       // additional sbatch options, one per line (e.g. --gres=gpu:1)
}

// The command has its own SLURM options (dmriprep bids / run-batch).
export function hasNativeSlurm(schema: CommandSchema | null | undefined): boolean {
  return !!schema && schema.options.some((o) => o.dest === 'slurm') && schema.options.some((o) => o.dest === 'slurm_submit');
}

// Options of the native SLURM execution (--slurm, --slurm-submit, --slurm-time, ...).
export function nativeSlurmDests(schema: CommandSchema): string[] {
  return schema.options.filter((o) => o.dest === 'slurm' || o.dest.startsWith('slurm_')).map((o) => o.dest);
}

// argv of `sbatch [options] --wrap '<command>'`.
export function sbatchArgv(command: string, s: SbatchSettings): string[] {
  const argv = ['sbatch'];
  const add = (flag: string, value: unknown) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') argv.push(flag, String(value).trim());
  };
  add('--job-name', s.jobName);
  add('--partition', s.partition);
  add('--time', s.time);
  add('--mem', s.mem);
  add('--cpus-per-task', s.cpusPerTask);
  add('--output', s.output);
  for (const line of splitLines(s.extra ?? '')) argv.push(...splitList(line, /\s/));
  argv.push('--wrap', command);
  return argv;
}

export function sbatchCommand(command: string, s: SbatchSettings): string {
  return shellJoin(sbatchArgv(command, s));
}

export { shellQuote };
