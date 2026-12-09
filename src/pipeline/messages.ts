// progressMessage objects shared by the pipeline stores (shown through useGlobalNotification).

export interface ProgressMessage {
  message: string;
  timeout: number;
  color: string;
  actions?: { icon: string }[];
}

// The message for a failed API call: the server's `msg` when it answered, else a connection error.
export function errorProgressMessage(e: any): ProgressMessage {
  if (e && e.response !== undefined) {
    return { message: e.response.data.msg, timeout: 20000, color: 'red', actions: [{ icon: 'close' }] };
  }
  return { message: 'Connection Error', timeout: 1000, color: 'red', actions: [{ icon: 'close' }] };
}

export function successProgressMessage(message: string): ProgressMessage {
  return { message, timeout: 20000, color: 'green', actions: [{ icon: 'close' }] };
}
