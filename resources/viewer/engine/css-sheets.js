/** Fallback for browsers without WebGL2: rigid sheets turned with CSS 3D transforms. */
import { el } from './base.js';

export class CssSheets {
  constructor(engine) {
    this.e = engine;
    this.box = el('div', 'fb-css3d', engine.root);
    this.nodes = new Map();
  }

  draw(live) {
    const { g, dir, images } = this.e;
    this.box.style.perspective = g.pageW * 5 + 'px';
    const seen = new Set();
    live.forEach((s, z) => {
      const key = `${s.i}:${s.front}:${s.back}`;
      seen.add(key);
      let n = this.nodes.get(key);
      if (!n) {
        n = el('div', 'fb-css3d-sheet', this.box);
        for (const [face, page] of [['front', s.front], ['back', s.back]]) {
          const f = el('div', 'fb-css3d-face is-' + face, n);
          if (page) images.load(page, 'm', true).then((img) => { f.style.backgroundImage = `url("${img.src}")`; }).catch(() => {});
          n[face] = f;
        }
        this.nodes.set(key, n);
      }
      const a = -180 * s.t * dir;
      n.style.width = s.w + 'px'; n.style.height = s.h + 'px'; n.style.top = -s.h / 2 + 'px';
      n.style.left = dir > 0 ? '0' : -s.w + 'px';
      n.style.transformOrigin = dir > 0 ? '0 50%' : '100% 50%';
      n.style.transform = `rotateY(${a}deg)`;
      n.style.zIndex = String(s.t > 0.5 ? 10 + z : 40 - z);
      const dark = Math.sin(Math.PI * s.t);
      n.front.style.filter = `brightness(${1 - dark * 0.22})`;
      n.back.style.filter = `brightness(${1 - dark * 0.38})`;
    });
    for (const [k, n] of this.nodes) if (!seen.has(k)) { n.remove(); this.nodes.delete(k); }
  }

  destroy() { this.box.remove(); }
}
