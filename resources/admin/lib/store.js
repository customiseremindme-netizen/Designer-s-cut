/** What the whole panel shares: who is signed in, which workspace, which page. */
import { signal, computed } from '@preact/signals';
import { useState, useEffect, useCallback, useRef } from 'preact/hooks';
import { api, workspace, setWorkspace } from './api.js';

export const boot = signal(null);
export const path = signal(location.pathname.replace(/\/+$/, '') || '/admin');
export const notes = signal([]);

const RANK = { viewer: 1, editor: 2, admin: 3 };
export const can = (role) => (RANK[boot.value?.role] || 0) >= RANK[role];
export const has = (feature) => !!boot.value?.account.features.includes(feature);
export const staff = computed(() => ['staff', 'owner'].includes(boot.value?.user.platform));
export const owner = computed(() => boot.value?.user.platform === 'owner');
/** Looking after the studio's own space, as opposed to working inside a customer's. */
export const atHome = computed(() => boot.value?.account.kind === 'owner');

export async function loadBoot() { const b = await api.get('boot'); if (b.account.uid !== workspace.value) setWorkspace(b.account.uid); boot.value = b; return b; }
export const setAccount = (account) => { boot.value = { ...boot.value, account, workspaces: boot.value.workspaces.map((w) => (w.uid === account.uid ? { ...w, name: account.name, handle: account.handle, logo: account.brand.logo, accent: account.brand.accent } : w)) }; };
export const setCount = (k, n) => { boot.value = { ...boot.value, counts: { ...boot.value.counts, [k]: Math.max(0, n) } }; };
/** Some links lead into another workspace. Goes there when this person may, and says whether it did. */
export async function follow(e) { if (!e?.workspace || e.workspace === workspace.value) return false; setWorkspace(e.workspace); cache.clear(); await loadBoot(); return true; }
export async function openWorkspace(uid, to = '/admin') { setWorkspace(uid); cache.clear(); await loadBoot(); go(to); }

// ------------------------------------------------------------------ pages
let guard = null;
/** A page with unsaved work can ask before it is left. */
export const setGuard = (f) => { guard = f; };
export function go(to, replace = false) {
  if (guard && !guard()) return;
  const [p] = to.split(/[?#]/), next = p.replace(/\/+$/, '') || '/admin', part = location.hash;
  if (location.pathname + location.search + location.hash !== to) history[replace ? 'replaceState' : 'pushState'](null, '', to);
  // On the page that is already open, a link to a part of it only changes the end of the address.
  if (path.value === next && location.hash !== part) dispatchEvent(new HashChangeEvent('hashchange'));
  path.value = next; scrollTo(0, 0);
}
addEventListener('popstate', () => { path.value = location.pathname.replace(/\/+$/, '') || '/admin'; });
addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.hasAttribute('download')) return;
  const u = new URL(a.href, location.href);
  if (u.origin === location.origin && /^\/admin(\/|$)/.test(u.pathname) && !u.pathname.startsWith('/admin/preview')) { e.preventDefault(); go(u.pathname + u.search + u.hash); }
});

// ------------------------------------------------------------------ short messages
let id = 0;
export function say(text, { bad = false, action = null, ms } = {}) {
  const n = { id: ++id, text: text instanceof Error ? text.message : text, bad: bad || text instanceof Error, action };
  notes.value = [...notes.value.filter((x) => x.text !== n.text), n].slice(-3);
  setTimeout(() => hush(n.id), ms || (n.bad ? 7000 : action ? 8000 : 2600));
}
export const hush = (n) => { notes.value = notes.value.filter((x) => x.id !== n); };

// ------------------------------------------------------------------ loading
const cache = new Map();
export const forget = (part) => { for (const k of cache.keys()) if (k.includes(part)) cache.delete(k); };
/** Shows what was there last time at once, and brings it up to date behind it. */
export function useLoad(key, load) {
  const k = workspace.value + '|' + key, [, draw] = useState(0), st = useRef({}), run = useRef(load); run.current = load;
  if (st.current.k !== k) st.current = { k, data: cache.get(k) ?? null, error: null, busy: true };
  const get = useCallback(async () => {
    const mine = st.current; mine.busy = true;
    try { const d = await run.current(); cache.set(k, d); mine.data = d; mine.error = null; } catch (e) { if (await follow(e)) return; mine.error = e; if (mine.data) say(e); }
    mine.busy = false; if (st.current === mine) draw((n) => n + 1);
  }, [k]);
  useEffect(() => { get(); }, [k]);
  const set = useCallback((d) => { const v = typeof d === 'function' ? d(st.current.data) : d; cache.set(k, v); st.current.data = v; draw((n) => n + 1); }, [k]);
  return { data: st.current.data, error: st.current.data ? null : st.current.error, busy: st.current.busy, reload: get, set };
}
/** Runs one thing at a time and shows what went wrong. */
export function useBusy() {
  const [busy, set] = useState(''), live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  const run = async (name, f) => { if (busy) return; set(name); try { return await f(); } catch (e) { say(e); } finally { if (live.current) set(''); } };
  return [busy, run];
}
export function useTitle(t) { useEffect(() => { document.title = t ? `${t}, ${boot.value?.site.name || ''}` : boot.value?.site.name || ''; }, [t]); }
export function useMedia(q) { const [m, set] = useState(() => matchMedia(q).matches); useEffect(() => { const l = matchMedia(q), f = () => set(l.matches); l.addEventListener('change', f); return () => l.removeEventListener('change', f); }, [q]); return m; }
