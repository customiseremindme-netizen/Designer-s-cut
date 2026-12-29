/**
 * Files on their way to becoming flipbooks. Jobs keep running while you move around the panel, one at a time,
 * and stay in the workspace they were started in.
 *
 *   waiting → reading → working → finishing → done        (or failed, stopped)
 */
import { signal } from '@preact/signals';
import { Converter, group, titleFrom } from './convert.js';
import { request, workspace, ApiError } from './api.js';
import { boot, say, forget, loadBoot, go } from './store.js';

export const jobs = signal([]);
export const asking = signal(null);          // the job that is waiting for a password
const LIVE = ['waiting', 'reading', 'working', 'finishing'];
export const active = (j) => LIVE.includes(j.state.value);
export const jobFor = (uid) => jobs.value.find((j) => j.uid.value === uid && j.state.value !== 'done');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const PIECE = 8388608;
let line = Promise.resolve();

class Job {
  /** how: new | replace | insert */
  constructor(files, { how = 'new', book = null, at = 0, title = '' } = {}) {
    this.files = files; this.how = how; this.book = book; this.at = at; this.ws = workspace.value; this.password = '';
    this.id = Math.random().toString(36).slice(2); this.name = files[0].name; this.many = files.length;
    this.title = signal(title || book?.title || titleFrom(files[0].name)); this.uid = signal(book?.uid || null);
    this.state = signal('waiting'); this.error = signal(null); this.info = signal(null); this.sheets = signal([]); this.sent = signal(0); this.original = signal(null); this.opts = signal({ trim: true, spreads: 'auto', wrap: false });
    this.round = 0;
  }

  req(method, path, o = {}) { return request(method, path, { ...o, ws: this.ws, signal: this.abort?.signal }); }

  /** Tries again when the connection drops or the server is busy; stops at once for anything a retry cannot fix. */
  async steady(method, path, o) {
    for (let n = 0; ; n++) {
      try { return await this.req(method, path, o); } catch (e) {
        if (e.name === 'AbortError' || !(e instanceof ApiError) || ![0, 429, 500, 502, 503, 504].includes(e.status) || n >= 6) throw e;
        await wait(Math.min(20000, 700 * 2 ** n) * (0.7 + Math.random() * 0.6));
      }
    }
  }

  async run() {
    if (this.state.value === 'stopped') return;
    const round = ++this.round; this.abort = new AbortController(); this.error.value = null; this.sent.value = 0; this.clear();
    try {
      this.state.value = 'reading';
      const c = this.c = new Converter(this.files, { ...this.opts.value, ratio: this.how === 'insert' ? this.book.ratio : 0, askPassword: (again) => this.askPassword(again) });
      c.password = this.password || undefined;
      const info = await c.open(); if (round !== this.round) return;
      this.password = c.password || ''; this.info.value = info;
      if (this.how === 'new' && !this.uid.value) this.title.value = info.title;
      const max = boot.value.account.uid === this.ws ? boot.value.account.limits.pages : null, total = info.pages + (this.how === 'insert' ? this.book.sheets.length : 0);
      if (max !== null && total > max) throw new ApiError(402, { error: `This plan allows ${max} pages in one flipbook. This one would have ${total}.`, limit: 'pages' });
      this.sheets.value = Array(info.pages).fill(null);
      if (!this.uid.value) { const b = await this.steady('POST', 'books', { body: { title: this.title.value, source: this.name } }); if (round !== this.round) return; this.uid.value = b.uid; forget('books'); if (this.open) go('/admin/books/' + b.uid); }
      this.state.value = 'working';
      const files = await this.pages(c, round); if (round !== this.round) return;
      this.state.value = 'finishing';
      const path = 'books/' + this.uid.value;
      if (this.how === 'insert') { const old = this.book.sheets.map((s) => s.file); await this.steady('POST', path + '/arrange', { body: { files: [...old.slice(0, this.at), ...files, ...old.slice(this.at)] } }); } else {
        const outline = await c.outline();
        await this.steady('POST', path + '/arrange', { body: { files, outline, trim: info.mm || undefined, tint: this.tint, source: this.name } });
      }
      if (round !== this.round) return;
      c.stop(); this.state.value = 'done'; forget('books'); forget('home');
      if (this.how !== 'insert' && info.kind === 'pdf') await this.keepOriginal(round);
      if (boot.value?.account.uid === this.ws) loadBoot().catch(() => {});
    } catch (e) {
      if (round !== this.round || this.state.value === 'stopped') return;
      this.c?.stop(); this.abort.abort();
      this.error.value = e; this.state.value = 'failed';
    }
  }

  async pages(c, round) {
    const files = [], flying = new Set(); let bad = null;
    await c.run(async (i, page) => {
      if (round !== this.round) return;
      const list = [...this.sheets.value]; list[i] = URL.createObjectURL(page.s); this.sheets.value = list; if (i === 0) this.tint = page.tint;
      const f = new FormData(), ext = page.m.type === 'image/webp' ? 'webp' : 'jpg';
      for (const s of ['m', 's', 'l']) if (page[s]) f.append(s, page[s], `${s}.${ext}`);
      f.append('meta', JSON.stringify({ text: page.text, links: page.links }));
      const p = this.steady('POST', `books/${this.uid.value}/pages`, { form: f }).then((r) => { files[i] = r.file; if (round === this.round) this.sent.value++; }, (e) => { bad ??= e; }).finally(() => flying.delete(p));
      flying.add(p);
      while (flying.size > 4 && !bad) await Promise.race(flying);
      if (bad) throw bad;
    });
    await Promise.all(flying);
    if (bad) throw bad;
    return files;
  }

  /** The PDF itself goes last, when the flipbook can already be read. */
  async keepOriginal(round) {
    const file = this.files[0], of = Math.max(1, Math.ceil(file.size / PIECE));
    try {
      if (file.size > boot.value.site.maxUpload * 1048576) throw new Error(`it is larger than ${boot.value.site.maxUpload} MB`);
      for (let i = 0; i < of; i++) {
        this.original.value = i / of;
        await this.steady('POST', `books/${this.uid.value}/source`, { raw: file.slice(i * PIECE, (i + 1) * PIECE), query: { i, of, done: 1 } });
        if (round !== this.round) return;
      }
      forget('books');
    } catch (e) { if (e.name !== 'AbortError') say(`The flipbook is ready. The original PDF was not stored: ${e.message.replace(/^./, (x) => x.toLowerCase())}`, { bad: true }); } finally { this.original.value = null; }
  }

  askPassword(again) { return new Promise((done) => { asking.value = { job: this, again, done: (v) => { asking.value = null; done(v); } }; }); }
  clear() { for (const u of this.sheets.value) if (u) URL.revokeObjectURL(u); this.sheets.value = []; }
  halt() { this.round++; this.c?.stop(); this.abort?.abort(); if (asking.value?.job === this) asking.value.done(null); }
  /** Start over with different cutting. Pages already sent are cleared away by the server later. */
  change(o) { this.opts.value = { ...this.opts.value, ...o }; this.halt(); this.again(); }
  again() { this.state.value = 'waiting'; line = line.then(() => this.run()); }
  async stop() {
    this.halt(); const made = this.how === 'new' && this.uid.value && this.state.value !== 'done'; this.state.value = 'stopped';
    if (made) { await request('DELETE', 'books/' + this.uid.value, { ws: this.ws }).catch(() => {}); forget('books'); forget('home'); loadBoot().catch(() => {}); }
    drop(this);
  }
}

export const drop = (j) => { jobs.value = jobs.value.filter((x) => x !== j); setTimeout(() => j.clear(), 1500); };

/** Takes dropped or chosen files. One new file opens its editor as soon as there is one. */
export function start(files, o = {}) {
  const { jobs: list, refused } = group(files);
  if (refused.length) say(refused.length === 1 ? `“${refused[0].name}” is not a PDF or a picture.` : `${refused.length} files are not PDFs or pictures, so they were left out.`, { bad: true });
  if (!list.length) return null;
  const { account } = boot.value;
  if (o.how !== 'replace' && o.how !== 'insert') {
    const left = account.limits.books === null ? Infinity : account.limits.books - account.usage.books - jobs.value.filter((j) => active(j) && j.how === 'new' && !j.uid.value).length;
    if (left < list.length) { say(left < 1 ? (account.limits.books ? `This plan has room for ${account.limits.books} flipbooks and all of them are used.` : 'Choose a plan to add flipbooks.') : `There is room for ${left} more on this plan, not ${list.length}.`, { bad: true, action: { text: 'See plans', run: () => go('/admin/billing') } }); return null; }
  }
  const made = (o.how ? list.slice(0, 1) : list).map((f) => new Job(f, o));
  if (made.length === 1 && !o.how) made[0].open = true;
  jobs.value = [...jobs.value, ...made];
  for (const j of made) line = line.then(() => j.run());
  return made[0];
}

addEventListener('beforeunload', (e) => { if (jobs.value.some((j) => active(j) || j.original.value !== null)) { e.preventDefault(); e.returnValue = ''; } });
