/**
 * Drawing and writing on the pages. Notes stay with the reader, go to the owner of the flipbook,
 * or are shared by everybody who opens it. Positions are fractions of the page.
 */
import { h, button } from './dom.js';
import { dialog } from './dialogs.js';
import { form, post } from './form.js';
import { UNIT, WIDTH, INKS, shape, reach, groups, thin } from '../../shared/notes.js';
import { read, write, readJson, newId } from '../store.js';
import { iPen, iHighlighter, iArrowUpRight, iCircle, iChatCenteredText, iEraser, iArrowUUpLeft, iNotepad, iEye, iEyeSlash, iTrash, iPlus, iCheck, iCaretLeft, iCaretRight, iX } from '../../shared/icons.js';

const ICON = { pen: iPen, marker: iHighlighter, arrow: iArrowUpRight, circle: iCircle, text: iChatCenteredText, eraser: iEraser };
const NAME = { pen: 'pen', marker: 'marker', arrow: 'arrow', circle: 'circle', text: 'comment', eraser: 'eraser' };
const svg = (tag, at, up) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in at) n.setAttribute(k, at[k]); up?.append(n); return n; };
const now = () => Math.round(Date.now() / 1000);

export class Notes {
  constructor(app) {
    this.app = app; this.items = []; this.gone = []; this.past = [];
    this.ink = { pen: INKS[0], marker: INKS[1], arrow: INKS[0], circle: INKS[0], text: INKS[0] };
    this.key = app.data.preview ? '' : 'fv-notes-' + app.book.id;
    const was = this.key && readJson(this.key), n = app.book.pages.length;
    if (was?.items) { this.items = was.items.filter((x) => x && x.page >= 1 && x.page <= n && Array.isArray(x.pts)); this.gone = was.gone || []; }
    this.name = this.key ? read('fv-name') || '' : '';
    if (this.url && (this.shared || this.items.some((x) => !x.local) || this.gone.length)) this.later(1200);
    addEventListener('online', () => this.later(300), { signal: app.off.signal });
    app.off.signal.addEventListener('abort', () => { clearTimeout(this.timer); clearInterval(this.poll); });
  }

  get cfg() { return this.app.settings.notes || {}; }
  get mode() { return this.cfg.mode || 'off'; }
  get shared() { return this.mode === 'shared'; }
  /** Where notes go. Empty when they stay with the reader. */
  get url() { return ['studio', 'shared'].includes(this.mode) ? this.app.data.api?.notes || '' : ''; }
  get tools() { const c = this.cfg; return [c.pen !== false && 'pen', c.marker !== false && 'marker', c.shapes !== false && 'arrow', c.shapes !== false && 'circle', c.text !== false && 'text'].filter(Boolean); }
  /** The stage asks this before it turns a page. */
  get active() { return !!this.on && !!this.tool; }

  // ------------------------------------------------------------------ keeping and sending

  save() { if (this.key) { const own = this.items.filter((n) => n.mine); write(this.key, own.length || this.gone.length ? JSON.stringify({ items: own, gone: this.gone }) : null); } }
  later(ms = 900) { if (this.url) { clearTimeout(this.timer); this.timer = setTimeout(() => this.sync(), ms); } }

  async sync() {
    const { app, url } = this;
    if (!url) return;
    if (this.busy) { this.again = true; return; }
    this.busy = true; this.again = false;
    const open = () => this.items.filter((n) => n.mine && !n.sent && !n.local), add = open().slice(0, 200), drop = this.gone.slice(0, 400);
    if (!this.reader) { this.reader = read('fv-reader') || newId(24); write('fv-reader', this.reader); }
    try {
      const r = await post(url, { book: app.book.id, reader: this.reader, name: this.name, add: add.map(({ id, page, kind, color, pts, text }) => ({ id, page, kind, color, pts, text })), drop });
      this.gone = this.gone.filter((x) => !drop.includes(x));
      // Their list, plus what was drawn or changed while it was on its way, without what was erased.
      const mine = this.items.filter((n) => n.mine && (n.local || (!n.sent && !add.includes(n)))), skip = new Set([...this.gone, ...mine.map((n) => n.id)]);
      this.items = [...r.items.filter((n) => !skip.has(n.id)).map((n) => ({ ...n, sent: true })), ...mine];
      this.save(); this.paint();
      if (open().length) this.later(200);
    } catch (e) {
      if (e.known && e.status === 422) app.toast(e.message, 4200); else if (e.status !== 404 && e.status !== 403) this.later(20000);
    }
    this.busy = false;
    if (this.again) this.later(100);
  }

  put(n) { this.items.push(n); this.past.push({ add: n.id }); this.changed(); }
  drop(list) {
    list = list.filter((n) => n.mine);
    if (!list.length) return;
    this.items = this.items.filter((n) => !list.includes(n));
    this.gone.push(...list.filter((n) => n.sent).map((n) => n.id));
    this.past.push({ drop: list }); this.changed();
  }
  undo() {
    const last = this.past.pop();
    if (!last) return;
    if (last.add) { const n = this.items.find((x) => x.id === last.add); if (n) { this.drop([n]); this.past.pop(); } } else {
      const back = last.drop.map((n) => ({ ...n, sent: false, id: this.gone.includes(n.id) ? n.id : newId() }));
      this.gone = this.gone.filter((x) => !back.some((n) => n.id === x)); this.items.push(...back);
    }
    this.changed();
  }
  changed() { this.save(); this.later(); this.paint(); }

  // ------------------------------------------------------------------ on the page

  paint() {
    this.app.views.each((v) => this.draw(v));
    if (this.undoBtn) this.undoBtn.disabled = !this.past.length;
    if (this.count) { const n = this.items.length; this.count.textContent = n; this.count.hidden = !n; }
    this.app.panels.refreshNotes();
  }

  draw(v) {
    v.layer.querySelectorAll('.fv-ink,.fv-pin').forEach((n) => n.remove());
    if (this.mode === 'off' && !this.app.data.preview) return;
    if (this.hidden) return;
    const { ratio } = this.app.book, list = this.items.filter((n) => n.page === v.n), lines = list.filter((n) => n.kind !== 'text');
    if (lines.length) { const s = this.sheet(v); for (const n of lines) s.append(this.line(n, ratio)); }
    list.filter((n) => n.kind === 'text').forEach((n, i) => {
      const label = (n.name ? n.name + ': ' : '') + n.text;
      v.layer.append(h('button.fv-pin' + (n.done ? '.is-done' : '') + (this.flash === n.id ? '.is-flash' : ''), { type: 'button', 'data-note': n.id, 'aria-label': `${this.app.t('comment')} ${i + 1}. ${label.slice(0, 200)}`, style: { left: n.pts[0] * 100 + '%', top: n.pts[1] * 100 + '%', '--pin': n.color }, html: n.done ? iCheck : '', onclick: (e) => { e.stopPropagation(); this.card(n); } }, n.done ? '' : h('b', { text: i + 1 })));
    });
  }
  sheet(v) { return v.layer.querySelector('.fv-ink') || v.layer.appendChild(svg('svg', { class: 'fv-ink', viewBox: `0 0 ${UNIT} ${UNIT / this.app.book.ratio}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' })); }
  /** A stroke, with a thin white edge so red still shows on a red page. */
  line(n, ratio) {
    const d = shape(n, ratio), g = svg('g', { class: 'is-' + n.kind + (n.done ? ' is-done' : '') + (this.flash && this.flashing?.includes(n.id) ? ' is-flash' : ''), 'data-note': n.id });
    if (n.kind !== 'marker') svg('path', { d, stroke: '#fff', 'stroke-width': WIDTH[n.kind] + 3.5, 'stroke-opacity': 0.75 }, g);
    svg('path', { d, stroke: n.color, 'stroke-width': WIDTH[n.kind] }, g);
    return g;
  }

  /** The page under a finger, and where on it. */
  under(e) {
    const el = (e.target.closest?.('.fb-page') || document.elementsFromPoint(e.clientX, e.clientY).find((n) => n.classList?.contains('fb-page')));
    if (!el?.classList.contains('is-live') || !this.app.root.contains(el)) return null;
    return { page: +el.dataset.n, v: this.app.views.get(+el.dataset.n), rect: el.getBoundingClientRect() };
  }
  spot({ rect: r }, e) { const c = (v) => Math.round(Math.max(0, Math.min(1, v)) * 1e4) / 1e4; return [c((e.clientX - r.left) / r.width), c((e.clientY - r.top) / r.height)]; }

  down(e) {
    const at = this.under(e);
    if (!at) return false;
    this.closeCard();
    const p = this.spot(at, e), { tool } = this;
    this.now = { ...at, tool, p };
    if (tool === 'eraser') { this.now.out = []; this.rub(e); } else if (tool !== 'text') {
      const n = this.now.note = { id: newId(), page: at.page, kind: tool, color: this.ink[tool], pts: tool === 'arrow' || tool === 'circle' ? [...p, ...p] : p, mine: true, at: now(), ...(this.url ? {} : { local: true }) };
      if (this.hidden) this.show(true);
      this.now.path = this.line(n, this.app.book.ratio); this.sheet(at.v).append(this.now.path);
    }
    return true;
  }
  move(e) {
    const o = this.now;
    if (!o) return;
    if (o.tool === 'eraser') return this.rub(e);
    if (!o.note) return;
    const { pts } = o.note;
    if (o.tool === 'arrow' || o.tool === 'circle') { const p = this.spot(o, e); pts[2] = p[0]; pts[3] = p[1]; } else {
      const more = e.getCoalescedEvents?.() || []; // everything the pen reported since the last frame
      for (const x of more.length ? more : [e]) { const p = this.spot(o, x), k = pts.length; if (Math.hypot(p[0] - pts[k - 2], (p[1] - pts[k - 1]) / this.app.book.ratio) > 0.0012) pts.push(...p); }
    }
    const d = shape(o.note, this.app.book.ratio);
    for (const x of o.path.children) x.setAttribute('d', d);
  }
  up(e, cancelled) {
    const o = this.now, { ratio } = this.app.book; this.now = null;
    if (!o) return;
    if (o.tool === 'eraser') { if (o.out.length) this.drop(o.out); return; }
    if (cancelled) { o.path?.remove(); return; }
    if (o.tool === 'text') { this.card({ page: o.page, pts: o.p, fresh: true }); return; }
    const n = o.note, long = Math.hypot(n.pts[0] - n.pts[n.pts.length - 2], (n.pts[1] - n.pts[n.pts.length - 1]) / ratio);
    if ((n.kind === 'arrow' || n.kind === 'circle') && long < 0.012) { o.path.remove(); return; }
    if (n.kind === 'marker') {
      // A nearly level stroke becomes level, as if drawn along a line of text.
      const ys = n.pts.filter((_, i) => i % 2), xs = n.pts.filter((_, i) => i % 2 === 0), mid = ys.reduce((a, b) => a + b, 0) / ys.length, x0 = Math.min(...xs), x1 = Math.max(...xs);
      if (x1 - x0 > 0.05 && Math.max(...ys.map((y) => Math.abs(y - mid))) / ratio < 0.011) n.pts = [x0, mid, x1, mid].map((v) => Math.round(v * 1e4) / 1e4);
    }
    if (n.pts.length > 4) n.pts = thin(n.pts, ratio);
    this.put(n);
  }
  cancel() { this.up(null, true); }
  rub(e) {
    const o = this.now, [x, y] = this.spot(o, e), { ratio } = this.app.book, near = 14 / o.rect.width * UNIT;
    for (const n of this.items) if (n.mine && n.page === o.page && !o.out.includes(n) && reach(n, x, y, ratio) < near) { o.out.push(n); o.v.layer.querySelector(`[data-note="${n.id}"]`)?.classList.add('is-out'); }
  }

  // ------------------------------------------------------------------ one comment

  closeCard() { if (this.open) { this.open.remove(); this.open = null; } }
  card(n, editing = !!n.fresh) {
    const { app } = this, t = app.t;
    this.closeCard();
    const box = this.open = h('div.fv-card', { role: 'dialog', 'aria-label': t('comment') });
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); this.closeCard(); app.stage.root.focus({ preventScroll: true }); } });
    if (editing) {
      const field = h('textarea', { rows: 3, maxlength: 1000, 'aria-label': t('yourNote'), placeholder: t('yourNote') }); field.value = n.text || '';
      const keep = () => {
        const text = field.value.trim();
        if (!text) return field.focus();
        this.closeCard(); if (this.hidden) this.show(true);
        if (n.fresh) this.put({ id: newId(), page: n.page, kind: 'text', color: this.ink.text, pts: n.pts, text, mine: true, name: this.name, at: now(), ...(this.url ? {} : { local: true }) });
        else { this.items = this.items.map((x) => (x.id === n.id ? { ...x, text, sent: false } : x)); this.changed(); }
        app.stage.root.focus({ preventScroll: true });
      };
      field.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) keep(); });
      box.append(field, h('div.fv-card-foot', {}, h('button.fv-cta', { type: 'button', onclick: keep }, t('saveNote')), h('button.fv-link', { type: 'button', onclick: () => this.closeCard() }, t('cancel'))));
    } else {
      const when = this.when(n.at);
      box.append(button('fv-x', iX, t('close'), () => this.closeCard(), { 'data-tip': null }), h('p.fv-card-text', { text: n.text, dir: 'auto' }), h('p.fv-card-by', {}, n.done ? h('i', { html: iCheck }) : '', [n.done ? t('done') : '', n.name, when].filter(Boolean).join(' · ')));
      if (n.mine) box.append(h('div.fv-card-foot', {}, h('button.fv-link', { type: 'button', onclick: () => this.card(n, true) }, t('edit')), h('button.fv-link', { type: 'button', onclick: () => { this.closeCard(); this.drop([n]); } }, t('remove'))));
    }
    app.root.append(box); this.place(n);
    if (editing) box.querySelector('textarea').focus({ preventScroll: true }); else box.querySelector('button').focus({ preventScroll: true });
  }
  /** Beside its spot. On phones at the top, clear of the keyboard. */
  place(n) {
    const { app, open: b } = this, el = app.views.get(n.page).el;
    if (b && app.small) b.classList.toggle('is-low', n.pts[1] < 0.42 && !b.querySelector('textarea'));
    if (!b || app.small || !el.isConnected) return;
    const r = el.getBoundingClientRect(), o = app.root.getBoundingClientRect(), x = r.left - o.left + r.width * n.pts[0], y = r.top - o.top + r.height * n.pts[1], w = b.offsetWidth, hh = b.offsetHeight;
    b.style.left = Math.max(12, Math.min(o.width - w - 12, x + 24 + w < o.width - 12 ? x + 24 : x - w - 24)) + 'px';
    b.style.top = Math.max(12, Math.min(o.height - hh - 12, y - 20)) + 'px';
  }
  when(at) { try { return new Intl.DateTimeFormat(this.app.data.lang || 'en', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(at * 1000)); } catch { return ''; } }

  // ------------------------------------------------------------------ the drawing tools

  toggle() { if (this.on) this.stop(); else this.start(); }
  start() {
    const { app } = this, t = app.t;
    if (this.on || this.mode === 'off') return;
    if (this.url && !this.name) {
      // Say where notes go before the first one is made.
      dialog(app, 'is-gate', (close) => h('div', {}, h('h2', { text: t('notes') }), h('p', { text: this.about() }), form(app, [{ key: 'name', label: t('yourName'), required: true }], { submit: t('start'), onsubmit: async (v) => { this.name = v.name.slice(0, 80); if (this.key) write('fv-name', this.name); close(); this.start(); } })), { label: t('notes') });
      return;
    }
    app.words.toggle(false); app.play(false); app.root.classList.remove('is-bare');
    this.on = true; this.tool = this.tool || this.tools[0] || 'pen'; this.past = [];
    if (this.hidden) this.show(true);
    app.root.classList.add('is-noting'); this.build(); app.measure(true);
    if (this.url) { this.sync(); this.poll = setInterval(() => { if (!document.hidden && !this.now && !this.open && this.shared) this.sync(); }, 20000); }
  }
  stop() {
    const { app } = this;
    if (!this.on) return;
    this.on = false; clearInterval(this.poll); this.closeCard(); this.undoBtn = this.count = null;
    app.root.classList.remove('is-noting', 'is-drawing'); app.stage.touch();
    if (app.panels.name === 'notes') app.panels.close();
    app.buildChrome(); app.measure(true); app.ruler?.draw(); app.changed(true);
    this.later(100);
  }
  pick(tool) { this.tool = this.tool === tool ? '' : tool; this.closeCard(); this.mark(); }
  mark() {
    const { app, bar, tool } = this;
    app.root.classList.toggle('is-drawing', this.active); app.root.dataset.tool = tool || ''; app.stage.touch();
    for (const b of bar.querySelectorAll('[data-pick]')) b.setAttribute('aria-pressed', String(b.dataset.pick === tool));
    const ink = this.ink[tool];
    this.inks.hidden = !ink;
    for (const b of this.inks.children) b.setAttribute('aria-checked', String(b.dataset.ink === ink));
  }
  /** Puts the tools where the page ruler is. The toolbar gives way to undo, the list, and Done. */
  build() {
    const { app } = this, t = app.t;
    this.inks = h('div.fv-inks', { role: 'radiogroup', 'aria-label': t('colour', { n: '' }).trim() }, INKS.map((c, i) => h('button', { type: 'button', role: 'radio', 'data-ink': c, 'aria-label': t('colour', { n: i + 1 }), style: { '--ink-now': c }, onclick: () => { this.ink[this.tool] = c; this.mark(); } })));
    const turn = (d, icon, label) => button('fv-btn', icon, label, () => app.turn(d)), rtl = app.dir < 0;
    this.bar = h('div.fv-notebar', { role: 'toolbar', 'aria-label': t('notes') }, app.back ? '' : turn(rtl ? 1 : -1, iCaretLeft, rtl ? t('next') : t('prev')),
      h('div.fv-picks', {}, [...this.tools, 'eraser'].map((k) => button('fv-btn', ICON[k], t(NAME[k]), () => this.pick(k), { 'data-pick': k }))), this.inks, app.back ? '' : turn(rtl ? -1 : 1, iCaretRight, rtl ? t('prev') : t('next')));
    const mid = app.chrome.querySelector('.fv-dock:not(.is-bar) .fv-mid'), solid = app.chrome.querySelector('.fv-dock.is-bar');
    if (app.ruler) app.ruler.el.replaceWith(this.bar); else if (mid) mid.append(this.bar); else if (solid) solid.prepend(this.bar); else app.chrome.append(this.bar);
    app.ruler = null;
    this.undoBtn = button('fv-btn', iArrowUUpLeft, t('undo'), () => this.undo());
    const list = button('fv-btn', iNotepad, t('notes'), () => app.open('notes'), { 'data-tool': 'notes', 'data-panel': 'notes', 'aria-pressed': String(app.panels.name === 'notes') });
    list.append(this.count = h('span.fv-badge'));
    const set = h('div.fv-tools.is-done', {}, this.undoBtn, list, h('button.fv-cta', { type: 'button', onclick: () => this.stop() }, t('done')));
    if (app.toolset) { app.toolset.after(set); app.toolset.remove(); app.toolset = null; } else app.chrome.append(set);
    this.mark(); this.paint();
  }

  // ------------------------------------------------------------------ the list

  about() { const { t, brand } = this.app; return this.app.data.preview && this.mode !== 'private' ? '' : t({ studio: 'notesStudio', shared: 'notesShared' }[this.url ? this.mode : ''] || 'notesPrivate', { brand: brand.name || '' }); }
  show(on) { this.hidden = !on; this.paint(); }
  /** Go to a note and let it blink once. */
  find(g) {
    const { app } = this;
    if (this.hidden) this.show(true);
    this.flash = g.id; this.flashing = g.items.map((n) => n.id);
    if (app.small) app.panels.close();
    const there = app.pages.includes(g.page), blink = () => { app.views.each((v) => this.draw(v)); if (g.kind === 'text' && !app.data.preview) this.card(g.items[0]); clearTimeout(this.flashOff); this.flashOff = setTimeout(() => { this.flash = null; }, 1600); };
    if (there) blink(); else { this.arrive = blink; app.goTo(g.page); }
  }
  settled() { if (this.arrive) { const f = this.arrive; this.arrive = null; f(); } }

  panel() {
    const { app } = this, t = app.t, list = groups(this.items), box = h('div.fv-notes', {}, h('p.fv-note', { text: this.about() }));
    const write_ = this.tools.includes('text') ? h('button.fv-link', { type: 'button', onclick: () => { if (app.small) app.panels.close(); this.card({ page: app.pages[0], pts: [0.9, 0.08], fresh: true }); } }, h('i', { html: iPlus }), t('writeNote')) : '';
    const eye = this.items.length ? h('button.fv-link', { type: 'button', onclick: () => this.show(this.hidden) }, h('i', { html: this.hidden ? iEye : iEyeSlash }), this.hidden ? t('showNotes') : t('hideNotes')) : '';
    box.append(h('div.fv-notes-acts', {}, write_, eye));
    if (!list.length) box.append(h('p.fv-note', { text: t('noNotes') }));
    let page = 0, ul = null;
    for (const g of list) {
      if (g.page !== page) { page = g.page; box.append(h('h3', { text: t('page', { n: page }) }), ul = h('ul')); }
      const n = g.items[0], what = g.kind === 'text' ? n.text : g.items.length > 1 && g.kind === 'pen' ? t('drawing') : t(NAME[g.kind]);
      ul.append(h('li' + (g.done ? '.is-done' : ''), {}, h('button.fv-noterow', { type: 'button', onclick: () => this.find(g) }, h('i', { style: { '--pin': n.color }, html: g.done ? iCheck : ICON[g.kind] }), h('span', {}, h('b', { text: what, dir: 'auto' }), h('small', { text: [g.done ? t('done') : '', this.url ? n.name : '', this.when(g.at)].filter(Boolean).join(' · ') }))),
        g.mine ? button('fv-x', iTrash, t('remove'), () => this.drop(g.items), { 'data-tip': null }) : ''));
    }
    return box;
  }

  // ------------------------------------------------------------------ in the editor

  /** Notes the editor wants to show on the pages. */
  set(list) { this.items = list.map((n) => ({ ...n, mine: false })); this.paint(); }
}
