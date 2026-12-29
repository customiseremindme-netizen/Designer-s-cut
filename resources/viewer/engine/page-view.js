/**
 * One page at rest: image, spine shading, and a layer for links, products, video and search marks.
 * Views are cached so moving between pages never rebuilds what is already on screen.
 */
import { el } from './base.js';
import { gutterCss } from './gutter.js';

export class PageViews {
  constructor({ book, images, onLayer }) {
    Object.assign(this, { book, images, onLayer });
    this.map = new Map();
    this.hd = false;
  }
  get(n) {
    let v = this.map.get(n);
    if (!v) this.map.set(n, (v = new PageView(n, this)));
    return v;
  }
  release(n) { const v = this.map.get(n); if (v) { v.dispose(); this.map.delete(n); } }
  each(f) { this.map.forEach(f); }
  clear() { this.map.forEach((v) => { v.dispose(); v.el.remove(); }); this.map.clear(); }
}

class PageView {
  constructor(n, owner) {
    this.n = n; this.o = owner;
    const p = owner.book.pages[n - 1];
    this.el = el('div', 'fb-page');
    this.el.dataset.n = n;
    this.el.setAttribute('role', 'group');
    this.el.setAttribute('aria-roledescription', 'page');
    this.el.setAttribute('aria-label', owner.book.pageLabel ? owner.book.pageLabel(n) : 'Page ' + n);
    this.paper = el('div', 'fb-paper', this.el);
    if (p.s) this.paper.style.backgroundImage = `url("${p.s}")`;
    this.img = el('img', 'fb-img', this.paper);
    this.img.alt = p.alt || '';
    this.img.draggable = false;
    this.img.decoding = 'sync';
    this.gutter = el('div', 'fb-gutter', this.paper);
    this.layer = el('div', 'fb-layer', this.el);
  }

  show() {
    if (!this.loaded) {
      const ready = this.o.images.ready(this.n, 'm');
      const put = (img) => { this.img.src = img.src; this.img.classList.add('is-in'); this.loaded = true; };
      if (ready) { this.img.classList.add('is-quick'); put(ready); }
      else this.o.images.load(this.n, 'm', true).then(put).catch(() => this.el.classList.add('is-broken'));
    }
    if (!this.layered) { this.layered = true; this.o.onLayer?.(this); }
    if (this.o.hd) this.sharpen();
  }

  /** Swap in the large image once the reader zooms. */
  sharpen() {
    if (this.sharp) return;
    this.sharp = true;
    this.o.images.load(this.n, 'l', true).then((img) => {
      this.big = el('img', 'fb-img is-big is-in', this.paper);
      this.big.alt = ''; this.big.draggable = false; this.big.src = img.src;
      this.paper.insertBefore(this.big, this.gutter);
    }).catch(() => { this.sharp = false; });
  }

  setGutter(side, k) {
    const key = side + k;
    if (this.gk === key) return;
    this.gk = key;
    this.gutter.style.background = k > 0 && side !== 'none' ? gutterCss(side, k) : 'none';
  }

  refresh() { this.layered = false; this.layer.replaceChildren(); if (this.el.isConnected) { this.layered = true; this.o.onLayer?.(this); } }

  dispose() { this.layer.replaceChildren(); this.layered = false; }
}
