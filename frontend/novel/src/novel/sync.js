/**
 * Server sync for the /novel/ run.
 *
 * localStorage remains the offline fallback and the source of truth when signed
 * out. When a session exists, the server row is the merge target:
 *   - no server row  -> push the local run (if any)
 *   - server newer   -> load the server run (client does not push it back)
 *   - local newer    -> push the local run
 *   - equal          -> nothing to do
 *
 * The run's own updatedAt is the clock; the server also returns its row
 * timestamp so equal-clock edits can be detected as conflicts by the caller.
 */

export const RUN_ENDPOINT = '/api/novel/run';

async function request(fetchImpl, url, options = {}) {
  const response = await fetchImpl(url, {
    credentials: 'same-origin',
    ...options
  });

  if (response.status === 401) return { signedOut: true };
  if (!response.ok) {
    throw Object.assign(
      new Error(`${options.method || 'GET'} ${url} failed: ${response.status}`),
      { status: response.status }
    );
  }
  return response.json();
}

export async function fetchServerRun(fetchImpl = fetch) {
  const payload = await request(fetchImpl, RUN_ENDPOINT, {
    headers: { Accept: 'application/json' }
  });
  if (payload.signedOut) return { signedOut: true };
  return { run: payload.run || null, updatedAt: payload.updatedAt || null };
}

export async function pushServerRun(run, fetchImpl = fetch) {
  const payload = await request(fetchImpl, RUN_ENDPOINT, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ run })
  });
  if (payload.signedOut) return { signedOut: true };
  return {
    run: payload.run,
    updatedAt: payload.updatedAt,
    conflict: Boolean(payload.conflict)
  };
}

export function resolveRun({ localRun, localSavedAt, serverRun, serverUpdatedAt }) {
  if (!serverRun) {
    return { run: localRun, action: localRun ? 'local-only' : 'empty' };
  }
  if (!localRun) return { run: serverRun, action: 'server-only' };

  const localTime = Date.parse(localSavedAt || localRun.updatedAt || 0);
  const serverTime = Date.parse(serverUpdatedAt || serverRun.updatedAt || 0);

  if (serverTime > localTime) return { run: serverRun, action: 'server-newer' };
  if (localTime > serverTime) return { run: localRun, action: 'local-newer' };
  return { run: localRun, action: 'in-sync' };
}