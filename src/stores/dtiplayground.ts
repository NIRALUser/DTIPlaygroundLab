import { defineStore } from 'pinia';
import Client from 'src/api/client';
import { SERVER_URL } from 'src/environments';



export const useClientStore = defineStore('apiClient', {
  state: () => ({
    _client : Client.Create(import.meta.env.QUASAR_DEV? SERVER_URL: '/')
  }),
  getters: {
    client(state) {
      return state._client;
    },
    getClient(state) {
      return state._client;
    }
  }
});

export const useGlobalNotification = defineStore('globalNotification', {
  state: () => ({
    disabled: false,
    message: ''
  }),
  actions: {
    disable(tf = true) {
      this.disabled = tf;
    },
    notify(message: any) {
      if (!this.disabled) {
        this.message = message
      }
    }
  }

});

export const useInterval = defineStore('timeInterval', {
  state: () => ({
    _intervals : {} as Record<string, ReturnType<typeof setInterval>>
  }),
  getters: {
    intervals(state) {
      return state._intervals
    }
  },
  actions: {
    addInterval(id: string, fn: () => void, interval: number) {
      // Replacing an interval under the same id must stop the old one, or it polls forever.
      this.removeInterval(id);
      this._intervals[id] = setInterval(fn, interval);
    },
    removeInterval(id: string) {
      if (id in this._intervals) {
        clearInterval(this._intervals[id]);
        delete this._intervals[id];
      }
    }
  }
});

export const useGlobalVariables = defineStore('useGlobalvariables', {
  state: () => ({
    currentApplication : null as string | null,
    _applicationInfo: {} as Record<string, any>,
    _userData: {} as Record<string, any>,
  }),  
  getters: {
    applicationInfo(state) {
      return state._applicationInfo;
    },
    userData(state) {
      return state._userData;
    }
  },
  actions: {
    async initialize() {
      const $c = useClientStore();
      // kept as a plain (non-state) store property, as before
      (this as any).client = await $c.client;
      await this.getApplicationInfo();
    },
    setApplicationName(name: string | null) {
      this.currentApplication = name;
    },
    setWorkingDirectory(dir: string) {
      this._userData.workingDirectory = dir;
    },
    async getApplicationInfo() {
      const $c = useClientStore();
      const client = await $c.client;
      const { data } = await client.getAppInfo();
      this._applicationInfo = data;
    }
  }
});
