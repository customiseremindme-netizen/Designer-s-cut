/** Shared plumbing for every page effect. */
export class Emitter {
  constructor() { this._h = {}; }
  on(e, f) { (this._h[e] ||= []).push(f); return () => { this._h[e] = this._h[e].filter((x) => x !== f); }; }
  emit(e, ...a) { (this._h[e] || []).slice().forEach((f) => f(...a)); }
}

export const el = (tag, cls, parent) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (parent) parent.appendChild(n);
  return n;
};

/**
 * Which pages sit side by side at each position.
 * double: with a cover, page 1 stands alone, then 2-3, 4-5... single: one page per position.
 */
export class Paging {
  constructor(count, mode, cover) { this.n = count; this.mode = mode; this.cover = cover; }
  valid(p) { return p >= 1 && p <= this.n ? p : 0; }
  right(k) { return this.valid(this.mode === 'single' ? k + 1 : this.cover ? 2 * k + 1 : 2 * k + 2); }
  left(k) { return this.mode === 'single' ? 0 : this.valid(this.cover ? 2 * k : 2 * k + 1); }
  get max() { return this.mode === 'single' ? this.n - 1 : this.cover ? Math.floor(this.n / 2) : Math.ceil(this.n / 2) - 1; }
  posOf(p) { return this.mode === 'single' ? p - 1 : this.cover ? Math.floor(p / 2) : Math.floor((p - 1) / 2); }
  pages(k) { return [this.left(k), this.right(k)].filter(Boolean); }
  front(i) { return this.right(i); }
  back(i) { return this.mode === 'single' ? 0 : this.left(i + 1); }
}

/** Fit the book into the free area of the stage and decide between one and two pages. */
export function fitBook(area, ratio, { layout = 'auto', overhang = 0, extra = 0 } = {}) {
  const fit = (cols) => {
    const h = Math.min(area.h / (1 + overhang * 2), (area.w - extra) / (cols * ratio + overhang));
    return { h, w: h * ratio };
  };
  const one = fit(1), two = fit(2);
  const mode = layout === 'single' || layout === 'double' ? layout : two.h >= one.h * 0.7 ? 'double' : 'single';
  const s = mode === 'double' ? two : one;
  return { mode, pageW: Math.max(40, Math.floor(s.w)), pageH: Math.max(40, Math.floor(s.h)) };
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
