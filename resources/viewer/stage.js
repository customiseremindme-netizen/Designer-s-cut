/**
 * The stage holds one page effect and turns pointer, wheel and pinch input into page
 * turns, zoom and panning. Zoom moves with a cheap transform while fingers are down and
 * settles into real layout size afterwards, so text is redrawn sharp at every level.
 */
import { Emitter, fitBook, reducedMotion } from './engine/base.js';
import { clamp, lerp } from './engine/geometry.js';
import { FlipEngine } from './engine/flip.js';
import { SlidesEngine } from './engine/slides.js';
import { ScrollEngine } from './engine/scroll.js';

export const EFFECTS = ['magazine', 'book', 'album', 'notebook', 'slider', 'coverflow', 'cards', 'scroll'];
const make = (fx, ctx) => fx === 'scroll' ? new ScrollEngine(ctx) : /^(slider|coverflow|cards)$/.test(fx) ? new SlidesEngine(ctx, fx) : new FlipEngine(ctx, EFFECTS.includes(fx) ? fx : 'magazine');
const outCubic = (t) => 1 - Math.pow(1 - t, 3);

export class Stage extends Emitter {
  constructor(root, { book, settings, images, views, embedded = false }) {
    super();
    Object.assign(this, { root, book, settings, images, views, embedded });
    this.insets = { top: 0, right: 0, bottom: 0, left: 0 };
    this.z = 1; this.px = 0; this.py = 0;
    this.pointers = new Map();
    this.bind();
  }

  get max() { return clamp(+this.settings.maxZoom || 4, 1.5, 8); }
  get zoomed() { return this.z > 1.01; }
  get scrolls() { return this.engine?.native; }

  setEffect(fx) {
    const page = this.engine?.paging || this.scrolls ? this.engine.page : this.book.start;
    this.engine?.unmount();
    this.views.clear();
    this.book.start = page || 1;
    this.effect = fx;
    this.engine = make(fx, { host: this.root, images: this.images, views: this.views, settings: this.settings, book: this.book });
    for (const e of ['turn', 'change', 'settle', 'frame']) this.engine.on(e, (...a) => this.emit(e, ...a));
    this.engine.mount();
    this.root.dataset.fx = fx;
    this.z = 1; this.px = this.py = 0;
    this.touch();
    this.fit();
    this.commit();
    this.emit('zoom', this.z);
  }

  setInsets(ins, animate = true) {
    const same = Object.keys(ins).every((k) => this.insets[k] === ins[k]);
    if (same) return;
    Object.assign(this.insets, ins);
    this.resize(animate);
  }

  resize(animate = false) {
    if (!this.engine) return;
    const from = this.committed && { ...this.committed };
    this.fit();
    this.limit();
    if (animate && from && !reducedMotion() && !this.scrolls && from.mode === this.base.mode) this.glide(from, { z: this.z, px: this.px, py: this.py }, 320);
    else this.commit();
  }

  fit() {
    const r = this.root.getBoundingClientRect(), i = this.insets, fx = this.effect;
    this.view = { w: Math.max(1, r.width), h: Math.max(1, r.height) };
    const area = this.area = { x: i.left, y: i.top, w: Math.max(60, r.width - i.left - i.right), h: Math.max(60, r.height - i.top - i.bottom) };
    area.cx = area.x + area.w / 2; area.cy = area.y + area.h / 2;
    const ratio = this.book.ratio;
    if (this.scrolls) {
      const w = Math.min(area.w, this.view.w < 720 ? area.w : Math.min(980, area.h * ratio * 1.7));
      this.base = { mode: 'single', pageW: Math.floor(w), pageH: Math.floor(w / ratio) };
      return;
    }
    let layout = this.settings.layout || 'auto';
    if (fx === 'coverflow' || fx === 'cards') layout = layout === 'double' ? 'double' : 'single';
    if (this.book.pages.length < 2) layout = 'single';
    const thin = fx === 'coverflow' ? { ...area, w: area.w * 0.74, h: area.h * 0.94 } : fx === 'cards' ? { ...area, h: area.h * 0.94 } : area;
    this.base = fitBook(thin, ratio, { layout, extra: 16 });
  }

  get geometry() {
    const { base: b, area: a, z } = this;
    return { mode: b.mode, pageW: b.pageW * z, pageH: b.pageH * z, cx: a.cx + this.px, cy: a.cy + this.py, view: this.view, dpr: window.devicePixelRatio || 1, pad: { top: this.insets.top + 8, bottom: this.insets.bottom + 8 } };
  }

  commit() {
    cancelAnimationFrame(this.anim); this.anim = 0;
    this.root.style.transform = '';
    const g = this.geometry;
    if (this.z === 1) { g.pageW = Math.round(g.pageW); g.pageH = Math.round(g.pageH); }
    this.committed = { ...g, z: this.z, px: this.px, py: this.py };
    const need = g.pageW * g.dpr > (this.book.pages[0]?.mw || 1100) * 1.12;
    this.views.hd = need;
    this.engine.layout(g);
    if (need) for (const n of this.engine.visible) this.views.get(n).sharpen();
    this.root.classList.toggle('is-zoomed', this.zoomed);
    this.touch();
    this.emit('layout', g);
  }

  /** What the browser may do with a finger here: nothing while drawing, scroll the host page inside a frame. */
  touch() { this.root.style.touchAction = this.pen?.active ? 'none' : this.scrolls ? 'pan-x pan-y' : this.embedded && !this.zoomed ? 'pan-y' : 'none'; }

  /** Show the current view without laying out again. */
  preview() {
    const c = this.committed, g = this.geometry, r = g.pageW / c.pageW;
    this.root.style.transformOrigin = '0 0';
    this.root.style.transform = `translate3d(${g.cx - r * c.cx}px, ${g.cy - r * c.cy}px, 0) scale(${r})`;
  }

  /** Largest pan that still keeps the book in view. */
  bounds() {
    const pages = this.engine?.visible?.length === 2 && this.base.mode === 'double' ? 2 : 1;
    const w = this.base.pageW * this.z * pages, h = this.base.pageH * this.z, m = 24;
    return { x: Math.max(0, (w - this.area.w) / 2 + (w > this.area.w ? m : 0)), y: Math.max(0, (h - this.area.h) / 2 + (h > this.area.h ? m : 0)) };
  }
  limit() { const b = this.bounds(); this.px = clamp(this.px, -b.x, b.x); this.py = clamp(this.py, -b.y, b.y); }

  /** Zoom to level z, keeping the given point (stage pixels) where it is. */
  zoomTo(z, at, { animate = true } = {}) {
    if (!this.engine) return;
    z = clamp(z, 1, this.max);
    if (this.scrolls) return this.scrollZoom(z);
    this.engine.dropPeek();
    const p = at || { x: this.area.cx, y: this.area.cy }, from = this.anim ? this.now : { z: this.z, px: this.px, py: this.py };
    const k = z / from.z, target = { z, px: 0, py: 0 };
    target.px = p.x - this.area.cx - (p.x - this.area.cx - from.px) * k;
    target.py = p.y - this.area.cy - (p.y - this.area.cy - from.py) * k;
    const keep = { z: this.z, px: this.px, py: this.py };
    Object.assign(this, target); this.limit(); Object.assign(target, { px: this.px, py: this.py }); Object.assign(this, keep);
    if (z === 1) target.px = target.py = 0;
    if (!animate || reducedMotion()) { Object.assign(this, target); this.commit(); this.emit('zoom', this.z); return; }
    this.glide(null, target, 300);
    this.emit('zoom', z);
  }

  scrollZoom(z) { this.z = z; this.commit(); this.emit('zoom', z); }

  glide(fromLayout, target, ms) {
    cancelAnimationFrame(this.anim);
    const start = performance.now();
    const a = { z: this.z, px: this.px, py: this.py };
    if (fromLayout) { // the free area changed: start from where the book is now
      a.z = fromLayout.pageW / this.base.pageW; a.px = fromLayout.cx - this.area.cx; a.py = fromLayout.cy - this.area.cy;
    }
    const tick = (now) => {
      const k = outCubic(clamp((now - start) / ms));
      this.z = a.z * Math.pow(target.z / a.z, k); this.px = lerp(a.px, target.px, k); this.py = lerp(a.py, target.py, k);
      this.now = { z: this.z, px: this.px, py: this.py };
      if (k < 1) { this.preview(); this.anim = requestAnimationFrame(tick); } else { Object.assign(this, target); this.commit(); }
    };
    this.anim = requestAnimationFrame(tick);
  }

  zoomBy(f, at) { this.zoomTo(this.z * f, at); }
  toggleZoom(at) { this.zoomTo(this.zoomed ? 1 : Math.min(this.max, 2.1), at); }

  // ------------------------------------------------------------------ input

  bind() {
    const r = this.root, on = (e, f, o) => r.addEventListener(e, f, o);
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e));
    on('pointercancel', (e) => this.up(e, true));
    on('pointerleave', () => { if (!this.pointers.size) { this.engine?.dropPeek(); r.style.cursor = ''; } });
    on('wheel', (e) => this.wheel(e), { passive: false });
    on('dragstart', (e) => e.preventDefault());
    on('click', (e) => { if (this.swallow) { e.preventDefault(); e.stopPropagation(); } }, true);
    on('gesturestart', (e) => { e.preventDefault(); this.g0 = this.z; });
    on('gesturechange', (e) => { e.preventDefault(); this.pinchTo(this.g0 * e.scale, this.at(e)); });
    on('gestureend', (e) => { e.preventDefault(); this.settleZoom(); });
  }

  at(e) { const r = this.root.parentNode.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  control(e) { return e.target.closest?.('a,button,input,textarea,select,video,audio,iframe,label,[data-hs]'); }

  down(e) {
    if (e.button > 0 || this.locked) return;
    if (this.mode === 'draw') { this.pen.cancel(); this.mode = null; if (this.scrolls) { this.pointers.clear(); return; } } // a second finger zooms instead
    else if (this.pen?.active && !this.pointers.size && !e.target.closest?.('.fv-pin') && this.pen.down(e)) {
      this.swallow = true; this.mode = 'draw'; this.start = { id: e.pointerId }; this.pointers.set(e.pointerId, this.at(e));
      cancelAnimationFrame(this.fling); this.engine.dropPeek();
      try { this.root.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      return;
    }
    if (this.still && e.pointerType === 'mouse') return; // selecting text
    if (this.scrolls) { this.tap0 = { ...this.at(e), t: performance.now(), y0: this.engine.root.scrollTop, control: this.control(e) }; return; }
    const control = this.control(e);
    if (control && control.matches('input,textarea,select,video,audio,iframe')) return;
    this.swallow = false;
    this.pointers.set(e.pointerId, this.at(e));
    cancelAnimationFrame(this.fling);
    this.engine.dropPeek();
    if (this.pointers.size === 2) {
      if (this.mode === 'turn') this.engine.drop(true);
      const [a, b] = [...this.pointers.values()];
      this.mode = 'pinch';
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: this.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, px: this.px, py: this.py };
      this.swallow = true;
      return;
    }
    if (this.pointers.size > 2) return;
    const p = this.at(e);
    this.start = { ...p, px: this.px, py: this.py, t: performance.now(), id: e.pointerId, control, touch: e.pointerType !== 'mouse' };
    this.trail = [{ ...p, t: this.start.t }];
    this.mode = 'idle';
  }

  move(e) {
    if (this.mode === 'draw') { if (this.start.id === e.pointerId) this.pen.move(e); return; }
    if (this.scrolls) return;
    const p = this.at(e);
    if (!this.pointers.has(e.pointerId)) { if (e.pointerType === 'mouse') this.hover(p, e); return; }
    this.pointers.set(e.pointerId, p);
    if (this.mode === 'pinch' && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()], o = this.pinch;
      const z = clamp(o.z * (Math.hypot(a.x - b.x, a.y - b.y) / o.d), 0.8, this.max * 1.15);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, k = z / o.z;
      this.z = z;
      this.px = mx - this.area.cx - (o.mx - this.area.cx - o.px) * k;
      this.py = my - this.area.cy - (o.my - this.area.cy - o.py) * k;
      this.preview();
      return;
    }
    const s = this.start;
    if (!s || s.id !== e.pointerId) return;
    const dx = p.x - s.x, dy = p.y - s.y;
    if (this.mode === 'idle') {
      if (Math.hypot(dx, dy) < (s.touch ? 7 : 5)) return;
      this.swallow = true;
      if (this.zoomed) this.mode = 'pan';
      else if (Math.abs(dx) > Math.abs(dy) * 0.9) {
        const step = dx * (this.settings.direction === 'rtl' ? -1 : 1) < 0 ? 1 : -1;
        this.mode = this.engine.grab(s.x, s.y, step) ? 'turn' : 'dead';
        if (this.mode === 'dead' && !this.engine.canTurn(step)) this.emit('edge', step);
      } else this.mode = 'dead';
      try { this.root.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      this.root.classList.add('is-held');
    }
    if (this.mode === 'turn') this.engine.drag(p.x, p.y);
    if (this.mode === 'pan') {
      const b = this.bounds(), soft = (v, m) => Math.abs(v) <= m ? v : Math.sign(v) * (m + (Math.abs(v) - m) * 0.3);
      this.px = soft(s.px + dx, b.x); this.py = soft(s.py + dy, b.y);
      this.trail.push({ ...p, t: performance.now() }); if (this.trail.length > 6) this.trail.shift();
      this.preview();
    }
  }

  up(e, cancelled = false) {
    if (this.mode === 'draw') { if (this.start.id === e.pointerId) { this.mode = null; this.pointers.delete(e.pointerId); this.pen.up(e, cancelled); } return; }
    if (this.scrolls) { const t = this.tap0; if (t && !cancelled && !t.control && performance.now() - t.t < 260 && Math.abs(this.engine.root.scrollTop - t.y0) < 4) this.emit('tap', { ...t, touch: e.pointerType !== 'mouse' }); this.tap0 = null; return; }
    if (!this.pointers.delete(e.pointerId)) return;
    this.root.classList.remove('is-held');
    if (this.mode === 'pinch') {
      if (this.pointers.size === 1) { // one finger left: keep panning with it
        const [id, p] = [...this.pointers][0];
        this.start = { ...p, px: this.px, py: this.py, t: performance.now(), id, touch: true };
        this.trail = [{ ...p, t: performance.now() }];
        this.mode = this.z > 1.01 ? 'pan' : 'dead';
        return;
      }
      this.mode = 'idle'; this.settleZoom(); return;
    }
    const mode = this.mode; this.mode = null;
    if (mode === 'turn') { this.engine.drop(cancelled); return; }
    if (mode === 'pan') {
      const a = this.trail[0], b = this.trail[this.trail.length - 1], dt = b.t - a.t;
      if (this.z <= 1.01) return this.settleZoom();
      const idle = performance.now() - b.t > 60;
      this.inertia(idle || !dt ? 0 : (b.x - a.x) / dt, idle || !dt ? 0 : (b.y - a.y) / dt);
      return;
    }
    if (mode === 'idle' && !cancelled && !this.start.control) this.click(this.at(e), this.start.touch);
  }

  inertia(vx, vy) {
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(40, now - last); last = now;
      const b = this.bounds(), f = Math.exp(-dt / 240);
      this.px += vx * dt; this.py += vy * dt; vx *= f; vy *= f;
      const pull = 1 - Math.exp(-dt / 70), cx = clamp(this.px, -b.x, b.x), cy = clamp(this.py, -b.y, b.y);
      if (cx !== this.px) { this.px = lerp(this.px, cx, pull); vx *= 0.7; }
      if (cy !== this.py) { this.py = lerp(this.py, cy, pull); vy *= 0.7; }
      const rest = Math.hypot(vx, vy) < 0.02 && Math.abs(cx - this.px) < 0.4 && Math.abs(cy - this.py) < 0.4;
      if (rest) { this.px = cx; this.py = cy; this.commit(); } else { this.preview(); this.fling = requestAnimationFrame(tick); }
    };
    this.fling = requestAnimationFrame(tick);
  }

  pinchTo(z, at) {
    const k = clamp(z, 0.8, this.max * 1.15) / this.z;
    this.px = at.x - this.area.cx - (at.x - this.area.cx - this.px) * k;
    this.py = at.y - this.area.cy - (at.y - this.area.cy - this.py) * k;
    this.z *= k;
    if (this.scrolls) return;
    this.preview();
  }

  settleZoom() {
    const z = clamp(this.z, 1, this.max), t = { z, px: this.px, py: this.py };
    const from = { z: this.z, px: this.px, py: this.py };
    this.z = z; this.limit(); if (z <= 1.01) { t.z = 1; this.px = this.py = 0; }
    t.px = this.px; t.py = this.py; Object.assign(this, from);
    this.emit('zoom', t.z);
    if (Math.abs(from.z - t.z) < 0.002 && Math.hypot(from.px - t.px, from.py - t.py) < 1) { Object.assign(this, t); this.commit(); } else this.glide(null, t, 220);
  }

  /** What a click at this point does: turn, zoom, or nothing. */
  intent(p) {
    if (this.zoomed) return 'out';
    const h = this.engine.hit(p.x, p.y);
    if (!h) { const step = Math.sign(p.x - this.area.cx) * (this.settings.direction === 'rtl' ? -1 : 1); return this.engine.canTurn(step) && Math.abs(p.y - this.area.cy) < this.area.h / 2 ? step : null; }
    if (h.step) return h.step;
    const whole = this.settings.clickTurn === 'page' || this.settings.controls?.zoom === false;
    if ((whole || h.s > 0.78) && this.engine.canTurn(h.side)) return h.side;
    return whole ? null : 'in';
  }

  click(p, touch) {
    const i = this.intent(p);
    if (!touch) {
      if (i === 'out') return this.zoomTo(1, p);
      if (i === 'in') return this.zoomTo(Math.min(this.max, 2.1), p);
      if (i) this.engine.turn(i, { corner: this.cornerAt(p) });
      return;
    }
    const now = performance.now(), last = this.lastTap;
    this.lastTap = { ...p, t: now };
    if (last && now - last.t < 300 && Math.hypot(p.x - last.x, p.y - last.y) < 40) { clearTimeout(this.tapTimer); this.lastTap = null; if (this.settings.controls?.zoom !== false) this.toggleZoom(p); return; }
    const edge = p.x < this.view.w * 0.16 ? -1 : p.x > this.view.w * 0.84 ? 1 : 0;
    const step = edge * (this.settings.direction === 'rtl' ? -1 : 1);
    if (!this.zoomed && step) { this.engine.turn(step, { corner: this.cornerAt(p) }); this.lastTap = null; return; }
    if (!this.zoomed && this.settings.clickTurn === 'page' && (i === 1 || i === -1)) { this.engine.turn(i); return; }
    this.tapTimer = setTimeout(() => this.emit('tap', p), 300);
  }

  cornerAt(p) { return p.y < this.area.cy - this.base.pageH * 0.18 ? 0 : 1; }

  hover(p, e) {
    if (!this.engine || this.scrolls || this.anim) return;
    if (this.still || this.pen?.active) { this.root.style.cursor = ''; return; }
    if (this.control(e)) { this.root.style.cursor = ''; return; }
    const i = this.intent(p);
    this.root.style.cursor = i === 'out' ? 'grab' : i === 'in' ? 'zoom-in' : i ? 'pointer' : '';
    if (!this.zoomed) this.engine.peek(p.x, p.y);
  }

  wheel(e) {
    if (this.locked || !this.engine) return;
    const zoomKey = e.ctrlKey || e.metaKey;
    if (this.scrolls && !zoomKey) return;
    if (zoomKey || (this.settings.wheel === 'zoom' && !this.embedded)) {
      if (this.settings.controls?.zoom === false) return;
      e.preventDefault();
      cancelAnimationFrame(this.anim); this.anim = 0;
      const f = Math.exp(-clamp(e.deltaY, -60, 60) * (e.ctrlKey ? 0.011 : 0.0035));
      if (this.scrolls) { clearTimeout(this.wheelEnd); this.wz = clamp((this.wz || this.z) * f, 1, this.max); this.wheelEnd = setTimeout(() => { this.scrollZoom(this.wz); this.wz = 0; }, 90); return; }
      this.pinchTo(clamp(this.z * f, 1, this.max), this.at(e));
      this.limit(); this.preview();
      clearTimeout(this.wheelEnd); this.wheelEnd = setTimeout(() => this.settleZoom(), 170);
      return;
    }
    if (this.zoomed) {
      e.preventDefault();
      cancelAnimationFrame(this.anim); this.anim = 0;
      this.px -= e.deltaX; this.py -= e.deltaY; this.limit(); this.preview();
      clearTimeout(this.wheelEnd); this.wheelEnd = setTimeout(() => this.commit(), 140);
      return;
    }
    if (this.settings.wheel === 'none') return;
    const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    if (this.embedded && !sideways) return; // let the host page scroll
    e.preventDefault();
    const now = performance.now(), d = sideways ? e.deltaX * (this.settings.direction === 'rtl' ? -1 : 1) : e.deltaY;
    if (now - (this.wheelT || 0) > 220) this.wheelSum = 0;
    this.wheelT = now;
    if (now < (this.wheelHold || 0)) return;
    this.wheelSum = (this.wheelSum || 0) + d * (e.deltaMode === 1 ? 24 : 1);
    if (Math.abs(this.wheelSum) > 48) { this.engine.turn(Math.sign(this.wheelSum)); this.wheelSum = 0; this.wheelHold = now + 420; }
  }
}
