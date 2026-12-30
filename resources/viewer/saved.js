/** Pages a reader wants to find again, kept in their own browser. */
import { h } from './ui/dom.js';
import { readJson, write } from './store.js';

export class Saved {
  constructor(app) {
    this.app = app; this.key = app.data.preview ? '' : 'fv-saved-' + app.book.id;
    const n = app.book.pages.length, was = this.key && readJson(this.key);
    this.pages = Array.isArray(was) ? was.filter((p) => Number.isInteger(p) && p > 0 && p <= n) : [];
  }
  get on() { return this.app.settings.controls.saved !== false; }
  /** The saved page among these, if there is one. */
  among(list) { return this.on ? this.pages.find((p) => list.includes(p)) : undefined; }
  toggle() {
    const { app } = this, now = app.pages, was = this.among(now);
    this.pages = was ? this.pages.filter((p) => !now.includes(p)) : [...this.pages, now[0]].sort((a, b) => a - b);
    if (this.key) write(this.key, this.pages.length ? JSON.stringify(this.pages) : null);
    if (!was) app.toast(app.t('pageSaved'));
    this.fresh = was ? 0 : now[0];
    app.views.each((v) => this.draw(v)); app.ruler?.draw(); app.refreshTool('save'); app.panels.refreshPages();
    // The first saved page brings a list to open, even where the page overview is switched off.
    if (app.settings.controls.thumbs === false) { app.buildChrome(); app.measure(false); app.ruler?.draw(); app.changed(true); }
  }
  /** The ribbon that hangs from a saved page. */
  draw(v) {
    v.layer.querySelector('.fv-ribbon')?.remove();
    if (this.on && this.pages.includes(v.n)) { v.layer.append(h('i.fv-ribbon' + (this.fresh === v.n ? '.is-new' : ''), { 'aria-hidden': 'true' })); if (this.fresh === v.n) this.fresh = 0; }
  }
}
