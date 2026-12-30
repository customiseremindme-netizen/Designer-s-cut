/**
 * Page turning for the Magazine, Book, Album and Notebook effects.
 *
 * Any number of sheets can be in the air. Each has a progress t (0 lying right, 1 lying
 * left) and a drive: tween (button or key), spring (released drag), drag (under the
 * finger) or peek (corner lifting on hover). Turns can be reversed or grabbed at any time.
 */
import { Emitter, Paging, el, reducedMotion } from './base.js';
import { STOCK, clamp, lerp, smooth, solveProgress } from './geometry.js';
import { SheetRenderer } from './gl.js';
import { CssSheets } from './css-sheets.js';

const ease = (t) => lerp(smooth(t), 1 - Math.pow(1 - t, 3), t);
const MAX_AIR = 6;

export class FlipEngine extends Emitter {
  constructor(ctx, effect) {
    super();
    Object.assign(this, ctx); // host, images, views, settings, book
    this.effect = effect;
    this.air = [];
    this.pos = 0;
    this.under = null;
    this.linger = [];
    this.reduced = reducedMotion();
    this.onFrame = this.onFrame.bind(this);
  }

  mount() {
    const h = this.host;
    this.root = el('div', `fb-book fb-${this.effect}`, h);
    this.shadowL = el('div', 'fb-bookshadow', this.root);
    this.shadowR = el('div', 'fb-bookshadow', this.root);
    this.edgeL = el('div', 'fb-edges fb-edges-l', this.root);
    this.edgeR = el('div', 'fb-edges fb-edges-r', this.root);
    this.leaves = el('div', 'fb-leaves', this.root);
    this.canvas = el('canvas', 'fb-gl', h);
    this.canvas.setAttribute('aria-hidden', 'true');
    if (this.effect === 'notebook') this.rings = el('div', 'fb-rings', h);
    try {
      if (!SheetRenderer.supported() || this.settings.forceCss) throw new Error('no webgl');
      this.gl = new SheetRenderer(this.canvas, { maxTextures: matchMedia('(pointer: coarse)').matches ? 7 : 12 });
    } catch { this.gl = null; this.canvas.remove(); this.fallback = new CssSheets(this); }
  }

  unmount() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.warmTimer);
    this.dead = true;
    this.gl?.destroy();
    this.fallback?.destroy();
    this.canvas.remove(); this.rings?.remove(); this.root.remove();
  }

  get dir() { return this.settings.direction === 'rtl' ? -1 : 1; }
  get hard() { return this.effect === 'book' && this.settings.cover !== false && this.paging?.mode === 'double' && this.book.pages.length > 3; }
  get speed() { return clamp(this.settings.speed || 850, 250, 3000); }

  /** g: { mode, pageW, pageH, cx, cy, view:{w,h}, dpr } */
  layout(g) {
    const page = this.paging ? this.page : this.book.start || 1;
    const modeChanged = !this.paging || this.paging.mode !== g.mode || this.paging.cover !== (this.settings.cover !== false);
    this.g = g;
    if (modeChanged) {
      this.paging = new Paging(this.book.pages.length, g.mode, this.settings.cover !== false);
      this.air = []; this.linger = []; this.under = null;
      this.pos = clamp(this.paging.posOf(page), 0, this.paging.max);
    }
    this.o = this.hard ? Math.max(3, Math.round(g.pageH * 0.011)) : 0;
    this.inset = this.effect === 'notebook' ? Math.round(g.pageW * 0.028) : 0;
    const s = this.root.style;
    s.setProperty('--pw', g.pageW + 'px'); s.setProperty('--ph', g.pageH + 'px');
    s.setProperty('--o', this.o + 'px'); s.setProperty('--inset', this.inset + 'px');
    this.root.classList.toggle('is-single', g.mode === 'single');
    this.root.classList.toggle('is-rtl', this.dir < 0);
    if (this.gl) {
      const dpr = Math.min(g.dpr, 2);
      this.canvas.style.width = g.view.w + 'px'; this.canvas.style.height = g.view.h + 'px';
      this.gl.resize(g.view.w, g.view.h, dpr);
      const tw = Math.round(g.pageW * dpr);
      if (!this.texW || Math.abs(this.texW - tw) > tw * 0.12) { this.gl.forget(); this.texW = Math.min(tw, 2048); }
    }
    if (this.rings) this.drawRings();
    this.render();
    this.warm();
  }

  get page() { const p = this.paging; return p.right(this.pos) && (p.mode === 'single' || !p.left(this.pos)) ? p.right(this.pos) : p.left(this.pos) || 1; }
  get visible() { return this.paging.pages(this.pos); }
  get max() { return this.paging.max; }
  get busy() { return this.air.length > 0; }

  // ------------------------------------------------------------------ commands

  next(opts) { return this.turn(1, opts); }
  prev(opts) { return this.turn(-1, opts); }

  turn(step, { corner = 1, quiet = false } = {}) {
    if (this.jumping) { this.queued = clamp((this.queued || 0) + step, -3, 3); return false; } // carried out on landing
    this.dropPeek();
    const to = this.pos + step;
    if (to < 0 || to > this.max) return false;
    if (this.reduced) { this.pos = to; this.changed(); this.render(); this.settled(); return true; }
    const i = step > 0 ? this.pos : to;
    let s = this.air.find((x) => x.i === i);
    if (!s) { s = this.sheet(i, step > 0 ? 0 : 1, corner); this.insert(s); }
    this.tween(s, step > 0 ? 1 : 0);
    if (this.air.length > MAX_AIR) { const old = step > 0 ? this.air[0] : this.air[this.air.length - 1]; if (old !== s) old.t = old.target; }
    this.pos = to;
    if (!quiet) this.emit('turn', { step, hard: !!s.stock.thickness });
    this.changed();
    this.wake();
    return true;
  }

  goTo(page, { animate = true } = {}) {
    const to = clamp(this.paging.posOf(clamp(page, 1, this.book.pages.length)), 0, this.max);
    const d = to - this.pos;
    if (!d) return;
    this.dropPeek();
    if (!animate || this.reduced) { this.air = []; this.linger = []; this.under = null; this.pos = to; this.changed(); this.render(); this.settled(); return; }
    this.queued = 0;
    if (Math.abs(d) <= 3 && !this.jumping) this.hop(d); else this.riffle(to);
  }

  /** A few pages on, one shortly after the other. */
  hop(d) { for (let k = 0; k < Math.abs(d); k++) setTimeout(() => !this.dead && this.turn(Math.sign(d), { quiet: k > 0 }), k * 105); }

  /** Far jumps lift a handful of sheets instead of every page in between. */
  riffle(to) {
    this.air = []; this.linger = [];
    const from = this.pos, fwd = to > from, lo = Math.min(from, to), hi = Math.max(from, to);
    const n = Math.min(4, hi - lo), P = this.paging;
    this.under = { left: P.left(lo), right: P.right(hi) };
    const at = (k) => Math.round(lo + ((hi - lo) * k) / n);
    for (let k = 0; k < n; k++) {
      const s = this.sheet(at(k), fwd ? 0 : 1, 1);
      s.front = P.right(at(k)); s.back = P.mode === 'single' ? 0 : P.left(at(k + 1));
      s.first = k === 0 && lo === 0; s.last = k === n - 1 && hi === this.max;
      if (!this.isBoard(s)) s.stock = this.stockFor(false);
      s.i = lo + k;
      s.delay = (fwd ? k : n - 1 - k) * 95;
      this.air.push(s);
    }
    for (const s of this.air) this.tween(s, fwd ? 1 : 0, s.delay);
    this.jumping = true;
    this.pos = to;
    this.emit('turn', { step: fwd ? 1 : -1, many: true });
    this.changed();
    this.wake();
  }

  // ------------------------------------------------------------------ sheets

  stockFor(board) {
    if (board) return STOCK.board;
    return this.effect === 'album' ? STOCK.album : this.effect === 'notebook' ? STOCK.wire : STOCK.soft;
  }

  isBoard(s) { return this.hard && (s.front === 1 || (s.back === this.book.pages.length && this.paging.cover)); }

  sheet(i, t, corner) {
    const P = this.paging, s = { i, t, v: 0, corner, front: P.front(i), back: P.back(i) };
    s.first = i === 0; s.last = i === this.max - 1 || (P.mode === 'single' && i === this.max);
    const board = this.isBoard(s);
    s.stock = this.stockFor(board);
    if (this.effect === 'magazine' && P.mode === 'double' && (s.front === 1 || s.back === P.n)) s.stock = STOCK.cover;
    s.w = this.g.pageW + (board ? this.o : 0); s.h = this.g.pageH + (board ? this.o * 2 : 0);
    s.inset = this.inset;
    s.ghost = P.mode === 'single' ? 0.07 : 0;
    return s;
  }

  insert(s) { this.air.push(s); this.air.sort((a, b) => a.i - b.i); }

  tween(s, target, delay = 0) {
    const span = Math.abs(target - s.t);
    const crowd = this.air.length > 3 ? 0.62 : this.air.length > 1 ? 0.82 : 1;
    s.target = target;
    s.drive = { kind: 'tween', from: s.t, t0: null, delay, ms: this.speed * (s.stock.thickness ? 1.08 : 1) * crowd * lerp(0.45, 1, span) };
  }

  release(s, target, v = 0) { s.target = target; s.v = v; s.drive = { kind: 'spring' }; this.wake(); }

  // ------------------------------------------------------------------ pointer

  /** Point in book space: x from the spine in reading direction, y from the centre. */
  local(px, py) { return { x: (px - this.g.cx - this.shift) * this.dir, y: py - this.g.cy }; }

  hit(px, py) {
    const { x, y } = this.local(px, py), { pageW, pageH } = this.g;
    if (Math.abs(y) > pageH / 2 + 14) return null;
    const P = this.paging;
    if (x >= 0 && x <= pageW + 14 && P.right(this.pos)) return { side: 1, s: clamp(x / pageW), v: clamp(y / pageH + 0.5) };
    if (x < 0 && x >= -pageW - 14 && P.left(this.pos)) return { side: -1, s: clamp(-x / pageW), v: clamp(y / pageH + 0.5) };
    return null;
  }

  canTurn(step) { const to = this.pos + step; return to >= 0 && to <= this.max; }

  grab(px, py, step) {
    if (this.jumping || !this.canTurn(step) || this.reduced) return false;
    const i = step > 0 ? this.pos : this.pos - 1;
    const { x, y } = this.local(px, py), { pageW, pageH } = this.g;
    let s = this.air.find((a) => a.i === i);
    if (!s) { s = this.sheet(i, step > 0 ? 0 : 1, 1); this.insert(s); }
    const from = step > 0 ? x : -x;
    s.hold = clamp(from / pageW, 0.42, 1);
    s.offset = step > 0 ? s.hold * pageW - x : -s.hold * pageW - x;
    s.corner = clamp(y / pageH + 0.5);
    s.drive = { kind: 'drag' };
    s.step = step;
    s.want = s.t;
    this.held = s;
    this.emit('turn', { step, drag: true, hard: !!s.stock.thickness });
    this.drag(px, py);
    this.wake();
    return true;
  }

  drag(px, py) {
    const s = this.held;
    if (!s) return;
    const { x, y } = this.local(px, py), { pageW, pageH } = this.g;
    s.want = solveProgress(clamp((x + s.offset) / pageW, -s.hold, s.hold), s.hold, s.stock);
    s.wantCorner = clamp(y / pageH + 0.5, -0.1, 1.1);
    const now = performance.now();
    if (s.last_) { const dt = Math.max(1, now - s.last_.t); s.vel = lerp(s.vel || 0, (s.want - s.last_.w) / dt, 0.45); }
    s.last_ = { t: now, w: s.want };
    this.wake();
  }

  drop(cancel = false) {
    const s = this.held;
    if (!s) return;
    this.held = null;
    const idle = performance.now() - (s.last_?.t || 0) > 90;
    const v = idle ? 0 : s.vel || 0; // progress per ms
    let target;
    if (cancel) target = s.step > 0 ? 0 : 1;
    else if (Math.abs(v) > 0.0007) target = v > 0 ? 1 : 0;
    else target = s.step > 0 ? (s.want > 0.36 ? 1 : 0) : s.want < 0.64 ? 0 : 1;
    this.release(s, target, clamp(v * 1000, -6, 6));
    const done = s.step > 0 ? target === 1 : target === 0;
    if (done) { this.pos = clamp(this.pos + s.step, 0, this.max); this.changed(); }
    return done;
  }

  /** Lift a corner when the pointer rests near it. */
  peek(px, py) {
    if (!this.gl || this.reduced || this.held || this.jumping || this.settings.peek === false || this.air.some((s) => s.drive.kind !== 'peek')) return;
    const h = this.hit(px, py);
    const near = h && h.s > 0.8 && (h.v < 0.2 || h.v > 0.8) && this.canTurn(h.side) && !this.sheet(h.side > 0 ? this.pos : this.pos - 1, 0, 1).stock.thickness;
    if (!near) return this.dropPeek();
    const i = h.side > 0 ? this.pos : this.pos - 1, corner = h.v > 0.5 ? 1 : 0;
    let s = this.air.find((a) => a.i === i);
    if (s && s.corner !== corner) { this.dropPeek(); return; }
    if (!s) {
      s = this.sheet(i, h.side > 0 ? 0 : 1, corner);
      s.drive = { kind: 'peek' }; this.insert(s);
    }
    const lift = 0.075 + 0.055 * ((h.s - 0.8) / 0.2);
    s.target = h.side > 0 ? lift : 1 - lift;
    s.peek = true;
    this.wake();
  }

  dropPeek() {
    for (const s of this.air) if (s.peek) { s.peek = false; s.target = s.target > 0.5 ? 1 : 0; s.drive = { kind: 'peek' }; }
    if (this.air.length) this.wake();
  }

  // ------------------------------------------------------------------ animation

  wake() { if (!this.raf && !this.dead) { this.clock = 0; this.raf = requestAnimationFrame(this.onFrame); } }

  onFrame(now) {
    this.raf = 0;
    if (this.dead) return;
    const dt = this.clock ? Math.min(40, now - this.clock) : 16;
    this.clock = now;
    for (const s of this.air) this.step(s, now, dt);
    this.retire();
    this.render();
    if (this.air.length || this.linger.length) this.raf = requestAnimationFrame(this.onFrame);
    else {
      this.clock = 0; this.jumping = false; this.settled();
      if (this.queued) { const d = this.queued; this.queued = 0; this.hop(d); }
    }
  }

  step(s, now, dt) {
    const d = s.drive;
    if (d.kind === 'tween') {
      if (d.t0 === null) d.t0 = now + d.delay;
      const k = clamp((now - d.t0) / d.ms);
      s.t = lerp(d.from, s.target, ease(k));
      if (k >= 1) s.t = s.target;
    } else if (d.kind === 'drag') {
      const k = 1 - Math.exp(-dt / 26);
      s.t = lerp(s.t, s.want, k);
      if (s.wantCorner !== undefined) s.corner = lerp(s.corner, s.wantCorner, 1 - Math.exp(-dt / 90));
    } else {
      // critically damped spring; the peek is a little lazier than a released page
      const w = d.kind === 'peek' ? 13 : 1000 / (this.speed * 0.118);
      let left = dt / 1000;
      while (left > 0) {
        const h = Math.min(left, 0.006); left -= h;
        s.v += (-w * w * (s.t - s.target) - 2 * w * s.v) * h;
        s.t += s.v * h;
      }
      if (s.t < 0) { s.t = 0; s.v = 0; } else if (s.t > 1) { s.t = 1; s.v = 0; }
      if (Math.abs(s.t - s.target) < 0.0012 && Math.abs(s.v) < 0.02) { s.t = s.target; s.v = 0; }
    }
  }

  retire() {
    this.linger = this.linger.filter((s) => --s.hold2 > 0);
    const rest = (s) => s && s.drive.kind !== 'drag' && !s.peek && s.t === s.target && !(s.drive.kind === 'tween' && s.drive.t0 === null);
    let a = this.air;
    while (a.length && rest(a[0]) && a[0].t === 1) this.land(a.shift());
    while (a.length && rest(a[a.length - 1]) && a[a.length - 1].t === 0) this.land(a.pop());
    if (!a.length) this.under = null;
  }

  /** Keep a landed sheet painted for two more frames while the DOM page beneath appears. */
  land(s) { if (this.under) { if (s.t === 1) this.under.left = s.back; else this.under.right = s.front; } s.hold2 = 3; this.linger.push(s); }

  // ------------------------------------------------------------------ drawing

  get statics() {
    if (this.under) return this.under;
    const P = this.paging;
    if (!this.air.length) return { left: P.left(this.pos), right: P.right(this.pos) };
    return { left: P.left(this.air[0].i), right: P.right(this.air[this.air.length - 1].i + 1) };
  }

  render() {
    const { g, paging: P, dir } = this;
    const st = this.statics, a = this.air, n = P.n;

    // How far the front cover has opened and the back cover has closed (0..1).
    const alone = P.mode === 'double' && P.cover;
    const f0 = !alone ? 1 : a[0]?.first ? smooth(a[0].t) : st.left ? 1 : 0;
    const lastS = a[a.length - 1];
    const fN = alone && n % 2 === 0 ? (lastS?.last ? smooth(lastS.t) : st.right ? 0 : 1) : 0;
    this.shift = P.mode === 'single' ? (-g.pageW / 2) * dir : (g.pageW / 2) * (fN - (1 - f0)) * dir;
    const rest = !a.length && !this.linger.length;
    const snap = (v) => Math.round(v * g.dpr) / g.dpr;
    const cx = rest ? snap(g.cx + this.shift) : g.cx + this.shift, cy = snap(g.cy);
    this.root.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
    if (this.rings) { this.rings.style.transform = `translate3d(${cx}px, ${cy}px, 0)`; this.rings.style.setProperty('--open', String(P.mode === 'single' ? 0 : f0)); this.rings.style.setProperty('--closed', String(fN)); }

    this.showPages(st);

    const total = Math.max(1, this.max);
    const turned = clamp(((this.under ? this.pos : a.length ? a[0].i : this.pos) + (this.under ? 0 : a.reduce((k, s) => k + s.t, 0))) / total);
    const thick = this.settings.edges === false || this.effect === 'notebook' ? 0 : Math.min(9, 1.5 + n * 0.11) * clamp(g.pageW / 420, 0.6, 1.25);
    const L = P.mode === 'single' ? 0 : -g.pageW * f0, R = P.mode === 'single' ? g.pageW : g.pageW * (1 - fN);
    const eL = P.mode === 'single' ? 0 : Math.round(thick * turned * f0), eR = Math.round(thick * (1 - turned) * (1 - fN));
    this.edge(this.edgeL, L, eL, -1); this.edge(this.edgeR, R, eR, 1);
    // Each half throws its own shadow, and only as far out as the board above it has travelled.
    const cos = (s) => Math.cos(Math.PI * s.t);
    const wl = P.mode === 'single' ? 0 : alone && a[0]?.first ? Math.max(0, -cos(a[0])) : f0;
    const wr = lastS?.last && fN ? Math.max(0, cos(lastS)) : 1 - fN;
    this.cast(this.shadowL, -1, g.pageW * wl + eL + this.o * wl, wl);
    this.cast(this.shadowR, 1, (P.mode === 'single' ? g.pageW : g.pageW * wr) + eR + this.o * wr, P.mode === 'single' ? 1 : wr);
    this.emit('frame', { turned, f0, fN });

    const live = [...this.linger.filter((s) => s.t === 1), ...a, ...this.linger.filter((s) => s.t === 0)];
    if (!this.gl) { this.fallback.draw(live); return; }
    if (!live.length) { if (this.painted) { this.gl.clear(); this.canvas.style.visibility = 'hidden'; this.painted = false; } return; }
    if (!this.painted) { this.canvas.style.visibility = 'visible'; this.painted = true; }
    for (const s of live) { this.texture(s.front); this.texture(s.back); }
    this.gl.draw({
      cx, cy, dir, pageW: g.pageW + this.o, pageH: g.pageH + this.o * 2,
      sheets: live.map((s) => ({ ...s, front: s.front || null, back: s.back || null, alpha: s.ghost ? 1 - smooth(clamp((s.t - 0.5) / 0.46)) : 1, _v: s._v || (s._v = new Float32Array(this.gl.verts.length)) })),
      gap: this.inset,
      under: { left: P.mode === 'single' ? null : !!st.left, right: !!st.right },
      relief: 0.62, gloss: this.settings.gloss === false ? 0 : 0.2, shade: this.shade, shadow: 0.62,
      radius: this.radius, paper: [1, 1, 1]
    });
  }

  get shade() { return this.settings.shading === undefined ? 1 : +this.settings.shading; }
  get radius() { const r = +this.settings.corners || 0; return this.effect === 'album' && !this.settings.corners ? 4 : r; }

  cast(node, side, w, k) {
    const d = side * this.dir;
    node.style.opacity = k > 0.02 ? `calc(var(--book-shadow, 1) * ${Math.min(1, k * 1.6).toFixed(3)})` : '0';
    const from = Math.min(w, this.inset); // a wire-bound page starts beside the spine, not on it
    node.style.transform = `translate3d(${d > 0 ? from : -w}px, ${-this.g.pageH / 2 - this.o}px, 0)`;
    node.style.width = w - from + 'px';
    node.style.height = this.g.pageH + this.o * 2 + 'px';
  }

  edge(node, x, w, side) {
    const k = this.dir * side;
    node.style.visibility = w > 0 ? 'visible' : 'hidden';
    node.style.width = w + 'px';
    node.style.transform = `translate3d(${k > 0 ? x * this.dir : x * this.dir - w}px, 0, 0)`;
    node.dataset.face = k > 0 ? 'r' : 'l';
  }

  /** Show the resting pages; keep neighbours mounted but hidden so they are decoded when needed. */
  showPages({ left, right }) {
    const P = this.paging, want = new Map();
    if (left) want.set(left, 'left');
    if (right) want.set(right, 'right');
    const boards = new Map();
    if (this.hard) {
      if (left && left !== 2) boards.set(2, 'left');
      if (right && P.n % 2 === 0 && right !== P.n - 1 && right !== 1) boards.set(P.n - 1, 'right');
      if (right === 1 && P.n % 2 === 0) { /* closed book: back board is hidden behind the cover */ }
    }
    const keep = new Set([...want.keys(), ...boards.keys()]);
    const busy = this.air.length > 0;
    const sig = [...want, ...boards].join('|') + busy + this.dir + this.g.pageW + 'x' + this.g.pageH;
    if (sig === this.sig) return;
    this.sig = sig;
    for (const [n, side] of [...boards, ...want]) this.placePage(n, side, boards.has(n), busy);
    const c = this.paging.posOf(left || right || 1);
    for (const node of [...this.leaves.children]) {
      const n = +node.dataset.n;
      if (keep.has(n)) continue;
      node.classList.remove('is-shown', 'is-live');
      node.setAttribute('aria-hidden', 'true');
      if (Math.abs(this.paging.posOf(n) - c) > 3) { node.remove(); this.views.release(n); }
    }
  }

  placePage(n, side, isBoard, busy) {
    const v = this.views.get(n), node = v.el, st = node.style;
    const board = this.hard && (n <= 2 || n >= this.paging.n - 1 && this.paging.n % 2 === 0);
    if (node.parentNode !== this.leaves) this.leaves.appendChild(node);
    const phys = this.dir > 0 ? side : side === 'left' ? 'right' : 'left';
    node.dataset.side = phys;
    node.classList.toggle('is-board', board);
    node.classList.toggle('is-under', isBoard);
    node.classList.add('is-shown');
    node.classList.toggle('is-live', !busy && !isBoard);
    node.toggleAttribute('aria-hidden', false);
    st.zIndex = isBoard ? 0 : 1;
    v.setGutter(phys, this.shade * (this.stockFor(board).thickness ? 0.35 : 1));
    v.show();
  }

  changed() { this.emit('change', this.pos); }

  settled() { this.sig = null; this.render(); this.emit('settle', this.pos); this.warm(); }

  // ------------------------------------------------------------------ textures

  texture(n) {
    if (!n || !this.gl) return;
    const lo = 's' + n;
    if (this.gl.has(n)) { this.gl.touch(n); return; }
    const img = this.images.ready(n, 'm');
    if (img) {
      const k = Math.min(1, this.texW / img.naturalWidth);
      this.gl.upload(n, k < 0.9 ? this.images.scaled(img, Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k)) : img);
      this.thumbs?.delete(n);
      return;
    }
    const t = this.images.ready(n, 's');
    this.thumbs ||= new Set();
    if (t && !this.thumbs.has(lo)) { this.gl.upload(n, t); this.gl.textures.get(n).thumb = true; this.thumbs.add(lo); }
    this.images.load(n, 'm', true).then(() => { if (this.gl?.textures.get(n)?.thumb) { this.gl.textures.delete(n); this.wakeIfBusy(); } }).catch(() => {});
    if (!t) this.images.load(n, 's', true).then(() => this.wakeIfBusy()).catch(() => {});
  }

  wakeIfBusy() { if (this.air.length) this.wake(); }

  /** While idle, load neighbours and hand the next likely pages to the GPU. */
  warm() {
    clearTimeout(this.warmTimer);
    const P = this.paging, k = this.pos;
    const list = [];
    for (const d of [0, 1, -1, 2, -2, 3]) list.push(...P.pages(k + d));
    this.images.prefetch([...new Set(list)]);
    if (!this.gl) return;
    const next = [P.right(k), P.right(k) + 1, P.left(k), P.left(k) - 1].filter((n) => n >= 1 && n <= P.n);
    this.warmTimer = setTimeout(async () => {
      for (const n of next) {
        if (this.dead || this.air.length) return;
        const t = this.gl.textures.get(n);
        if (t && !t.thumb) { this.gl.touch(n); continue; }
        try {
          const bmp = await this.images.bitmap(n, this.texW, 0);
          if (this.dead) return;
          if (!this.gl.textures.get(n) || this.gl.textures.get(n).thumb) this.gl.upload(n, bmp);
          bmp.close?.();
        } catch { /* page image failed; the thumbnail stays */ }
      }
    }, 120);
  }

  // ------------------------------------------------------------------ notebook binding

  /** An arc bridges two pages; when only one side is there the wire loops round behind the paper instead. */
  drawRings() {
    const { pageH } = this.g, g = this.inset, x = (k) => (g * k).toFixed(1);
    const pitch = clamp(pageH / 26, 15, 30), n = Math.max(6, Math.floor((pageH * 0.92) / pitch)), y = (k) => (pitch * k).toFixed(1);
    const H = (n - 1) * pitch, r = (pitch * 0.13).toFixed(1), k = this.dir;
    const hole = (side) => `<circle class="hole ${side > 0 ? 'r' : 'l'}" cx="${x(1.3 * side * k)}" cy="1" r="${r}"/>`;
    const loop = (side) => { const m = (v) => x(v * side * k); return `<path class="wire is-${side > 0 ? 'front' : 'back'}" d="M${m(1.3)} 1C${m(0.75)} ${y(-0.4)} ${m(-0.3)} ${y(-0.36)} ${m(-0.3)} ${y(0.02)}C${m(-0.3)} ${y(0.27)} ${m(0.5)} ${y(0.27)} ${m(0.99)} ${y(0.25)}"/>`; };
    const one = `${hole(-1)}${hole(1)}<path class="wire is-open" d="M${x(-1.3)} 1C${x(-0.95)} ${y(-0.36)} ${x(0.95)} ${y(-0.36)} ${x(1.3)} 1"/>${loop(1)}${loop(-1)}`;
    let s = '';
    for (let i = 0; i < n; i++) s += `<g transform="translate(0 ${(-H / 2 + i * pitch).toFixed(1)})">${one}</g>`;
    const w = g * 3, h = H + pitch * 2;
    this.rings.innerHTML = `<svg viewBox="${-w / 2} ${-h / 2} ${w} ${h}" style="width:${w}px;height:${h}px;left:${-w / 2}px;top:${-h / 2}px" aria-hidden="true"><defs><linearGradient id="fbwire" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#b9bec4"/><stop offset="1" stop-color="#5b6168"/></linearGradient></defs>${s}</svg>`;
  }
}
