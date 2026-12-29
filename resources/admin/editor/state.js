/**
 * One flipbook being edited. Changes show at once, are saved a moment later, and can be undone.
 */
import { signal } from '@preact/signals';
import { api } from '../lib/api.js';
import { boot, follow, forget, has, say } from '../lib/store.js';

const TRACKED = ['settings', 'hotspots', 'outline'];
const clone = (x) => JSON.parse(JSON.stringify(x));
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');

export class Book {
  constructor(id) {
    this.id = id; this.data = signal(null); this.error = signal(null); this.state = signal('saved'); this.bad = signal({}); this.page = signal(1); this.sel = signal(null);
    this.todo = {}; this.past = []; this.future = []; this.canUndo = signal(false); this.canRedo = signal(false); this.stamp = 0;
    this.leave = (e) => { if (this.state.value !== 'saved') { e.preventDefault(); e.returnValue = ''; this.flush(); } };
    addEventListener('beforeunload', this.leave);
  }
  async load() { this.error.value = null; try { this.data.value = await api.get('books/' + this.id); } catch (e) { if (await follow(e)) return this.load(); this.error.value = e; } return undefined; }
  /** After an upload: new pages, but nothing that is still being edited. */
  async reload(all) { await this.flush(); try { const b = await api.get('books/' + this.id); if (all) this.fresh(b); else this.take(b); } catch (e) { say(e); } }
  close() { this.flush(); removeEventListener('beforeunload', this.leave); }

  /** Remember how things were. Changes made within a second of each other count as one step. */
  remember() {
    const now = Date.now(), d = this.data.value;
    if (now - this.stamp > 900) { this.past.push(Object.fromEntries(TRACKED.map((k) => [k, d[k]]))); if (this.past.length > 80) this.past.shift(); }
    this.stamp = now; this.future = []; this.canUndo.value = true; this.canRedo.value = false;
  }
  step(from, to) {
    const was = from.pop(); if (!was) return;
    const d = this.data.value; to.push(Object.fromEntries(TRACKED.map((k) => [k, d[k]])));
    const changed = Object.fromEntries(TRACKED.filter((k) => was[k] !== d[k]).map((k) => [k, was[k]]));
    this.data.value = { ...d, ...changed }; this.stamp = 0; this.canUndo.value = this.past.length > 0; this.canRedo.value = this.future.length > 0;
    if (this.sel.value && !this.data.value.hotspots.some((h) => h.id === this.sel.value)) this.sel.value = null;
    this.later(changed);
  }
  undo() { this.step(this.past, this.future); } redo() { this.step(this.future, this.past); }

  /** Change something now, save it shortly. */
  set(changes) {
    if (Object.keys(changes).some((k) => TRACKED.includes(k))) this.remember();
    this.data.value = { ...this.data.value, ...changes };
    const bad = { ...this.bad.value }; for (const k in changes) delete bad[k]; this.bad.value = bad;
    this.later(changes);
  }
  /** One setting by its path, such as background.color. */
  setting(path, value) {
    const s = clone(this.data.value.settings), keys = path.split('.'), last = keys.pop(); let o = s; for (const k of keys) o = o[k] ||= {};
    if (typeof value === 'object' && value && !Array.isArray(value)) o[last] = { ...o[last], ...value }; else o[last] = value;
    this.set({ settings: s });
  }
  settings(many) { const s = clone(this.data.value.settings); for (const [k, v] of Object.entries(many)) s[k] = typeof v === 'object' && v ? { ...s[k], ...v } : v; this.set({ settings: s }); }

  later(changes) { Object.assign(this.todo, changes); this.state.value = 'waiting'; clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 650); }
  /** Sends what is waiting, one request at a time. */
  async flush() {
    clearTimeout(this.timer);
    if (this.busy) return this.busy.then(() => this.flush());
    if (!Object.keys(this.todo).length) return undefined;
    const send = this.todo; this.todo = {}; this.state.value = 'saving';
    this.busy = this.send(send); try { await this.busy; } finally { this.busy = null; }
    return Object.keys(this.todo).length && this.state.value !== 'failed' ? this.flush() : undefined;
  }
  async send({ hotspots, ...rest }) {
    try {
      if (hotspots) await api.put(`books/${this.id}/hotspots`, { hotspots });
      if (Object.keys(rest).length) this.take(await api.patch('books/' + this.id, rest));
      forget('books'); if (this.state.value === 'saving') this.state.value = Object.keys(this.todo).length ? 'waiting' : 'saved';
    } catch (e) {
      if (e.field) { this.bad.value = { ...this.bad.value, [e.field]: e.message }; this.state.value = 'saved'; return; }
      this.todo = { ...(hotspots ? { hotspots } : {}), ...rest, ...this.todo };
      this.state.value = 'failed'; if (e.status && e.status !== 503) { this.todo = {}; this.state.value = 'saved'; say(e); this.load(); } else this.timer = setTimeout(() => this.flush(), 5000);
    }
  }
  /** The server's version, except for what has been changed here since. */
  take(b) {
    const d = this.data.value, keep = {}; for (const k of [...Object.keys(this.todo), ...TRACKED]) if (k in d) keep[k] = d[k];
    this.data.value = { ...b, ...keep };
  }
  /** For buttons: waits for the server and reports what it says. */
  async now(changes) { await this.flush(); const b = await api.patch('books/' + this.id, changes); this.take(b); forget('books'); forget('home'); return b; }
  fresh(b) { this.data.value = b; this.past = []; this.future = []; this.canUndo.value = this.canRedo.value = false; forget('books'); }

  hotspot(id, changes) { this.set({ hotspots: this.data.value.hotspots.map((h) => (h.id === id ? { ...h, ...changes, data: changes.data ? { ...h.data, ...changes.data } : h.data } : h)) }); }
  addHotspot(h) { const x = { id: newId(), page: this.page.value, style: 'area', label: '', color: '', animate: true, data: {}, ...h }; this.set({ hotspots: [...this.data.value.hotspots, x] }); this.sel.value = x.id; return x; }
  dropHotspot(id) { this.sel.value = null; this.set({ hotspots: this.data.value.hotspots.filter((h) => h.id !== id) }); }
}

/** What the reader's viewer gets, worked out the way the server does it. */
export function shown(b) {
  const { account } = boot.value, s = clone(b.settings), br = account.brand;
  s.accent ||= br.accent; s.controls.download = s.controls.download && has('download') && !!b.source; s.controls.embed = s.controls.embed && has('embed') && b.visibility !== 'password';
  s.enquiry.whatsapp = s.enquiry.whatsapp && !!br.whatsapp; s.enquiry.form = s.enquiry.form && has('leads');
  return { settings: s, title: b.title, outline: b.outline.filter((o) => o.title.trim()), hotspots: b.hotspots };
}
