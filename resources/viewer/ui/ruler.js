/**
 * The page ruler: every tick is a page, the blade marks where you are. It follows the
 * paper while a page is turning, shows a preview on hover, and jumps on release.
 */
import { h } from './dom.js';
import { clamp } from '../engine/geometry.js';

export class Ruler {
  constructor(app) {
    this.app = app;
    this.el = h('div.fv-ruler', { role: 'slider', tabindex: 0, 'aria-label': app.t('goTo'), 'aria-valuemin': 1 });
    this.svg = h('div.fv-ruler-ticks', { 'aria-hidden': 'true' });
    this.blade = h('div.fv-blade', { 'aria-hidden': 'true' });
    this.bubble = h('div.fv-bubble', { 'aria-hidden': 'true' }, this.thumbs = h('div.fv-bubble-pages'), this.label = h('div.fv-bubble-label'));
    this.el.append(this.svg, this.blade, this.bubble);
    this.el.addEventListener('pointerdown', (e) => this.start(e));
    this.el.addEventListener('pointermove', (e) => this.over(e));
    this.el.addEventListener('pointerup', (e) => this.finish(e));
    this.el.addEventListener('pointercancel', () => this.leave());
    this.el.addEventListener('pointerleave', () => { if (!this.held) this.leave(); });
    this.el.addEventListener('keydown', (e) => this.key(e));
    new ResizeObserver(() => this.draw()).observe(this.el);
  }

  get paging() { return this.app.paging; }
  get rtl() { return this.app.settings.direction === 'rtl'; }
  x(k) { const f = this.max ? k / this.max : 0; return (this.rtl ? 1 - f : f) * this.w; }

  draw() {
    const P = this.paging;
    if (!P) return;
    this.w = this.el.clientWidth; this.max = P.max;
    if (!this.w) return;
    const n = this.max + 1, gap = this.w / Math.max(1, this.max);
    const every = [1, 2, 5, 10, 20, 50, 100].find((s) => gap * s >= 5) || 200;
    const label = [1, 2, 5, 10, 20, 25, 50, 100, 200].find((s) => s >= every && gap * s >= 46) || this.max;
    const mid = label % 2 === 0 && gap * (label / 2) >= 9 ? label / 2 : 0;
    const parts = every > 1 ? 0 : gap >= 56 ? 10 : gap >= 30 ? 5 : gap >= 14 ? 2 : 0; // finer divisions when pages are few
    let fine = '', small = '', big = '', text = '';
    if (parts) for (let i = 0; i < this.max * parts; i++) if (i % parts) fine += `M${((i / parts) * gap).toFixed(1)} 0V${parts === 10 && i % 5 === 0 ? 6 : 4}`;
    for (let k = 0; k < n; k += every) {
      const x = this.x(k).toFixed(1), end = k === 0 || k === this.max;
      if (k % label === 0 || end) big += `M${x} 0V13`; else if (mid && k % mid === 0) small += `M${x} 0V10`; else small += `M${x} 0V${parts ? 9 : 6}`;
      if ((k % label === 0 && this.w - this.x(k) > 18 && gap * (this.max - k) > 30) || k === 0) text += `<text x="${x}" y="25" text-anchor="${k === 0 ? (this.rtl ? 'end' : 'start') : 'middle'}">${P.pages(k)[0]}</text>`;
    }
    if (this.max % every) big += `M${this.x(this.max).toFixed(1)} 0V13`;
    text += `<text x="${this.x(this.max).toFixed(1)}" y="25" text-anchor="${this.rtl ? 'start' : 'end'}">${P.n}</text>`;
    const marks = (this.app.book.outline || []).filter((o) => !o.level && o.page > 1).slice(0, 60).map((o) => `<circle cx="${this.x(P.posOf(clamp(o.page, 1, P.n))).toFixed(1)}" cy="-4" r="1.6"/>`).join('');
    const kept = this.app.saved.on ? this.app.saved.pages.map((p) => { const x = this.x(P.posOf(clamp(p, 1, P.n))); return `<path class="k" d="M${(x - 3.5).toFixed(1)} -8h7v10l-3.5 -3l-3.5 3z"/>`; }).join('') : '';
    this.svg.innerHTML = `<svg width="${this.w}" height="34" viewBox="0 -8 ${this.w} 34" overflow="visible"><path class="f" d="${fine}"/><path class="s" d="${small}"/><path class="b" d="${big}"/>${marks}${kept}${text}</svg>`;
    this.el.setAttribute('aria-valuemax', P.n);
    this.move(this.last ?? 0);
  }

  /** f: how far through the book, 0..1, continuous while a page is in the air */
  move(f) { this.last = f; if (this.w && !this.held) this.blade.style.transform = `translate3d(${((this.rtl ? 1 - f : f) * this.w).toFixed(1)}px,0,0)`; }

  update(pages) {
    this.el.setAttribute('aria-valuenow', pages[0]);
    this.el.setAttribute('aria-valuetext', this.app.t('pageOf', { n: pages.join('–'), total: this.paging.n }));
  }

  posAt(e) { const r = this.el.getBoundingClientRect(); let f = clamp((e.clientX - r.left) / r.width); if (this.rtl) f = 1 - f; return Math.round(f * this.max); }

  start(e) { if (e.button) return; e.preventDefault(); this.el.focus({ preventScroll: true }); this.held = true; this.el.setPointerCapture(e.pointerId); this.el.classList.add('is-held'); this.over(e); }

  over(e) {
    if (!this.paging) return;
    if (!this.held && e.pointerType !== 'mouse') return;
    const k = this.posAt(e);
    if (this.held) this.blade.style.transform = `translate3d(${this.x(k)}px,0,0)`;
    this.show(k);
  }

  show(k) {
    this.el.classList.add('is-open');
    if (k !== this.at) {
      this.at = k;
      const { app } = this, pages = this.paging.pages(k), order = this.rtl ? pages.slice().reverse() : pages;
      this.thumbs.replaceChildren(...order.map((n) => h('img', { src: app.book.pages[n - 1].s, alt: '', draggable: 'false', style: { aspectRatio: String(app.book.ratio) } })));
      const c = app.chapterAt(pages[pages.length - 1]);
      this.label.replaceChildren(h('b', { text: pages.join('–') }), c ? h('span', { text: c.title }) : '');
    }
    const half = this.bubble.offsetWidth / 2, x = this.x(k), r = this.el.getBoundingClientRect(), vw = document.documentElement.clientWidth;
    const min = half + 8 - r.left, max = vw - half - 8 - r.left;
    this.bubble.style.transform = `translate3d(${clamp(x, min, Math.max(min, max)) - half}px,0,0)`;
  }

  finish(e) { if (!this.held) return; const k = this.posAt(e); this.held = false; this.leave(); this.app.goTo(this.paging.pages(k)[0], 'ruler'); }
  leave() { this.held = false; this.at = null; this.el.classList.remove('is-open', 'is-held'); this.move(this.last ?? 0); }

  key(e) {
    const step = { ArrowRight: this.rtl ? -1 : 1, ArrowLeft: this.rtl ? 1 : -1, PageDown: 5, PageUp: -5 }[e.key];
    if (e.key === 'Home') this.app.goTo(1); else if (e.key === 'End') this.app.goTo(this.paging.n);
    else if (Math.abs(step) === 1) this.app.turn(step); else if (step) this.app.goTo(this.paging.pages(clamp(this.app.pos + step, 0, this.max))[0]); else return;
    e.preventDefault(); e.stopPropagation();
  }
}
