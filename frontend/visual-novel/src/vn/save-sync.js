/**
 * Optional server sync for authenticated readers.
 *
 * The existing app uses same-origin session cookies, so requests use
 * credentials: 'same-origin'. A 401/403 means fall back to localStorage. A
 * network failure marks sync unavailable but never blocks the local run.
 */

export const VN_STATE_ENDPOINT = '/api/visual-novel/state';
export const VN_CHOICE_ENDPOINT = '/api/visual-novel/choice';
export const VN_RESTART_ENDPOINT = '/api/visual-novel/restart';

export function extractBackendRun(data) {
  if (!data || typeof data !== 'object') return null;
  const run = data.run;
  if (run && typeof run === 'object') return run;
  if (data.currentScene) return data;
  return null;
}

export class SaveSync {
  constructor(options = {}) {
    this.fetchImpl = options.fetchImpl || ((path, options) => fetch(path, options));
    this.mode = 'unknown';
    this.lastError = null;
    this.endpoints = options.endpoints || {
      state: VN_STATE_ENDPOINT,
      choice: VN_CHOICE_ENDPOINT,
      restart: VN_RESTART_ENDPOINT
    };
  }

  async request(path, options = {}) {
    let response;
    try {
      response = await this.fetchImpl(path, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json', ...(options.headers || {}) },
        ...options
      });
    } catch (error) {
      this.lastError = error;
      return { ok: false, status: 0, data: null, networkError: error };
    }
    const isJson = (response.headers.get('content-type') || '').includes('application/json');
    let data = null;
    if (isJson) {
      try {
        data = await response.json();
      } catch {
        data = null;
      }
    }
    return { ok: response.ok, status: response.status, data, networkError: null };
  }

  async checkAuth() {
    const result = await this.request(this.endpoints.state);
    if (result.ok && result.data) {
      this.mode = 'authenticated';
      return { authenticated: true, data: result.data, error: null };
    }
    if (result.status === 401 || result.status === 403) {
      this.mode = 'local';
      this.lastError = 'Authentication required.';
      return { authenticated: false, data: null, error: 'Authentication required.' };
    }
    this.mode = 'unavailable';
    this.lastError = result.networkError
      ? (result.networkError.message || 'Network error')
      : `Content/run request failed with ${result.status}`.trim();
    return { authenticated: false, data: null, error: this.lastError, unavailable: result.status !== 401 && result.status !== 403 };
  }

  async postChoice(run, choice, voteOption, sourceSceneId) {
    const body = {
      sceneId: sourceSceneId || run.currentSceneId || run.path?.[run.path.length - 1]?.sceneId || null,
      choiceId: choice?.id,
      voteOption: voteOption ?? choice?.voteOption ?? null
    };
    if (body.choiceId === undefined || body.choiceId === null) {
      return { ok: false, status: 0, data: null, error: 'Missing choice id.' };
    }
    const result = await this.request(this.endpoints.choice, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (result.ok) {
      this.mode = 'authenticated';
      this.lastError = null;
      return { ok: true, status: result.status, data: result.data };
    }
    if (result.status === 401 || result.status === 403) {
      this.mode = 'local';
      this.lastError = 'Authentication required.';
      return { ok: false, status: result.status, data: null, error: 'Authentication required.' };
    }
    if (result.status === 409) {
      return { ok: false, status: 409, data: result.data, error: 'The server run is out of sync.' };
    }
    this.lastError = result.data?.error || `Choice failed with ${result.status}`.trim();
    return { ok: false, status: result.status, data: result.data, error: this.lastError };
  }

  async restart() {
    const result = await this.request(this.endpoints.restart, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    });
    if (result.ok) {
      this.mode = 'authenticated';
      this.lastError = null;
      return { ok: true, status: result.status, data: result.data };
    }
    if (result.status === 401 || result.status === 403) {
      this.mode = 'local';
      this.lastError = 'Authentication required.';
      return { ok: false, status: result.status, data: null, error: 'Authentication required.' };
    }
    this.lastError = result.data?.error || `Restart failed with ${result.status}`.trim();
    return { ok: false, status: result.status, data: result.data, error: this.lastError };
  }
}