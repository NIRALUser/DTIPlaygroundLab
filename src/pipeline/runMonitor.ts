// Monitoring of a server-side run (dmriprep, dmrifiberprofile, dmriatlas): tail of the run's log file
// and its status.json, polled through useInterval, plus cancelling the run by the pid in status.json.
//
// The state object is the store itself (its reactive fields are read and written in place). Each run
// has its own executionId: a tick of an earlier run never writes into a later one, and the interval
// is registered and removed under that id, so detaching an old run never stops a newer one.
import { useInterval, useClientStore } from 'src/stores/dtiplayground';
import { errorProgressMessage } from './messages';

export const RUN_POLL_INTERVAL_MS = 5000;
// After a run ends the monitor keeps polling this long, so the last log lines and status arrive.
export const RUN_DETACH_DELAY_MS = 10000;

export interface RunMonitorState {
  executionId: string;
  lastLogLine: number;
  logText: string;
  status: any;
}

export interface RunMonitorOptions {
  client: any;
  logFilePath: string;
  outputDir: string;
}

// One polling step of the run that is current when this is called. Overlapping calls are skipped
// (a slow server would otherwise read the same log lines twice), and the results of a call are
// dropped if another run started meanwhile. Read errors are ignored: the files may not exist yet.
export function createRunMonitorTick(state: RunMonitorState, opts: RunMonitorOptions): () => Promise<void> {
  const executionId = state.executionId;
  const { client, logFilePath, outputDir } = opts;
  let busy = false;
  return async () => {
    if (busy) return;
    busy = true;
    try {
      try {
        const { data } = await client.getTextFileContent(logFilePath, state.lastLogLine);
        if (state.executionId !== executionId) return;
        state.logText = state.logText + data.join('');
        state.lastLogLine = state.lastLogLine + data.length;
      } catch (e) {
        // log file may not exist yet
      }
      try {
        const { data } = await client.getTextWholeFile(`${outputDir}/status.json`);
        if (state.executionId !== executionId) return;
        state.status = JSON.parse(data);
      } catch (e) {
        // status file may not exist yet
      }
    } finally {
      busy = false;
    }
  };
}

// Start polling for the current run of state; returns its executionId (pass it to detachRunMonitor).
export function attachRunMonitor(state: RunMonitorState, opts: RunMonitorOptions, intervalMs = RUN_POLL_INTERVAL_MS): string {
  const executionId = state.executionId;
  useInterval().addInterval(executionId, createRunMonitorTick(state, opts), intervalMs);
  return executionId;
}

export function detachRunMonitor(executionId: string) {
  useInterval().removeInterval(executionId);
}

// Stop polling the run executionId after delayMs (detach(executionId) does the removal).
export function detachRunMonitorLater(
  executionId: string,
  detach: (id: string) => any = detachRunMonitor,
  delayMs = RUN_DETACH_DELAY_MS,
) {
  return setTimeout(() => { detach(executionId); }, delayMs);
}

// Kill the running process of the run. status comes from the status.json poll: only a pid reported
// as running is trusted. Returns false (and sets progressMessage) when there is none or the call fails.
export async function cancelRun(state: { status: any; progressMessage: any }): Promise<boolean> {
  const st: any = state.status || {};
  const pid = st.status === 'running' ? st.pid : undefined;
  if (pid === undefined || pid === null) {
    state.progressMessage = { message: 'Process ID not known yet, please try again in a few seconds', timeout: 5000, color: 'orange', actions: [{ icon: 'close' }] };
    return false;
  }
  try {
    const client: any = await useClientStore().client;
    await client.KillByPID(pid);
    return true;
  } catch (e) {
    console.log(e);
    state.progressMessage = errorProgressMessage(e);
    return false;
  }
}
