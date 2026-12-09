/* eslint-disable lines-between-class-members */
/* eslint-disable no-underscore-dangle */
import axios from 'axios';

// A process started by the web server (multiprocessing child of the server process).
export interface ServerProcess {
  pid: number;
  name: string; // the execution id for pipeline runs (dmriprep, dmrifiberprofile, dmriatlas)
}

// Normalise the response of GET /api/v1/process: { request_id, data: [{ pid, name }, ...] }
// (ApplicationAPI.getProcesses: multiprocessing.active_children()). A bare list is accepted too.
// Invalid entries are dropped, pids are numbers, the result is sorted by pid without duplicates.
export function normalizeProcessList(res: any): ServerProcess[] {
  const list: any[] = Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  const byPid = new Map<number, ServerProcess>();
  list.forEach((p) => {
    if (!p || typeof p !== 'object') return;
    const pid = typeof p.pid === 'string' && p.pid.trim() !== '' ? Number(p.pid) : p.pid;
    if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return;
    byPid.set(pid, { pid, name: p.name === undefined || p.name === null ? '' : String(p.name) });
  });
  return Array.from(byPid.values()).sort((a, b) => a.pid - b.pid);
}

// The kill response carries no information: poll the list until pid is gone. Resolves with the last
// list and whether the pid is gone (false: still listed after all attempts).
export async function waitForProcessGone(
  list: () => Promise<ServerProcess[]>,
  pid: number,
  attempts = 5,
  delayMs = 500,
): Promise<{ gone: boolean, processes: ServerProcess[] }> {
  let processes: ServerProcess[] = [];
  for (let i = 0; i < attempts; i += 1) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    processes = await list();
    if (!processes.some((p) => p.pid === pid)) return { gone: true, processes };
  }
  return { gone: false, processes };
}

export default class Client {
  public axios;

  serverURL: string;

  /**
   * Create and return a client instance. This is done in a helper function
   * to allow for asynchronous construction.
   * @param serverURL The base URL of the API server to use
   * @param token The access token (JWT) to use for each request
   * @returns The instantiated client.
   */
  static async Create(serverURL: string): Promise<Client> {
    const client = new Client(serverURL);
    await client.initAsync();
    return client;
  }

  constructor(serverURL: string) {

    this.axios = axios.create({
      baseURL: serverURL,
      headers: { common: { } },
    });
    this.serverURL = serverURL;
    this.axios.interceptors.request.use(function (request) {
      return request;
    });
    this.axios.interceptors.response.use(function (response) {
      // if (import.meta.env.QUASAR_DEV)
      console.log('Response', response);
      return response;
    }, function(error) {
      console.log('Error!', error.response ? error.response.data : error.message);
      return Promise.reject(error);
    });
  }

  async initAsync() {
      // this.workers = await this.getWorkerSummary();
  }
  // API Check
  async checkVersion(): Promise<any> {
    return this.axios.get('/api/v1/version').then((r) => {
      return r.data;
    }).catch((e) => {
      throw e;
    });
  }
  async getAppInfo(): Promise<any> {
    return this.axios.get('/api/v1/app').then((r) => {
      return r.data;
    }).catch((e) => {
      throw e;
    });
  }

  // General process
  // Processes started by the server (see normalizeProcessList for the response).
  async listProcesses(): Promise<ServerProcess[]> {
    return this.axios.get('/api/v1/process').then((r) => {
      return normalizeProcessList(r.data);
    }).catch((e) => {
      throw e;
    });
  }
  // Kills the multiprocessing child with this pid or name (execution id). The response data is
  // always an empty list (the backend consumes its filter iterator before building it).
  async KillByPID(pid: number | string): Promise<any> {
    return this.axios.delete(`/api/v1/process/${pid}`).then((r) => {
      return r.data;
    }).catch((e) => {
      throw e;
    });
  }

  // Image loading
  async loadImageAsCache(filename: string): Promise<any[]> {
    const payload = { params: { filename, key: 'dwi' }};
    return this.axios.get('/api/v1/files/load', payload).then((r) => {
      return r.data;
    }).catch((e) =>{
      throw e;
    });
  }
  // DWI browsing
  async getSliceFromDWI(grad_idx: number, axis_idx: number, slice_idx: number): Promise<any[]> {
    return this.axios.get(`/api/v1/dwi/${grad_idx}/${axis_idx}/${slice_idx}`).then((r) => {
      return r.data;
    }).catch((e) =>{
      throw e;
    });
  }

  // API file browser
  async listFiles(rootdir: string): Promise<any[]> {
    const payload = { params: { root_dir: rootdir }}
    return this.axios.get('/api/v1/files', payload).then((r) => {
      return r.data;
    }).catch((e) =>{
      throw e;
    });
  }

  async getTextFileContent(path: string, last_line: number): Promise<any> {
    const payload = { params: { path, last_line }};
    return this.axios.get('/api/v1/files/get-text', payload).then((r) => {
      return r.data;
    }).catch((e) =>{
      throw e;
    });
  }
  async getTextWholeFile(path: string): Promise<any> {
    const payload = { params: { path }};
    return this.axios.get('/api/v1/files/get-text-whole', payload).then((r) => {
      return r.data;
    }).catch((e) =>{
      throw e;
    });
  }
  async getFileUrl(path: string): Promise<any> {
    const payload = { params: { path }};
    return this.axios.get('/api/v1/files/file-url', payload).then((r) => {
      return r.data;
    }).catch((e) =>{
      throw e;
    });
  }
  async getReadMe(): Promise<any> {
    return this.axios.get('/api/v1/files/get-readme').then((r) => {
      return r.data;
    }).catch((e) =>{
      throw e;
    });
  }
  // DMRIPrep
  async DMRIPrep_getApplicationInfo(): Promise<any> {
    return this.axios.get('/api/v1/dmriprep').then((r) => {
      return r.data;
    }).catch((e) =>{
      throw e;
    });
  }
  async DMRIPrep_getTemplate(name: string): Promise<any> {
    const payload = { params: { name } };
    return this.axios.get('/api/v1/dmriprep/template', payload).then((response) => {
      return response.data;
    }).catch((error) => {
      throw error
    });
  }
  async DMRIPrep_generateOutputDirectory(payload: any): Promise<any> {
    return this.axios.post('/api/v1/dmriprep/generate-default-protocols', payload).then((response) => {
      return response.data;
    }).catch((error) => {
      throw error
    });
  }

  async DMRIPrep_execute(payload: any): Promise<any> {
    return this.axios.post('/api/v1/dmriprep', payload).then((response) => {
      return response.data;
    }).catch((error) => {
      throw error
    });
  }
  // DMRIAtlasbuilder

  async DMRIAtlasbuilder_getApplicationTemplate(): Promise<any> {
    return this.axios.get('/api/v1/dmriatlasbuilder').then((r) => {
      return r.data;
    }).catch((e) =>{
      throw e;
    });
  }
  async DMRIAtlasbuilder_generateOutputDirectory(payload: any): Promise<any> {
    return this.axios.post('/api/v1/dmriatlasbuilder/parameters', payload).then((response) => {
      return response.data;
    }).catch((error) => {
      throw error
    });
  }

  async DMRIAtlasbuilder_execute(payload: any): Promise<any> {
    return this.axios.post('/api/v1/dmriatlasbuilder', payload).then((response) => {
      return response.data;
    }).catch((error) => {
      throw error
    });
  }

  // DMRIFiberProfile
  async DMRIFiberProfile_getApplicationInfo(): Promise<any> {
    return this.axios.get('/api/v1/dmrifiberprofile').then((r) => {
      return r.data;
    }).catch((e) =>{
      throw e;
    });
  }
  async DMRIFiberProfile_getTemplate(name: any): Promise<any> {
    const payload = { params: { name } };
    return this.axios.get('/api/v1/dmrifiberprofile/template', payload).then((response) => {
      return response.data;
    }).catch((error) => {
      throw error
    });
  }
  async DMRIFiberProfile_generateOutputDirectory(payload: any): Promise<any> {
    return this.axios.post('/api/v1/dmrifiberprofile/generate-default-protocols', payload).then((response) => {
      return response.data;
    }).catch((error) => {
      throw error
    });
  }
  async DMRIFiberProfile_execute(payload: any): Promise<any> {
    return this.axios.post('/api/v1/dmrifiberprofile', payload).then((response) => {
      return response.data;
    }).catch((error) => {
      throw error
    });
  }

}
