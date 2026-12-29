/** Continuous vertical reading. Uses the browser's own scrolling, so it feels native on phones. */
import { Emitter, el, reducedMotion } from './base.js';
import { clamp } from './geometry.js';

export class ScrollEngine extends Emitter {
  constructor(ctx) { super(); Object.assign(this, ctx); this.effect = 'scroll'; this.pos = 0; this.native = true; }

  mount() {
    this.root = el('div', 'fb-scroll', this.host);
    this.root.tabIndex = -1;
    this.inner = el('div', 'fb-scroll-in', this.root);
    this.root.addEventListener('scroll', () => { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.onScroll(); }); }, { passive: true });
  }
  unmount() { this.dead = true; cancelAnimationFrame(this.raf); this.root.remove(); }

  get page() { return this.pos + 1; }
  get visible() { return [this.page]; }
  get max() { return this.book.pages.length - 1; }
  get busy() { return false; }

  layout(g) {
    const old = this.g, keep = old ? (this.root.scrollTop + old.view.h / 2 - old.top) / this.rowH : (this.book.start || 1) - 0.5;
    this.g = g;
    const gap = this.gap = clamp(g.pageW * 0.022, 8, 22);
    this.rowH = g.pageH + gap;
    this.g.top = g.pad?.top ?? 24;
    const n = this.book.pages.length;
    this.inner.style.width = g.pageW + 'px';
    this.inner.style.height = this.g.top + n * this.rowH - gap + (g.pad?.bottom ?? 24) + 'px';
    this.root.style.setProperty('--ph', g.pageH + 'px'); this.root.style.setProperty('--pw', g.pageW + 'px');
    this.sig = null;
    this.quiet = true;
    this.root.scrollTop = Math.max(0, keep * this.rowH + this.g.top - g.view.h / 2);
    if (!old) { this.pos = clamp((this.book.start || 1) - 1, 0, this.max); this.root.scrollTop = this.offsetOf(this.pos); }
    this.window();
    requestAnimationFrame(() => { this.quiet = false; });
  }

  offsetOf(i) { const free = this.g.view.h - this.g.pageH; return i === 0 ? 0 : Math.max(0, this.g.top + i * this.rowH - Math.max(this.gap, free / 2)); }

  onScroll() {
    if (this.dead) return;
    const mid = this.root.scrollTop + this.g.view.h * 0.45 - this.g.top;
    const end = this.root.scrollTop + this.g.view.h >= this.inner.offsetHeight - 2;
    const p = end ? this.max : this.root.scrollTop < 4 ? 0 : clamp(Math.floor(mid / this.rowH), 0, this.max);
    this.window();
    const span = this.inner.offsetHeight - this.g.view.h;
    this.emit('frame', { turned: span > 0 ? clamp(this.root.scrollTop / span) : 0, f0: 1, fN: 0 });
    if (p !== this.pos) { this.pos = p; if (!this.quiet) this.emit('change', p); clearTimeout(this.st); this.st = setTimeout(() => this.emit('settle', this.pos), 180); }
  }

  /** Keep only the pages near the viewport in the document. */
  window() {
    const top = this.root.scrollTop, h = this.g.view.h;
    const a = clamp(Math.floor((top - h - this.g.top) / this.rowH), 0, this.max), b = clamp(Math.ceil((top + h * 2) / this.rowH), 0, this.max);
    const sig = a + '-' + b + '-' + this.g.pageW;
    if (sig === this.sig) return;
    this.sig = sig;
    for (const node of [...this.inner.children]) { const i = +node.dataset.n - 1; if (i < a || i > b) { node.remove(); this.views.release(i + 1); } }
    for (let i = a; i <= b; i++) {
      const v = this.views.get(i + 1);
      v.el.classList.add('is-shown', 'is-live'); v.el.classList.remove('is-board', 'is-under');
      v.el.dataset.side = 'mid';
      v.setGutter('none', 0);
      v.el.style.height = this.g.pageH + 'px';
      v.el.style.transform = `translate3d(0, ${this.g.top + i * this.rowH}px, 0)`;
      if (v.el.parentNode !== this.inner) this.inner.appendChild(v.el);
      v.show();
    }
    const l = []; for (let i = b + 1; i <= Math.min(this.max, b + 2); i++) l.push(i + 1);
    this.images.prefetch(l);
  }

  canTurn(step) { const t = this.pos + step; return t >= 0 && t <= this.max; }
  next() { return this.turn(1); }
  prev() { return this.turn(-1); }
  turn(step) { if (!this.canTurn(step)) return false; this.goTo(this.page + step); return true; }
  goTo(page, { animate = true } = {}) {
    const i = clamp(page - 1, 0, this.max), y = this.offsetOf(i);
    const near = Math.abs(i - this.pos) <= 3;
    this.root.scrollTo({ top: y, behavior: animate && near && !reducedMotion() ? 'smooth' : 'instant' });
  }
  hit() { return null; }
  grab() { return false; } drag() {} drop() {} peek() {} dropPeek() {}
}
