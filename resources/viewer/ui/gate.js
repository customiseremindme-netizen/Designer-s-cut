/** Screens that stand between the reader and the pages: password, and the reader form. */
import { h } from './dom.js';
import { dialog } from './dialogs.js';
import { form, post } from './form.js';
import { iLockSimple } from '../../shared/icons.js';

export function passwordScreen(app, lock, opened) {
  const t = app.t;
  const box = h('div.fv-lock', {}, h('div.fv-lock-card', {},
    app.brand.logo ? h('img.fv-lock-logo', { src: app.brand.logo, alt: app.brand.name || '' }) : h('i.fv-lock-ico', { html: iLockSimple }),
    h('h1', { text: app.book.title || t('passTitle') }), h('p', { text: lock.hint || t('passText') }),
    form(app, [{ key: 'password', required: true }], {
      submit: t('unlock'),
      onsubmit: async (v, { flag }) => {
        try { const r = await post(lock.url, { book: app.book.id, password: v.password }); box.classList.add('is-out'); setTimeout(() => { box.remove(); opened(r.data); }, app.reduced ? 0 : 240); }
        catch (e) { if (e.status === 403) flag('password', t('wrongPass')); else if (e.status === 429) flag('password', t('tooMany')); else throw e; }
      }
    })));
  app.root.append(box);
  if (matchMedia('(pointer: fine)').matches && !app.embedded) box.querySelector('input').focus();
}

export class Gate {
  constructor(app, cfg) {
    this.app = app; this.cfg = cfg?.enabled ? cfg : null;
    this.key = 'fv-gate-' + app.book.id;
    try { this.passed = !!localStorage.getItem(this.key); } catch { this.passed = false; }
  }
  /** True when the reader may go on. Otherwise the form opens and `then` runs after it is sent. */
  check(when, page, then) {
    const c = this.cfg;
    if (!c || this.passed || this.skipped || c.when !== when) return true;
    if (when === 'page' && page < (+c.page || 3)) return true;
    this.ask(then);
    return false;
  }
  ask(then) {
    if (this.open) return;
    const { app, cfg: c } = this, t = app.t;
    this.open = true;
    const fields = (c.fields?.length ? c.fields : [{ key: 'name', required: true }, { key: 'email', required: true }]).map((f) => ({ ...f, label: f.label || t(f.key) }));
    const d = dialog(app, 'is-gate', (close) => h('div', {}, h('h2', { text: c.title || t('gateTitle') }), h('p', { text: c.text || t('gateText') }), form(app, fields, {
      submit: c.button || t('continue'), consent: c.consent || '',
      extra: c.skippable && c.when !== 'download' ? h('button.fv-link', { type: 'button', onclick: () => { this.skipped = true; close(); } }, t('skip')) : '',
      onsubmit: async (v) => {
        if (app.data.api?.lead) await post(app.data.api.lead, { book: app.book.id, kind: 'gate', values: v, page: app.pages?.[0] || 1, visit: app.track.id });
        this.passed = true; try { localStorage.setItem(this.key, '1'); } catch { /* private window */ }
        close(); then?.();
      }
    })), { dismiss: c.when === 'download', label: c.title || t('gateTitle'), onclose: () => { this.open = false; } });
    return d;
  }
}
