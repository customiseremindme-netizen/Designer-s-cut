/**
 * Slider, Coverflow and Cards. One continuous position drives every slide, so a drag,
 * a flick and a button press all share the same motion.
 */
import { Emitter, Paging, el, reducedMotion } from './base.js';
import { clamp, lerp, smooth } from './geometry.js';

const REACH = { slider: [1, 1], coverflow: [4, 4], cards: [1, 3] };

export class SlidesEngine extends Emitter {
  constructor(ctx, effect) {
    super();
    Object.assign(this, ctx);
    this.effect = effect;
    this.x = 0; this.v = 0; this.pos = 0;
    this.slides = new Map();
    this.reduced = reducedMotion();
    this.onFrame = this.onFrame.bind(this);
  }

  mount() { this.root = el('div', `fb-slides fb-${this.effect}`, this.host); }
  unmount() { this.dead = true; cancelAnimationFrame(this.raf); this.root.remove(); }

  get dir() { return this.settings.direction === 'rtl' ? -1 : 1; }
  get page() { const [a] = this.paging.pages(this.pos); return a || 1; }
  get visible() { return this.paging.pages(this.pos); }
  get max() { return this.paging.max; }
  get busy() { return !!this.raf; }

  layout(g) {
    const page = this.paging ? this.page : this.book.start || 1;
    const cover = this.settings.cover !== false;
    if (!this.paging || this.paging.mode !== g.mode || this.paging.cover !== cover) {
      this.paging = new Paging(this.book.pages.length, g.mode, cover);
      this.pos = clamp(this.paging.posOf(page), 0, this.max);
      this.x = this.pos; this.v = 0;
      for (const s of this.slides.values()) s.el.remove();
      this.slides.clear();
    }
    this.g = g;
    const st = this.root.style;
    st.setProperty('--pw', g.pageW + 'px'); st.setProperty('--ph', g.pageH + 'px');
    st.perspective = Math.max(g.pageW * 3.2, 900) + 'px';
    st.perspectiveOrigin = `${g.cx}px ${g.cy}px`;
    this.wide = g.mode === 'double' ? g.pageW * 2 : g.pageW;
    this.stepPx = this.effect === 'slider' ? (g.view.w + this.wide) / 2 + 30 : this.effect === 'coverflow' ? this.wide * 0.62 : this.wide * 1.1;
    this.render();
    this.warm();
  }

  next(o) { return this.turn(1, o); }
  prev(o) { return this.turn(-1, o); }
  canTurn(step) { const t = this.pos + step; return t >= 0 && t <= this.max; }

  turn(step, { quiet = false } = {}) {
    if (!this.canTurn(step)) return false;
    this.pos += step;
    if (!quiet) this.emit('turn', { step, soft: true });
    this.emit('change', this.pos);
    if (this.reduced) { this.x = this.pos; this.render(); this.emit('settle', this.pos); } else this.wake();
    return true;
  }

  goTo(page, { animate = true } = {}) {
    const to = clamp(this.paging.posOf(clamp(page, 1, this.book.pages.length)), 0, this.max);
    if (to === this.pos) return;
    const d = to - this.pos;
    // Jump close first, then glide the last stretch, so far targets do not whirl past.
    if (Math.abs(d) > 3) this.x = to - Math.sign(d) * 2;
    this.pos = to;
    if (!animate || this.reduced) { this.x = to; this.v = 0; }
    this.emit('turn', { step: Math.sign(d), soft: true });
    this.emit('change', this.pos);
    if (!animate || this.reduced) { this.render(); this.emit('settle', this.pos); } else this.wake();
  }

  hit(px, py) {
    const dx = (px - this.g.cx) * this.dir, dy = Math.abs(py - this.g.cy);
    if (dy > this.g.pageH / 2 + 14) return null;
    if (Math.abs(dx) > this.wide / 2 && this.effect !== 'coverflow') return null;
    return { side: dx >= 0 ? 1 : -1, s: clamp(Math.abs(dx) / (this.wide / 2)), v: 0.5, step: this.effect === 'coverflow' && Math.abs(dx) > this.wide / 2 ? Math.sign(dx) : 0 };
  }

  grab(px) {
    if (this.reduced) return false;
    this.held = { px, x: this.x, last: px, t: performance.now(), vel: 0 };
    this.wake();
    return true;
  }

  drag(px) {
    const h = this.held;
    if (!h) return;
    const now = performance.now(), dt = Math.max(1, now - h.t);
    h.vel = lerp(h.vel, (px - h.last) / dt, 0.4); h.last = px; h.t = now;
    let x = h.x - ((px - h.px) / this.stepPx) * this.dir;
    if (x < 0) x *= 0.28; else if (x > this.max) x = this.max + (x - this.max) * 0.28;
    h.want = x;
    this.wake();
  }

  drop(cancel = false) {
    const h = this.held;
    if (!h) return;
    this.held = null;
    const vel = performance.now() - h.t > 90 ? 0 : (-h.vel / this.stepPx) * this.dir * 1000; // slides per second
    const travel = (h.want ?? this.x) - this.pos;
    let to = this.pos;
    if (!cancel) {
      if (Math.abs(vel) > 0.55) to = this.pos + Math.sign(vel); else if (Math.abs(travel) > 0.26) to = Math.round(h.want);
      if (Math.sign(vel) && Math.sign(vel) !== Math.sign(travel) && Math.abs(vel) > 0.55) to = this.pos;
    }
    to = clamp(to, 0, this.max);
    this.v = clamp(vel, -9, 9);
    const moved = to !== this.pos;
    if (moved) { const step = Math.sign(to - this.pos); this.pos = to; this.emit('turn', { step, soft: true }); this.emit('change', this.pos); }
    this.wake();
    return moved;
  }

  peek() {}
  dropPeek() {}

  wake() { if (!this.raf && !this.dead) { this.clock = 0; this.raf = requestAnimationFrame(this.onFrame); } }

  onFrame(now) {
    this.raf = 0;
    if (this.dead) return;
    const dt = this.clock ? Math.min(40, now - this.clock) / 1000 : 0.016;
    this.clock = now;
    const h = this.held;
    let going = true;
    if (h) this.x = lerp(this.x, h.want ?? this.x, 1 - Math.exp(-dt / 0.018));
    else {
      const w = 1000 / (clamp(this.settings.speed || 850, 250, 3000) * 0.13);
      for (let left = dt; left > 0; left -= 0.006) {
        const s = Math.min(left, 0.006);
        this.v += (-w * w * (this.x - this.pos) - 2 * w * this.v) * s;
        this.x += this.v * s;
      }
      if (Math.abs(this.x - this.pos) < 0.0006 && Math.abs(this.v) < 0.01) { this.x = this.pos; this.v = 0; going = false; }
    }
    this.render();
    if (going) this.raf = requestAnimationFrame(this.onFrame);
    else { this.emit('settle', this.pos); this.warm(); }
  }

  slide(k) {
    let s = this.slides.get(k);
    if (s) return s;
    const P = this.paging, pages = P.pages(k), box = el('div', 'fb-slide', this.root);
    s = { el: box, pages, shadow: el('div', 'fb-slide-shadow', box) };
    for (const n of pages) {
      const v = this.views.get(n), side = pages.length === 1 ? 'mid' : n === P.left(k) ? 'left' : 'right';
      const phys = side === 'mid' || this.dir > 0 ? side : side === 'left' ? 'right' : 'left';
      v.el.dataset.side = phys;
      v.el.classList.add('is-shown', 'is-live');
      v.el.classList.remove('is-board', 'is-under');
      v.setGutter(phys === 'mid' ? 'none' : phys, this.settings.shading === undefined ? 1 : +this.settings.shading);
      box.appendChild(v.el);
      v.show();
    }
    s.dim = el('div', 'fb-slide-dim', box);
    this.slides.set(k, s);
    return s;
  }

  render() {
    const { g, dir } = this;
    const [behind, ahead] = REACH[this.effect];
    const lo = Math.max(0, Math.floor(this.x) - behind), hi = Math.min(this.max, Math.ceil(this.x) + ahead);
    for (const [k, s] of this.slides) if (k < lo - 1 || k > hi + 1) { s.pages.forEach((n) => this.views.release(n)); s.el.remove(); this.slides.delete(k); }
    for (let k = lo; k <= hi; k++) {
      const s = this.slide(k), d = k - this.x, w = s.pages.length * g.pageW;
      s.el.classList.add('is-on');
      for (const n of [s.shadow, s.dim]) { n.style.width = w + 'px'; n.style.left = -w / 2 + 'px'; }
      const { t, dim, z, hide } = this.pose(d, w);
      s.el.style.transform = `translate3d(${g.cx}px, ${g.cy}px, 0) ${t}`;
      s.el.style.zIndex = z;
      s.el.style.visibility = hide ? 'hidden' : 'visible';
      s.dim.style.opacity = dim.toFixed(3);
      const front = Math.abs(d) < 0.5;
      s.el.toggleAttribute('inert', !front);
    }
    const total = Math.max(1, this.max);
    this.emit('frame', { turned: clamp(this.x / total), f0: 1, fN: 0 });
    void dir;
  }

  pose(d, w) {
    const a = Math.abs(d), D = this.dir;
    if (this.effect === 'slider') return { t: `translate3d(${(d * this.stepPx * D).toFixed(2)}px,0,0)`, dim: 0, z: 1, hide: a >= 1 };
    if (this.effect === 'coverflow') {
      const near = Math.min(1, a), sign = Math.sign(d);
      const x = sign * (smooth(near) * w * 0.66 + Math.max(0, a - 1) * w * 0.3) * D;
      return { t: `translate3d(${x.toFixed(2)}px,0,${(-smooth(near) * w * 0.42 - Math.max(0, a - 1) * w * 0.12).toFixed(2)}px) rotateY(${(-sign * smooth(near) * 48 * D).toFixed(3)}deg)`, dim: Math.min(0.55, near * 0.16 + Math.max(0, a - 1) * 0.1), z: 100 - Math.round(a * 10), hide: a > 4.2 };
    }
    // cards: the top one is thrown aside, the next ones rise
    if (d < 0) {
      const k = Math.min(1, -d), far = (this.g.view.w / 2 + w) * k;
      return { t: `translate3d(${(-far * D).toFixed(2)}px,${(k * k * 18).toFixed(2)}px,0) rotate(${(-k * 9 * D).toFixed(3)}deg)`, dim: 0, z: 200, hide: d <= -1 };
    }
    const depth = Math.min(3, d);
    return { t: `translate3d(0,${(depth * this.g.pageH * 0.044).toFixed(2)}px,0) scale(${(1 - depth * 0.045).toFixed(4)})`, dim: depth * 0.07, z: 100 - Math.ceil(d), hide: d > 3 };
  }

  warm() { const P = this.paging, l = []; for (const d of [0, 1, -1, 2, -2, 3]) l.push(...P.pages(this.pos + d)); this.images.prefetch([...new Set(l)]); }
}
