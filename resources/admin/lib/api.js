/** Calls to the server. Every answer is JSON; failures arrive as ApiError with a sentence people can read. */
import { signal } from '@preact/signals';

const root = document.getElementById('app');
let csrf = root.dataset.csrf;

const saved = () => { try { return sessionStorage.getItem('ws') || ''; } catch { return ''; } };
/** The workspace every call is about. Kept per tab, so two customers can be open side by side. */
export const workspace = signal(saved());
export function setWorkspace(uid) { workspace.value = uid; try { sessionStorage.setItem('ws', uid); } catch { /* storage blocked */ } }

export class ApiError extends Error {
  constructor(status, body = {}) { super(body.error || (status ? 'That did not work. Try again.' : 'No connection. Check your internet and try again.')); this.status = status; this.field = body.field; this.limit = body.limit; this.feature = body.feature; this.workspace = body.workspace; }
}

async function freshToken() {
  const html = await (await fetch('/admin', { credentials: 'same-origin' })).text(), m = html.match(/data-csrf="([^"]+)"/);
  if (!m) return location.reload();
  csrf = m[1];
}

export async function request(method, path, { body, form, raw, query, signal: abort, ws } = {}, again = true) {
  const q = query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '')) : '';
  const headers = { Accept: 'application/json' };
  if (ws || workspace.value) headers['X-Workspace'] = ws || workspace.value;
  if (method !== 'GET') headers['X-CSRF'] = csrf;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (raw) headers['Content-Type'] = 'application/octet-stream';
  let res;
  try { res = await fetch('/api/' + path + q, { method, headers, body: form || raw || (body === undefined ? undefined : JSON.stringify(body)), credentials: 'same-origin', signal: abort }); } catch (e) { if (e.name === 'AbortError') throw e; throw new ApiError(0); }
  const json = await res.json().catch(() => null);
  if (res.ok && json) return json;
  if (res.status === 419 && again) { await freshToken(); return request(method, path, { body, form, raw, query, signal: abort, ws }, false); }
  if (res.status === 401) { location.href = '/login?next=' + encodeURIComponent(location.pathname + location.hash); return new Promise(() => {}); }
  throw new ApiError(res.status, json || {});
}

export const api = {
  get: (path, query) => request('GET', path, { query }),
  post: (path, body = {}) => request('POST', path, { body }),
  patch: (path, body) => request('PATCH', path, { body }),
  put: (path, body) => request('PUT', path, { body }),
  del: (path, body) => request('DELETE', path, { body }),
  form: (path, form, abort) => request('POST', path, { form, signal: abort }),
  raw: (path, raw, query, abort) => request('POST', path, { raw, query, signal: abort })
};

/** Files go through a plain link, so the browser shows its own download progress. */
export async function download(path, query) {
  await request('GET', 'account');   // makes this tab's workspace the one the session uses
  const a = document.createElement('a'); a.href = '/api/' + path + (query ? '?' + new URLSearchParams(query) : ''); a.download = ''; document.body.append(a); a.click(); a.remove();
}
