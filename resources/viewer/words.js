/** Selecting and copying the words printed on a page. They lie over the picture, invisible, in the same place. */
import { h } from './ui/dom.js';
import { iCopy } from '../shared/icons.js';

let pen; const width = (s) => { pen ||= document.createElement('canvas').getContext('2d'); pen.font = '100px sans-serif'; return pen.measureText(s).width / 100; };

export class Words {
  constructor(app) {
    this.app = app; this.on = false;
    const { signal } = app.off;
    document.addEventListener('selectionchange', () => { if (this.on) { clearTimeout(this.timer); this.timer = setTimeout(() => this.offer(), 120); } }, { signal });
    app.root.addEventListener('copy', (e) => { const s = this.on && this.text(); if (s) { e.preventDefault(); e.clipboardData.setData('text/plain', s); } }, { signal });
    this.btn = h('button.fv-copyfloat', { type: 'button', hidden: true, onpointerdown: (e) => e.preventDefault(), onclick: () => this.copy() }, h('i', { html: iCopy }), h('span', { text: app.t('copy') }));
    app.root.append(this.btn);
  }

  toggle(on = !this.on) {
    if (on === this.on) return;
    const { app } = this;
    this.on = on; app.stage.still = on; app.root.classList.toggle('is-selecting', on);
    if (on) { app.notes.stop(); app.play(false); app.toast(app.t('selectHint'), 3200); } else { getSelection()?.removeAllRanges(); this.btn.hidden = true; }
    app.views.each((v) => this.draw(v)); app.refreshTool('select');
  }

  async draw(v) {
    v.layer.querySelector('.fv-words')?.remove();
    if (!this.on) return;
    const text = await this.app.loadText(), p = text.find((x) => x.n === v.n);
    if (!this.on || !p?.t?.length || v.layer.querySelector('.fv-words')) return;
    const { ratio } = this.app.book;
    v.layer.append(h('div.fv-words', { 'aria-hidden': 'true' }, p.t.map(([s, x, y, w, hh]) => h('span', { dir: 'auto', 'data-y': y, 'data-h': hh, text: s, style: { left: x * 100 + '%', top: y * 100 + '%', fontSize: `calc(var(--ph) * ${hh})`, transform: `scaleX(${((w * ratio) / ((width(s) || 1) * hh)).toFixed(4)})` } }))));
  }

  /** The selected words: one line of the page is one line of text. */
  text() {
    const s = getSelection();
    if (!s?.rangeCount || s.isCollapsed || !this.app.root.contains(s.anchorNode)) return '';
    let out = '', last = null;
    for (const n of s.getRangeAt(0).cloneContents().querySelectorAll('.fv-words span, span[data-y]')) { if (!n.textContent) continue; const y = +n.dataset.y; if (last !== null) out += Math.abs(y - last) < n.dataset.h * 0.5 ? ' ' : '\n'; out += n.textContent; last = y; }
    return out || s.toString();
  }

  /** A copy button beside the selection. */
  offer() {
    const { btn, app } = this, s = this.on && this.text();
    btn.hidden = !s;
    if (!s) return;
    const r = getSelection().getRangeAt(0).getBoundingClientRect(), o = app.root.getBoundingClientRect(), w = btn.offsetWidth, hh = btn.offsetHeight, touch = matchMedia('(pointer: coarse)').matches;
    const under = touch || r.top - o.top < hh + 70; // phones show their own menu above the words
    btn.style.left = Math.max(8, Math.min(o.width - w - 8, r.left - o.left + r.width / 2 - w / 2)) + 'px';
    btn.style.top = Math.max(8, Math.min(o.height - hh - 8, under ? r.bottom - o.top + (touch ? 26 : 10) : r.top - o.top - hh - 10)) + 'px';
  }

  async copy() {
    const { app } = this, s = this.text();
    if (!s) return;
    try { await navigator.clipboard.writeText(s); } catch { document.execCommand('copy'); }
    getSelection().removeAllRanges(); this.btn.hidden = true; app.toast(app.t('copied'));
  }
}
