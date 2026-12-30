import { luminance, inkOn } from '../shared/color.js';
import './css/engine.css';
import './css/viewer.css';
import { ImageStore } from './engine/images.js';
import { PageViews } from './engine/page-view.js';
import { reducedMotion } from './engine/base.js';
import { clamp } from './engine/geometry.js';
import { Stage } from './stage.js';
import { Sound } from './sound.js';
import { Track } from './track.js';
import { translator } from './i18n.js';
import { h, button } from './ui/dom.js';
import { Ruler } from './ui/ruler.js';
import { Panels } from './ui/panels.js';
import { layer } from './ui/hotspots.js';
import { Gate, passwordScreen } from './ui/gate.js';
import { Notes } from './ui/notes.js';
import { Saved } from './saved.js';
import { Music } from './music.js';
import { Words } from './words.js';
import { read, write, readJson } from './store.js';
import * as I from '../shared/icons.js';

const CONTROLS = { title: true, search: true, contents: true, thumbs: true, zoom: true, share: true, download: false, print: true, fullscreen: true, sound: true, autoplay: true, arrows: true, ruler: true, embed: true, saved: true, copy: false };
const DEFAULTS = {
  effect: 'magazine', layout: 'auto', cover: true, direction: 'ltr', speed: 850, shading: 1, gloss: true, edges: true, corners: 0, peek: true, shadow: 1, hint: true,
  background: { type: 'color', color: '#e4e7e3' }, tone: 'auto', accent: '#0f4d3f', panel: 'light', toolbar: 'split',
  sound: { on: true, volume: 0.5 }, music: { src: '', volume: 0.35, loop: true, from: 1, to: 0 }, notes: { mode: 'off', pen: true, marker: true, shapes: true, text: true }, autoplay: { on: false, seconds: 6, loop: true }, wheel: 'turn', clickTurn: 'edges', maxZoom: 4, deepLink: true, enquiry: { enabled: true }
};
const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) && typeof o[k] === 'object' ? { ...o[k], ...v } : v; return o; };

export { luminance, inkOn };

export class Viewer {
  constructor(root, data) {
    this.root = root; this.data = data;
    this.book = data.book; this.brand = data.brand || {};
    this.embedded = !!data.embedded; // inside a frame on another page
    this.inline = !!data.inline;     // part of a longer page: leave its keys, scrolling and address alone
    this.off = new AbortController();
    this.reduced = reducedMotion();
    this.t = translator(data.strings);
    root.classList.add('fv'); root.classList.toggle('is-whole', !this.inline);
    root.lang = data.lang || 'en';
    this.setSettings(data.settings);
    this.paint();
    if (data.locked) passwordScreen(this, data.locked, (full) => { this.data = full; this.book = full.book; this.brand = full.brand; this.setSettings(full.settings); this.start(); });
    else this.start();
  }

  get dir() { return this.settings.direction === 'rtl' ? -1 : 1; }
  get paging() { return this.stage?.engine?.paging || (this.stage?.scrolls ? this.flat : null); }
  get pos() { return this.stage.engine.pos; }
  get pages() { return this.stage.engine?.visible || [this.book.start]; }
  get small() { return this.root.clientWidth < 720; }

  setSettings(s) {
    this.settings = merge(DEFAULTS, s);
    this.settings.controls = { ...CONTROLS, ...(s?.controls || {}) };
    this.settings.accent = this.settings.accent || this.brand.accent || DEFAULTS.accent;
  }

  /** Colours and background, before any page has loaded. */
  paint() {
    const s = this.settings, b = s.background, st = this.root.style;
    const base = b.type === 'gradient' && b.color2 ? luminance(b.color) * 0.5 + luminance(b.color2) * 0.5 : luminance(b.color);
    const tone = s.tone !== 'auto' ? s.tone : b.type === 'image' ? 'dark' : base > 0.36 ? 'light' : 'dark';
    this.root.dataset.tone = tone;
    this.root.dataset.panel = s.panel === 'auto' ? tone : s.panel;
    this.root.dataset.bar = s.toolbar;
    this.root.dir = ['ar', 'he', 'fa', 'ur'].includes(this.data.lang) ? 'rtl' : 'ltr';
    st.setProperty('--accent', s.accent); st.setProperty('--accent-ink', inkOn(s.accent));
    st.setProperty('--corner', (+s.corners || 0) + 'px'); st.setProperty('--book-shadow', s.shadow);
    this.bg ||= this.root.querySelector('.fv-bg') || this.root.insertBefore(h('div.fv-bg'), this.root.firstChild);
    const g = this.bg.style;
    this.bg.className = 'fv-bg' + (b.type === 'pattern' ? ' is-' + (b.pattern || 'mat') : '') + (b.fit === 'tile' ? ' is-tile' : '');
    g.backgroundColor = b.color || '#e4e7e3';
    g.backgroundImage = b.type === 'gradient' ? `linear-gradient(${b.angle ?? 160}deg, ${b.color}, ${b.color2 || b.color})` : b.type === 'image' && b.image ? `url("${b.image}")` : '';
    g.filter = b.type === 'image' && +b.blur ? `blur(${b.blur}px)` : ''; g.inset = b.type === 'image' && +b.blur ? `-${b.blur * 2}px` : '';
    this.bg.style.setProperty('--dim', b.type === 'image' ? (b.dim ?? 0.25) : 0);
  }

  start() {
    const { book } = this;
    book.outline = (book.outline || []).map((o, i) => ({ ...o, i }));
    this.index();
    const from = this.settings.deepLink !== false && location.hash.match(/page=(\d+)/) || location.search.match(/[?&]page=(\d+)/);
    book.start = clamp(from ? +from[1] : +this.settings.start || 1, 1, book.pages.length);
    this.images = new ImageStore(book);
    this.views = new PageViews({ book: { ...book, pageLabel: (n) => this.t('page', { n }) }, images: this.images, onLayer: (v) => { layer(this, v); this.drawMarks(v); this.readable(v); this.saved.draw(v); this.notes.draw(v); this.words.draw(v); } });
    this.sound = new Sound(); this.music = new Music(this);
    const heard = this.data.preview ? null : read('fv-sound'); if (heard !== null) this.choice = heard === '1';
    this.track = new Track(this, this.data.track);
    this.gate = new Gate(this, this.data.gate);
    this.enquiry = new Enquiry(this);
    this.saved = new Saved(this);

    this.stageEl = h('div.fb-stage', { tabindex: 0, role: 'region', 'aria-roledescription': 'flipbook', 'aria-label': book.title });
    this.live = h('div.fv-sr', { 'aria-live': 'polite' });
    this.toastEl = h('div.fv-toast', { role: 'status' });
    this.panels = new Panels(this);
    this.stage = new Stage(this.stageEl, { book, settings: this.settings, images: this.images, views: this.views, embedded: this.embedded });
    this.root.append(h('div.fv-stagebox', {}, this.stageEl), this.chrome = h('div.fv-chrome'), this.panels.el, this.toastEl, this.live);
    // Browsers may scroll a clipped box to reach what lies outside it, such as a closed panel. Undo that where they do.
    this.root.addEventListener('scroll', (e) => { if (e.target === this.root || e.target === this.stageEl) { e.target.scrollLeft = 0; e.target.scrollTop = 0; } }, { capture: true, signal: this.off.signal });
    this.words = new Words(this); this.notes = this.stage.pen = new Notes(this);
    this.flat = { mode: 'single', n: book.pages.length, get max() { return this.n - 1; }, posOf: (p) => p - 1, pages: (k) => [k + 1] };

    const s = this.stage;
    s.on('turn', (e) => { if (!e.drag) this.sound.play(e); else this.sound.play({ ...e, drag: true }); this.used = true; });
    s.on('change', () => this.changed());
    s.on('frame', (f) => { this.ruler?.move(f.turned); });
    s.on('settle', () => this.settled());
    s.on('zoom', (z) => this.zoomed(z));
    s.on('layout', () => this.clearHint());
    s.on('tap', () => this.root.classList.toggle('is-bare'));
    s.on('edge', (step) => { if (step > 0 && this.data.end) this.toast(this.data.end); });

    this.setSound();
    this.buildChrome();
    this.measure(false);
    s.setEffect(this.settings.effect);
    this.ruler?.draw();
    this.changed(true);
    this.keys(); this.watch(); this.reveal();
    if (!this.gate.check('start', 0)) this.root.classList.add('is-gated');
    if (this.settings.autoplay.on) this.play(true);
    this.post('ready', { pages: book.pages.length, ratio: book.ratio, spread: this.settings.layout !== 'single' && !/coverflow|cards|scroll/.test(this.settings.effect) });
  }

  index() {
    this.hotspots = new Map();
    for (const x of this.book.hotspots || []) { if (!this.hotspots.has(x.page)) this.hotspots.set(x.page, []); this.hotspots.get(x.page).push(x); }
    this.hasProducts = (this.book.hotspots || []).some((x) => x.type === 'product') && this.settings.enquiry?.enabled !== false;
  }

  /** Fade in once the first pages are ready. */
  async reveal() {
    const wait = Promise.all(this.pages.map((n) => this.images.load(n, 'm', true).catch(() => {})));
    const slow = setTimeout(() => this.root.classList.add('is-loading'), 350);
    await Promise.race([wait, new Promise((r) => setTimeout(r, 4000))]);
    clearTimeout(slow);
    this.root.classList.remove('is-loading'); this.root.classList.add('is-ready');
    if (this.settings.hint && !this.embedded && !this.inline && !this.reduced && this.pos === 0) this.hintTimer = setTimeout(() => { if (!this.used) this.hint(); }, 1400);
  }

  /** Lift the corner of the cover once, to show that it turns. */
  hint() {
    const s = this.stage, g = s.geometry, e = s.engine;
    if (!e.peek || !e.canTurn?.(1) || s.zoomed) return;
    this.hinting = true;
    e.peek(g.cx + (g.pageW / 2 - 8) * this.dir, g.cy + g.pageH * 0.44);
    setTimeout(() => this.clearHint(), 1100);
  }
  clearHint() { if (this.hinting) { this.hinting = false; this.stage.engine.dropPeek(); } }

  // ------------------------------------------------------------------ toolbar

  tools() {
    const c = this.settings.controls, t = this.t, on = (k) => c[k] !== false, many = this.book.pages.length > 1, saved = !!this.saved.among(this.pages);
    const list = [];
    const add = (id, icon, label, act, o = {}) => list.push({ id, icon, label, act, ...o });
    if (on('search') && this.data.text) add('search', I.iMagnifyingGlass, t('search'), () => this.open('search'), { panel: 'search' });
    if (this.hasProducts) add('list', I.iClipboardText, t('list'), () => this.open('list'), { panel: 'list' });
    if (on('contents') && this.book.outline.length) add('contents', I.iListDashes, t('contents'), () => this.open('contents'), { panel: 'contents' });
    if ((on('thumbs') || (this.saved.on && this.saved.pages.length)) && many) add('pages', I.iSquaresFour, on('thumbs') ? t('pages') : t('savedPages'), () => this.open('pages'), { panel: 'pages' });
    if (this.saved.on && many) add('save', saved ? I.fBookmarkSimple : I.iBookmarkSimple, saved ? t('unsave') : t('save'), () => this.saved.toggle(), { on: saved });
    if (this.notes.mode !== 'off') add('notes', I.iNotePencil, t('notes'), () => this.notes.toggle());
    if (c.copy && this.data.text) add('select', I.iCursorText, t('selectText'), () => this.words.toggle(), { on: this.words.on });
    if (on('share')) add('share', I.iShareNetwork, t('share'), () => this.open('share'), { panel: 'share' });
    if (on('download') && this.data.download) add('download', I.iDownloadSimple, t('download'), () => this.download());
    if (on('print') && this.data.print !== false) add('print', I.iPrinter, t('print'), () => this.print());
    if (on('fullscreen') && this.canFull) add('full', this.isFull ? I.iCornersIn : I.iCornersOut, this.isFull ? t('exitFullscreen') : t('fullscreen'), () => this.toggleFull());
    return list;
  }
  playTools() {
    const c = this.settings.controls, t = this.t, list = [];
    if (c.autoplay !== false && this.book.pages.length > 1) list.push({ id: 'play', icon: this.playing ? I.fPause : I.iPlay, label: this.playing ? t('pause') : t('play'), act: () => this.play(!this.playing), stay: true });
    if (c.sound !== false && (this.settings.effect !== 'scroll' || this.settings.music?.src)) list.push({ id: 'sound', icon: this.loud ? I.iSpeakerHigh : I.iSpeakerSlash, label: this.loud ? t('soundOn') : t('soundOff'), act: () => this.toggleSound(), stay: true });
    return list;
  }
  menuItems() {
    const shown = new Set([...this.chrome.querySelectorAll('[data-tool]')].filter((n) => n.offsetParent).map((n) => n.dataset.tool));
    const l = [...this.tools(), ...this.playTools()].filter((x) => !shown.has(x.id));
    if (!matchMedia('(pointer: coarse)').matches) l.push({ id: 'keys', icon: I.iKeyboard, label: this.t('shortcuts'), act: () => this.open('keys'), panel: 'keys' });
    return l;
  }

  buildChrome() {
    const { settings: s, brand, t, data } = this, c = s.controls, bar = s.toolbar;
    this.root.dataset.bar = bar;
    this.chrome.replaceChildren(); this.ruler = null; this.pageBox = null;
    const btn = (x) => button('fv-btn', x.icon, x.label, x.act, { 'data-tool': x.id, 'data-panel': x.panel || null, 'aria-pressed': x.panel ? String(this.panels?.name === x.panel) : x.on === undefined ? null : String(x.on) });
    const many = this.book.pages.length > 1;

    if (c.arrows !== false && many && s.effect !== 'scroll') {
      const d = this.dir;
      this.back = button('fv-arrow.is-left', I.iCaretLeft, d > 0 ? t('prev') : t('next'), () => this.turn(-d), { 'data-tip': null });
      this.fore = button('fv-arrow.is-right', I.iCaretRight, d > 0 ? t('next') : t('prev'), () => this.turn(d), { 'data-tip': null });
      this.chrome.append(this.back, this.fore);
    } else this.back = this.fore = null;

    this.toolset = null;
    if (bar === 'none') {
      const solo = this.settings.music?.src && this.playTools().find((x) => x.id === 'sound'); // music always comes with a way to silence it
      if (solo) this.chrome.append(h('div.fv-solo', {}, btn(solo)));
      return;
    }
    const logo = brand.logo && s.logo?.show !== false ? h(brand.url ? 'a.fv-logo' : 'span.fv-logo', brand.url ? { href: brand.url, target: '_blank', rel: 'noopener' } : {}, h('img', { src: brand.logo, alt: brand.name || '' })) : '';
    const title = c.title !== false ? h('p.fv-title', { text: this.book.title }) : '';
    const tools = this.tools(), extra = this.playTools();
    this.badge = null;
    const set = h('div.fv-tools', {}, bar === 'minimal' ? tools.filter((x) => /share|full|list/.test(x.id)).map(btn) : tools.map(btn), button('fv-btn.fv-more', I.iDotsThree, t('menu'), () => this.open('menu'), { 'data-tool': 'menu' }));
    const listBtn = set.querySelector('[data-tool=list]');
    if (listBtn) { listBtn.append(this.badge = h('span.fv-badge')); this.countList(); }
    this.toolset = set;

    const zoom = c.zoom !== false ? h('div.fv-zoom', {}, button('fv-btn', I.iMinus, t('zoomOut'), () => this.stage.zoomBy(1 / 1.5)), this.zoomLabel = h('button.fv-btn.fv-pct', { type: 'button', 'aria-label': t('fit'), 'data-tip': t('fit'), onclick: () => this.stage.zoomTo(1) }, '100%'), button('fv-btn', I.iPlus, t('zoomIn'), () => this.stage.zoomBy(1.5))) : '';
    const place = many ? this.pageField() : '';
    if (c.ruler !== false && many) this.ruler = new Ruler(this);
    const foot = h('div.fv-side.is-end', {}, bar === 'minimal' ? '' : extra.map(btn), bar === 'minimal' ? '' : zoom);
    const start = h('div.fv-side', {}, place);

    if (bar === 'bottom') this.chrome.append(h('footer.fv-dock.is-bar', {}, this.ruler?.el || '', h('div.fv-barrow', {}, h('div.fv-side', {}, logo, title), h('div.fv-mid', {}, place), h('div.fv-side.is-end', {}, extra.map(btn), zoom, set))));
    else {
      this.chrome.append(h('header.fv-top', {}, h('div.fv-side', {}, logo, title), set));
      this.chrome.append(h('footer.fv-dock', {}, start, h('div.fv-mid', {}, this.ruler?.el || ''), foot));
    }
    if (data.credit) this.chrome.append(h('a.fv-credit', { href: data.credit.url, target: '_blank', rel: 'noopener' }, data.credit.text));
    this.fitTools();
    if (this.notes.on) this.notes.build();
  }

  pageField() {
    const b = h('button.fv-page', { type: 'button', 'aria-label': this.t('goTo'), 'data-tip': this.t('goTo') }, this.pageNow = h('b'), h('span', { text: ' / ' + this.book.pages.length }));
    b.onclick = () => {
      const i = h('input.fv-page', { type: 'text', inputmode: 'numeric', value: this.pages[0], 'aria-label': this.t('goTo') });
      let left = false; // removing the box also blurs it
      const done = (go) => { if (left) return; left = true; const n = parseInt(i.value, 10); i.replaceWith(b); if (go && n) this.goTo(clamp(n, 1, this.book.pages.length)); };
      i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
      i.addEventListener('blur', () => done(true));
      b.replaceWith(i); i.focus(); i.select();
    };
    return b;
  }

  /** Move tools that do not fit into the More menu. */
  fitTools() {
    const set = this.toolset;
    if (!set) return;
    const more = set.querySelector('.fv-more'), items = [...set.children].filter((n) => n !== more);
    items.forEach((n) => { n.hidden = false; }); more.hidden = true;
    const small = this.small, room = small ? 3 : Math.floor((this.root.clientWidth * (this.settings.toolbar === 'bottom' ? 0.36 : 0.55)) / 44);
    const minimal = this.settings.toolbar === 'minimal';
    if (items.length <= room && !small && !minimal) return;
    const rank = ['search', 'list', 'notes', 'share', 'contents', 'pages', 'save', 'full', 'select', 'download', 'print'];
    const keep = new Set(items.map((n) => n.dataset.tool).sort((a, b) => rank.indexOf(a) - rank.indexOf(b)).slice(0, Math.max(1, room - (small ? 0 : 1))));
    items.forEach((n) => { n.hidden = !keep.has(n.dataset.tool); });
    more.hidden = false;
  }

  measure(animate = true) {
    if (!this.stage) return;
    const small = this.small, bar = this.settings.toolbar, scroll = this.settings.effect === 'scroll', css = getComputedStyle(this.root), safe = (k) => parseFloat(css.getPropertyValue(k)) || 0;
    // The panel and the width decide how the bars wrap, so they come before the bars are measured.
    const panel = this.panels.name && !small ? this.panels.el.offsetWidth || 380 : 0;
    this.root.style.setProperty('--panel-w', panel + 'px'); this.root.classList.toggle('is-small', small); this.root.classList.toggle('is-tight', this.root.clientWidth - panel < (this.notes?.on ? 860 : panel > 0 ? 620 : 0));
    const top = bar === 'none' || bar === 'bottom' ? (small ? 14 : 26) + safe('--st') : this.chrome.querySelector('.fv-top')?.offsetHeight || 60;
    const dock = this.chrome.querySelector('.fv-dock')?.offsetHeight || 0;
    const bottom = bar === 'none' ? (small ? 14 : 26) + safe('--sb') : dock + (small ? 2 : 6);
    const side = small ? 10 : this.back ? 76 : 32;
    const rtl = this.root.dir === 'rtl';
    this.stage.setInsets({ top: scroll ? (bar === 'bottom' ? 0 : top) : top + (small ? 2 : 6), bottom: scroll ? dock : bottom + (small ? 4 : 10), left: side + safe('--sl') + (rtl ? panel : 0), right: side + safe('--sr') + (rtl ? 0 : panel) }, animate);
  }

  panelChanged(name) { for (const b of this.chrome.querySelectorAll('[data-panel]')) b.setAttribute('aria-pressed', String(b.dataset.panel === name)); this.measure(true); }
  open(name) { this.root.classList.remove('is-bare'); this.panels.open(name); }

  // ------------------------------------------------------------------ moving about

  turn(step) { if (this.stage.locked) return; this.used = true; this.stage.engine.turn(step); }
  goTo(page, why) { if (this.stage.locked) return; this.used = true; if (why) this.track.event('jump', page, why); this.stage.engine.goTo(clamp(page, 1, this.book.pages.length)); }
  chapterAt(page) { let c = null; for (const o of this.book.outline) if (o.page <= page && (!c || o.page >= c.page)) c = o; return c; }

  changed(first = false) {
    const p = this.pages, last = p[p.length - 1], e = this.stage.engine;
    if (this.pageNow) this.pageNow.textContent = p.join('–');
    this.ruler?.update(p);
    if (this.back) { const [b, f] = this.dir > 0 ? [this.back, this.fore] : [this.fore, this.back]; b.disabled = !e.canTurn(-1); f.disabled = !e.canTurn(1); }
    if (!first) this.live.textContent = this.t('pageOf', { n: p.join('–'), total: this.book.pages.length });
    this.panels.mark();
    this.refreshTool('save'); this.notes.closeCard();
    this.music.holds.delete('page'); this.music.update();
    this.track.pages(p);
    if (this.settings.deepLink !== false && !this.data.preview && !first) { try { history.replaceState(null, '', p[0] === 1 ? location.pathname + location.search : '#page=' + p[0]); } catch { /* sandboxed frame */ } }
    if (!this.gate.check('page', last, () => { this.stage.locked = false; })) { this.play(false); }
    if (this.told !== p.join()) { this.told = p.join(); this.post('page', { page: p[0], pages: p }); }
  }

  settled() {
    for (const n of this.pages) { const v = this.views.get(n); this.readable(v); }
    this.notes.settled();
    if (this.playing) this.schedule();
  }

  zoomed(z) { this.root.classList.toggle('is-near', z > 1.01 && this.settings.effect !== 'scroll'); if (this.zoomLabel) this.zoomLabel.textContent = Math.round(z * 100) + '%'; if (z > 1.02) this.play(false); }

  play(on) {
    if (on === !!this.playing) return;
    this.playing = on; clearTimeout(this.playTimer);
    this.refreshTool('play');
    if (on) this.schedule();
  }
  schedule() {
    clearTimeout(this.playTimer);
    this.playTimer = setTimeout(() => {
      if (!this.playing) return;
      if (document.hidden || this.stage.mode || this.stage.zoomed) return this.schedule();
      const e = this.stage.engine;
      if (e.canTurn(1)) e.turn(1); else if (this.settings.autoplay.loop !== false) e.goTo(1); else this.play(false);
    }, clamp(+this.settings.autoplay.seconds || 6, 1, 120) * 1000);
  }

  /** One switch for the sound of the paper and for music. The reader's own choice goes first. */
  setSound() {
    const s = this.settings, music = !!s.music?.src;
    this.loud = s.controls.sound !== false && (this.choice ?? (!!s.sound.on || music));
    this.sound.on = this.loud && (!!s.sound.on || !music); this.sound.volume = +s.sound.volume || 0.5;
    this.music.update();
  }
  toggleSound() { this.choice = !this.loud; if (!this.data.preview) write('fv-sound', this.choice ? '1' : '0'); this.setSound(); this.refreshTool('sound'); this.sound.play({}); }
  refreshTool(id) { const x = [...this.playTools(), ...this.tools()].find((y) => y.id === id), b = this.chrome.querySelector(`[data-tool=${id}]`); if (x && b) { b.innerHTML = x.icon; b.setAttribute('aria-label', x.label); b.dataset.tip = x.label; if (x.on !== undefined) b.setAttribute('aria-pressed', String(x.on)); } }

  // ------------------------------------------------------------------ full screen, download, print

  get canFull() { return !!(this.root.requestFullscreen || this.root.webkitRequestFullscreen) || (this.embedded && !!this.data.links?.share); }
  get isFull() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  toggleFull() {
    const r = this.root;
    if (this.isFull) return void (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    const f = r.requestFullscreen || r.webkitRequestFullscreen;
    const out = () => window.open(this.shareUrl(this.pages[0]), '_blank', 'noopener');
    if (!f) return out();
    Promise.resolve(f.call(r)).catch(() => { if (this.embedded) out(); });
  }

  download() {
    const go = () => { this.track.event('download'); const a = h('a', { href: this.data.download, download: '' }); this.root.append(a); a.click(); a.remove(); };
    if (this.gate.check('download', 0, go)) go();
  }

  async print() {
    const { book, t } = this, n = book.pages.length;
    const run = async (list, close) => {
      close(); this.toast(t('preparing'), 60000);
      const f = h('iframe', { 'aria-hidden': 'true', style: { position: 'fixed', width: '0', height: '0', border: '0', visibility: 'hidden' } });
      document.body.append(f);
      const mm = book.trim || { w: 210, h: 210 / book.ratio }, d = f.contentDocument;
      d.open(); d.write(`<!doctype html><title></title><style>@page{size:${mm.w}mm ${mm.h}mm;margin:0}body{margin:0}img{display:block;width:100vw;height:100vh;object-fit:contain;break-after:page}img:last-child{break-after:auto}</style>`); d.close(); d.title = book.title;
      await Promise.all(list.map((p) => new Promise((r) => { const i = d.createElement('img'); i.onload = i.onerror = r; i.src = new URL(book.pages[p - 1].l || book.pages[p - 1].m, location.href).href; d.body.append(i); })));
      this.toast('');
      this.track.event('print');
      f.contentWindow.focus(); f.contentWindow.print();
      setTimeout(() => f.remove(), 60000);
    };
    const { dialog } = await import('./ui/dialogs.js');
    dialog(this, 'is-small', (close) => h('div.fv-print', {}, h('h2', { text: t('print') }), h('div.fv-ctas', {}, h('button.fv-cta', { type: 'button', onclick: () => run(this.pages, close) }, h('span', { text: `${t('printThis')} (${this.pages.join('–')})` })), h('button.fv-cta.is-quiet', { type: 'button', onclick: () => run(Array.from({ length: n }, (_, i) => i + 1), close) }, h('span', { text: t('printAll', { n }) })))), { label: t('print') });
  }

  shareUrl(page) { const base = this.data.links?.share || location.href.split('#')[0].replace(/[?&](embed|page)=\d+/g, ''); return base + (page > 1 ? '#page=' + page : ''); }

  // ------------------------------------------------------------------ search marks and readable text

  async loadText() { if (Array.isArray(this.data.text)) this.text = this.data.text; return this.text ||= await fetch(this.data.text).then((r) => r.json()).catch(() => []); }
  setMarks(hits) { this.marks = new Map(hits.map((x) => [x.page, x.boxes])); this.views.each((v) => this.drawMarks(v)); }
  clearMarks() { if (this.marks) { this.marks = null; this.views.each((v) => this.drawMarks(v)); } }
  drawMarks(v) {
    v.layer.querySelectorAll('.fv-mark').forEach((n) => n.remove());
    for (const [x, y, w, hh] of this.marks?.get(v.n) || []) v.layer.prepend(h('i.fv-mark', { style: { left: x * 100 - 0.25 + '%', top: y * 100 - 0.2 + '%', width: w * 100 + 0.5 + '%', height: hh * 100 + 0.4 + '%' } }));
  }
  /** Give screen readers the words on the page. */
  async readable(v) {
    if (!v || v.read || !this.data.text || !v.el.classList.contains('is-live')) return;
    v.read = true;
    const text = await this.loadText(), p = text.find((x) => x.n === v.n), words = p?.t?.map((i) => i[0]).join(' ');
    if (words) v.layer.prepend(h('p.fv-sr', { text: words }));
  }

  // ------------------------------------------------------------------ page-wide listeners

  keys() {
    addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.target.closest?.('input,textarea,select,dialog,[contenteditable]')) return;
      if (this.inline && !this.root.contains(e.target)) return;
      const c = this.settings.controls, k = e.key, mod = e.ctrlKey || e.metaKey;
      if (mod && k.toLowerCase() === 'f' && c.search !== false && this.data.text && !this.embedded) { e.preventDefault(); if (this.panels.name !== 'search') this.open('search'); return; }
      if (mod || e.altKey) return;
      const d = this.dir, scroll = this.stage.scrolls;
      if (scroll && /^(ArrowDown|ArrowUp|PageDown|PageUp| )$/.test(k)) { this.stage.engine.root.focus({ preventScroll: true }); return; }
      const go = {
        ArrowRight: () => this.turn(d), ArrowLeft: () => this.turn(-d), PageDown: () => this.turn(1), PageUp: () => this.turn(-1), ' ': () => { if (e.target.closest?.('button,a')) return false; this.turn(e.shiftKey ? -1 : 1); },
        Home: () => this.goTo(1), End: () => this.goTo(this.book.pages.length),
        '+': () => c.zoom !== false && this.stage.zoomBy(1.4), '=': () => c.zoom !== false && this.stage.zoomBy(1.4), '-': () => c.zoom !== false && this.stage.zoomBy(1 / 1.4), 0: () => this.stage.zoomTo(1),
        '/': () => c.search !== false && this.data.text && this.open('search'), f: () => this.canFull && c.fullscreen !== false && this.toggleFull(), p: () => c.thumbs !== false && this.open('pages'), c: () => c.contents !== false && this.book.outline.length && this.open('contents'),
        b: () => this.saved.on && this.book.pages.length > 1 && this.saved.toggle(), n: () => this.notes.mode !== 'off' && this.settings.toolbar !== 'none' && this.notes.toggle(), m: () => this.playTools().some((x) => x.id === 'sound') && this.toggleSound(),
        Escape: () => { if (this.panels.name) this.panels.close(); else if (this.words.on) this.words.toggle(false); else if (this.notes.on) this.notes.stop(); else if (this.stage.zoomed) this.stage.zoomTo(1); else { this.post('escape'); return false; } }
      }[k.length === 1 ? k.toLowerCase() : k];
      if (go && go() !== false) e.preventDefault();
    }, { signal: this.off.signal });
  }

  watch() {
    let w = 0, t;
    const { signal } = this.off;
    this.sizes = new ResizeObserver(() => { const n = this.root.clientWidth + 'x' + this.root.clientHeight; if (n === w) return; w = n; clearTimeout(t); this.fitTools(); this.measure(false); this.stage.resize(); });
    this.sizes.observe(this.root);
    for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => { this.refreshTool('full'); this.root.classList.toggle('is-full', this.isFull); this.wakeChrome(); }, { signal });
    this.root.addEventListener('pointermove', () => this.wakeChrome(), { passive: true });
    this.root.addEventListener('pointerdown', () => { this.used = true; this.clearHint(); this.sound.ready?.(); }, { passive: true });
    if (this.settings.deepLink !== false) addEventListener('hashchange', () => { const m = location.hash.match(/page=(\d+)/); if (m && !this.pages.includes(+m[1])) this.goTo(+m[1]); }, { signal });
    addEventListener('message', (e) => this.message(e), { signal });
  }

  /** Take the viewer off the page again. */
  destroy() { this.off.abort(); this.sizes?.disconnect(); this.play(false); clearTimeout(this.hintTimer); clearTimeout(this.idle); this.stage?.engine?.unmount(); this.root.remove(); }
  /** In full screen the controls step back while you read. */
  wakeChrome() { this.root.classList.remove('is-idle'); clearTimeout(this.idle); if (this.isFull) this.idle = setTimeout(() => { if (!this.panels.name && !this.notes.on && !this.words.on) this.root.classList.add('is-idle'); }, 2600); }

  toast(text, ms = 2200) { clearTimeout(this.toastTimer); this.toastEl.textContent = text; this.toastEl.classList.toggle('is-on', !!text); if (text) this.toastTimer = setTimeout(() => this.toastEl.classList.remove('is-on'), ms); }
  countList() { if (this.badge) { const n = this.enquiry.items.length; this.badge.textContent = n; this.badge.hidden = !n; } }

  // ------------------------------------------------------------------ talking to the host page and the editor

  post(type, body) { if (window.parent !== window) try { window.parent.postMessage({ flipbook: type, id: this.book.id, ...body }, '*'); } catch { /* host gone */ } }
  message(e) {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.flipbookCommand && e.source === window.parent) {
      if (m.flipbookCommand === 'next') this.turn(1); if (m.flipbookCommand === 'prev') this.turn(-1);
      if (m.flipbookCommand === 'goto') this.goTo(+m.page || 1);
    }
    if (this.data.preview && e.origin === location.origin && m.editor) this.edit(m);
  }

  /** Live changes from the editor. */
  edit(m) {
    if (m.brand) Object.assign(this.brand, m.brand);
    if (m.title !== undefined) this.book.title = m.title;
    if (m.outline) this.book.outline = m.outline.map((o, i) => ({ ...o, i }));
    if (m.hotspots) { this.book.hotspots = m.hotspots; this.index(); this.views.each((v) => { v.read = false; v.refresh(); }); }
    if (m.settings) {
      const a = this.settings;
      this.setSettings(m.settings);
      const b = this.settings;
      this.stage.settings = b;
      if (a.sound.on !== b.sound.on || !!a.music.src !== !!b.music.src) this.choice = undefined;
      this.setSound();
      if (a.notes.mode !== b.notes.mode && b.notes.mode === 'off') this.notes.stop();
      if (!b.controls.copy) this.words.toggle(false);
      if (a.controls.saved !== b.controls.saved) this.views.each((v) => this.saved.draw(v));
      const remount = ['effect', 'direction', 'cover'].some((k) => a[k] !== b[k]);
      this.stage.engine.settings = b;
      this.paint();
      if (remount) { this.buildChrome(); this.measure(false); this.stage.setEffect(b.effect); }
    }
    if (m.settings || m.brand || m.outline || m.hotspots || m.title !== undefined) {
      this.index(); this.buildChrome(); this.measure(false); this.stage.resize();
      this.stage.engine.sig = null; this.stage.engine.render?.();
      this.ruler?.draw(); this.changed(true);
    }
    if (m.notes) this.notes.set(m.notes);
    if (m.note) this.notes.find(m.note);
    if (m.page) this.goTo(m.page);
    if (m.demo) this.turn(this.stage.engine.canTurn(1) ? 1 : -1);
  }
}

/** Products a reader has collected, kept on their device until sent. */
class Enquiry {
  constructor(app) { this.app = app; this.key = 'fv-list-' + app.book.id; this.items = readJson(this.key) || []; for (const i of this.items) i.hs = (app.book.hotspots || []).find((x) => (x.id ?? x.data?.name) === i.key); this.items = this.items.filter((i) => i.hs); }
  save() { write(this.key, JSON.stringify(this.items.map(({ hs, ...i }) => i))); this.app.countList(); }
  has(k) { return this.items.some((i) => i.key === k); }
  add(i) { if (!this.has(i.key)) this.items.push({ ...i, qty: 1 }); this.save(); this.app.toast(this.app.t('added')); }
  qty(k, n) { const i = this.items.find((x) => x.key === k); if (i) i.qty = clamp(n, 1, 9999); this.save(); }
  remove(k) { this.items = this.items.filter((i) => i.key !== k); this.save(); }
  clear() { this.items = []; this.save(); }
  message(items) {
    const { t, brand, book } = this.app, many = items.length > 1;
    return t(many ? 'waHelloMany' : 'waHello', { brand: brand.name || '', title: book.title }) + '\n\n' + items.map((i, n) => (many ? n + 1 + '. ' : '') + [i.name, i.code && `(${i.code})`, i.price && '– ' + i.price, i.qty > 1 && `× ${i.qty}`].filter(Boolean).join(' ')).join('\n') + '\n\n' + this.app.shareUrl(items[0]?.page);
  }
}

const boot = () => { const d = document.getElementById('flip-data'), r = document.getElementById('flipbook'); if (d && r && !window.flipbookViewer) window.flipbookViewer = new Viewer(r, JSON.parse(d.textContent)); };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
