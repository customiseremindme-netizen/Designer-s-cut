/** The side drawer: pages, contents, search, share and the enquiry list. A bottom sheet on phones. */
import { h, button, fold } from './dom.js';
import { waLink } from './hotspots.js';
import { productImage } from './dialogs.js';
import { form, post } from './form.js';
import { qrSvg, saveQr } from '../../shared/qr.js';
import { iX, iCopy, iCheck, iWhatsappLogo, iFacebookLogo, iXLogo, iLinkedinLogo, iEnvelopeSimple, iDownloadSimple, iShareFat, iCode, iTrash, iPlus, iMinus, iCaretRight, iCaretLeft } from '../../shared/icons.js';

export class Panels {
  constructor(app) {
    this.app = app;
    this.el = h('aside.fv-panel', { 'aria-hidden': 'true', inert: true });
    this.head = h('header', {}, this.title = h('h2', { tabindex: -1 }), button('fv-x', iX, app.t('close'), () => this.close(), { 'data-tip': null }));
    this.body = h('div.fv-panel-body');
    this.el.append(h('div.fv-grab', { 'aria-hidden': 'true' }), this.head, this.body);
    this.swipe();
  }

  open(name) {
    if (this.name === name) return this.close();
    this.name = name;
    const t = this.app.t, view = { pages: ['pages', () => this.pages()], contents: ['contents', () => this.contents()], search: ['search', () => this.search()], share: ['share', () => this.share()], list: ['list', () => this.list()], notes: ['notes', () => this.app.notes.panel()], menu: ['menu', () => this.menu()], keys: ['shortcuts', () => this.keys()] }[name];
    this.title.textContent = t(view[0]);
    this.body.className = 'fv-panel-body is-' + name;
    this.body.replaceChildren(view[1]());
    this.body.scrollTop = 0;
    this.el.removeAttribute('inert'); this.el.setAttribute('aria-hidden', 'false'); this.el.setAttribute('aria-label', t(view[0]));
    this.app.root.classList.add('has-panel');
    this.app.panelChanged(name);
    const first = name === 'search' ? this.body.querySelector('input') : null;
    if (first) first.focus({ preventScroll: true }); else this.title.focus({ preventScroll: true });
    if (name === 'pages') this.reveal();
  }

  close() {
    if (!this.name) return;
    this.name = null;
    this.el.setAttribute('inert', ''); this.el.setAttribute('aria-hidden', 'true');
    this.app.root.classList.remove('has-panel');
    this.app.panelChanged(null);
    this.app.clearMarks();
  }

  /** On phones a chosen page closes the sheet so it can be seen. */
  picked(page, why) { this.app.goTo(page, why); if (this.app.small) this.close(); }

  swipe() {
    let y0 = null, dy = 0;
    this.el.addEventListener('touchstart', (e) => { if (this.app.small && (this.body.scrollTop <= 0 || this.head.contains(e.target))) { y0 = e.touches[0].clientY; dy = 0; } }, { passive: true });
    this.el.addEventListener('touchmove', (e) => { if (y0 === null) return; dy = Math.max(0, e.touches[0].clientY - y0); if (dy > 6) this.el.style.transform = `translate3d(0,${dy}px,0)`; }, { passive: true });
    this.el.addEventListener('touchend', () => { if (y0 === null) return; y0 = null; this.el.style.transform = ''; if (dy > 90) this.close(); });
  }

  // ------------------------------------------------------------------ pages

  pages() {
    const { app } = this, P = app.paging, rtl = app.settings.direction === 'rtl', sheet = () => h('div.fv-thumbs' + (P.mode === 'double' ? '.is-spreads' : '')), grid = sheet(), saved = app.saved.on ? app.saved.pages : [];
    const thumb = (k, kept) => {
      const list = P.pages(k), order = rtl ? list.slice().reverse() : list;
      return h('button.fv-thumb' + (list.length === 1 && P.mode === 'double' ? '.is-one' : ''), { type: 'button', 'data-k': k, 'aria-label': app.t('page', { n: list.join('–') }), onclick: () => this.picked(kept || list[0], 'pages') },
        h('span.fv-thumb-pages', {}, list.some((n) => saved.includes(n)) ? h('i.fv-flag') : '', order.map((n) => h('img', { src: app.book.pages[n - 1].s, alt: '', loading: 'lazy', decoding: 'async', style: { aspectRatio: String(app.book.ratio) } }))), h('span', { text: list.join('–') }));
    };
    const all = app.settings.controls.thumbs !== false;
    if (all) for (let k = 0; k <= P.max; k++) grid.append(thumb(k));
    this.grid = grid;
    this.mark();
    if (!saved.length) return grid;
    const kept = sheet(); for (const n of saved) kept.append(thumb(P.posOf(n), n));
    return h('div', {}, h('h3', { text: app.t('savedPages') }), kept, all ? [h('h3.is-next', { text: app.t('pages') }), grid] : '');
  }
  /** The same panel again, where it was. */
  repaint(name, view) { if (this.name !== name) return; const y = this.body.scrollTop, held = this.body.contains(document.activeElement); this.body.replaceChildren(view()); this.body.scrollTop = y; if (held) this.title.focus({ preventScroll: true }); }
  refreshPages() { this.repaint('pages', () => this.pages()); }
  refreshNotes() { this.repaint('notes', () => this.app.notes.panel()); }
  mark() { if (this.name === 'pages' || this.grid) for (const n of this.grid?.children || []) n.toggleAttribute('aria-current', +n.dataset.k === this.app.pos); if (this.toc) this.markToc(); }
  reveal() { this.grid?.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' }); }

  // ------------------------------------------------------------------ contents

  contents() {
    const { app } = this;
    this.toc = h('ol.fv-toc', {}, app.book.outline.map((o, i) => h('li', { 'data-level': Math.min(o.level || 0, 3), 'data-i': i }, h('button', { type: 'button', onclick: () => this.picked(o.page, 'contents') }, h('span', { text: o.title }), h('i', { text: o.page })))));
    this.markToc();
    return this.toc;
  }
  markToc() { const c = this.app.chapterAt(this.app.pages[this.app.pages.length - 1]); for (const n of this.toc.children) n.toggleAttribute('aria-current', c && +n.dataset.i === c.i); }

  // ------------------------------------------------------------------ search

  search() {
    const { app } = this, t = app.t;
    const info = h('p.fv-note', { role: 'status' }), list = h('div.fv-hits');
    const input = h('input', { type: 'search', placeholder: t('searchHint'), 'aria-label': t('search'), value: this.q || '', autocomplete: 'off', enterkeyhint: 'search' });
    let timer;
    const run = async () => {
      const q = this.q = input.value.trim();
      if (q.length < 2) { list.replaceChildren(); info.textContent = ''; app.clearMarks(); return; }
      info.textContent = app.text ? '' : t('searching');
      const text = await app.loadText();
      if (q !== this.q) return;
      const { hits, total } = find(text, q);
      app.setMarks(hits);
      info.textContent = !total ? t('noResults', { q }) : total === 1 ? t('oneResult') : t('results', { n: total });
      list.replaceChildren(...hits.slice(0, 120).map((hit) => h('button.fv-hit', { type: 'button', onclick: () => this.picked(hit.page, 'search') },
        h('img', { src: app.book.pages[hit.page - 1].s, alt: '', loading: 'lazy', style: { aspectRatio: String(app.book.ratio) } }),
        h('span', {}, h('b', { text: t('page', { n: hit.page }) }), hit.lines.slice(0, 3).map((l) => h('span.fv-snip', {}, l.a, h('mark', { text: l.b }), l.c))))));
      clearTimeout(this.qLog); this.qLog = setTimeout(() => app.track.event('search', total ? hits[0].page : 0, q.slice(0, 80)), 1200);
    };
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 160); });
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') list.querySelector('button')?.click(); if (e.key === 'Escape') this.close(); });
    if (this.q) run();
    return h('div', {}, h('div.fv-searchbox', {}, input), info, list);
  }

  // ------------------------------------------------------------------ share

  share() {
    const { app } = this, t = app.t, { book, brand } = app;
    const at = h('input', { type: 'checkbox' }), url = () => app.shareUrl(at.checked ? app.pages[0] : 0);
    const field = h('input', { readonly: true, value: url(), 'aria-label': t('copyLink'), onfocus: (e) => e.target.select() });
    at.addEventListener('change', () => { field.value = url(); paintQr(); });
    const say = () => `${book.title}${brand.name && brand.name !== book.title ? ' · ' + brand.name : ''}`;
    const log = (w) => app.track.event('share', app.pages[0], w);
    const go = (w, href) => () => { log(w); window.open(href(), '_blank', 'noopener,width=720,height=640'); };
    const e = encodeURIComponent;
    const via = [
      ['WhatsApp', iWhatsappLogo, () => 'https://wa.me/?text=' + e(say() + '\n' + url())],
      ['Facebook', iFacebookLogo, () => 'https://www.facebook.com/sharer/sharer.php?u=' + e(url())],
      ['LinkedIn', iLinkedinLogo, () => 'https://www.linkedin.com/sharing/share-offsite/?url=' + e(url())],
      ['X', iXLogo, () => 'https://twitter.com/intent/tweet?text=' + e(say()) + '&url=' + e(url())]
    ];
    const qr = h('div.fv-qr'), paintQr = () => { qr.innerHTML = qrSvg(url()); };
    paintQr();
    const code = () => `<iframe src="${url().split('#')[0]}${url().includes('?') ? '&' : '?'}embed=1" title="${book.title.replace(/"/g, '&quot;')}" style="width:100%;aspect-ratio:${(book.ratio * 2 * 0.92).toFixed(2)};min-height:420px;border:0" allow="fullscreen; clipboard-write; autoplay" allowfullscreen loading="lazy"></iframe>`;
    return h('div.fv-share', {},
      navigator.share ? h('button.fv-cta', { type: 'button', onclick: () => { log('device'); navigator.share({ title: book.title, url: url() }).catch(() => {}); } }, h('i', { html: iShareFat }), h('span', { text: t('shareVia') })) : '',
      h('div.fv-copy', {}, field, copier(app, t('copyLink'), url, () => log('copy'))),
      h('label.fv-agree', {}, at, h('span', { text: t('startAt', { n: app.pages[0] }) })),
      h('div.fv-via', {}, via.map(([n, icon, f]) => h('button', { type: 'button', 'aria-label': n, 'data-tip': n, html: icon, onclick: go(n.toLowerCase(), f) })), h('a', { href: 'mailto:?subject=' + e(book.title) + '&body=' + e(url()), 'aria-label': t('email'), 'data-tip': t('email'), html: iEnvelopeSimple, onclick: () => log('email') })),
      h('div.fv-qrbox', {}, qr, h('div', {}, h('b', { text: t('qr') }), h('button.fv-link', { type: 'button', onclick: () => { log('qr'); saveQr(url(), book.title); } }, h('i', { html: iDownloadSimple }), t('saveQr')))),
      app.settings.controls.embed === false || !app.data.links?.embed ? '' : h('div.fv-embed', {}, h('b', { text: t('embed') }), h('textarea', { readonly: true, rows: 3, 'aria-label': t('embed'), onfocus: (x) => x.target.select() }, code()), copier(app, t('copyEmbed'), code, () => log('embed'), true)));
  }

  // ------------------------------------------------------------------ enquiry list

  list() {
    const { app } = this, t = app.t, box = h('div.fv-list');
    const paint = () => {
      const items = app.enquiry.items;
      if (!items.length) return box.replaceChildren(h('p.fv-note', { text: t('listEmpty') }));
      const { brand } = app;
      box.replaceChildren(
        h('ul', {}, items.map((it) => h('li', {},
          h('div.fv-list-pic', {}, (it.hs && productImage(app, it.hs, it.page)) || h('img', { src: app.book.pages[it.page - 1]?.s || '', alt: '' })),
          h('div.fv-list-info', {}, h('b', { text: it.name }), h('span', { text: [it.code, it.price].filter(Boolean).join(' · ') || t('onRequest') }),
            h('div.fv-qty', {}, h('button', { type: 'button', 'aria-label': '−', html: iMinus, onclick: () => { app.enquiry.qty(it.key, it.qty - 1); paint(); } }), h('output', { text: it.qty, 'aria-label': t('qty') }), h('button', { type: 'button', 'aria-label': '+', html: iPlus, onclick: () => { app.enquiry.qty(it.key, it.qty + 1); paint(); } }))),
          button('fv-x', iTrash, t('remove'), () => { app.enquiry.remove(it.key); paint(); }, { 'data-tip': null })))),
        h('div.fv-list-foot', {},
          brand.whatsapp && app.settings.enquiry?.whatsapp !== false ? h('a.fv-cta', { href: waLink(brand.whatsapp, app.enquiry.message(items)), target: '_blank', rel: 'noopener', onclick: () => app.track.event('whatsapp', app.pages[0], 'list') }, h('i', { html: iWhatsappLogo }), h('span', { text: t('sendWhatsApp') })) : '',
          app.data.api?.lead && app.settings.enquiry?.form !== false ? h('button.fv-cta.is-quiet', { type: 'button', onclick: ask }, h('span', { text: t('sendRequest') })) : brand.email ? h('a.fv-cta.is-quiet', { href: `mailto:${brand.email}?subject=${encodeURIComponent(app.book.title)}&body=${encodeURIComponent(app.enquiry.message(items))}` }, h('i', { html: iEnvelopeSimple }), h('span', { text: t('sendEmail') })) : ''));
    };
    const ask = () => {
      const f = form(app, [{ key: 'name', required: true }, { key: 'phone', required: true }, { key: 'email' }, { key: 'message', label: t('note'), type: 'textarea' }], {
        submit: t('sendRequest'),
        extra: h('button.fv-link', { type: 'button', onclick: paint }, t('backToList')),
        onsubmit: async (v) => { await post(app.data.api.lead, { book: app.book.id, kind: 'enquiry', values: v, items: app.enquiry.items.map(({ name, code, price, qty, page }) => ({ name, code, price, qty, page })), page: app.pages[0], visit: app.track.id }); app.enquiry.clear(); box.replaceChildren(h('p.fv-done', {}, h('i', { html: iCheck }), t('sent'))); }
      });
      box.replaceChildren(h('h3', { text: t('yourDetails') }), f);
      f.querySelector('input').focus();
    };
    paint();
    return box;
  }

  // ------------------------------------------------------------------ menu and shortcuts

  menu() {
    return h('div.fv-menu', {}, this.app.menuItems().map((m) => h('button', { type: 'button', onclick: () => { if (!m.stay) this.close(); m.act(); if (m.stay) this.refreshMenu(); } }, h('i', { html: m.icon }), h('span', { text: m.label }), m.panel ? h('i.end', { html: this.app.dir < 0 ? iCaretLeft : iCaretRight }) : '')));
  }
  refreshMenu() { if (this.name === 'menu') this.body.replaceChildren(this.menu()); }

  keys() {
    const { app } = this, t = app.t, c = app.settings.controls;
    const rows = [['→', t('next')], ['←', t('prev')], ['Home', t('first')], ['End', t('last')], c.zoom !== false && ['+  −  0', t('zoomIn') + ', ' + t('zoomOut') + ', ' + t('fit')], c.search !== false && ['/', t('search')], ['P', t('pages')], this.app.book.outline.length && ['C', t('contents')], app.saved.on && ['B', t('save')], app.notes.mode !== 'off' && ['N', t('notes')], app.playTools().some((x) => x.id === 'sound') && ['M', app.loud ? t('soundOn') : t('soundOff')], ['F', t('fullscreen')], ['Esc', t('close')]].filter(Boolean);
    return h('dl.fv-keys', {}, rows.map(([k, v]) => h('div', {}, h('dt', {}, k.split('  ').map((x) => h('kbd', { text: x }))), h('dd', { text: v }))));
  }
}

function copier(app, label, get, done, wide) {
  const b = h('button.fv-copybtn' + (wide ? '.is-wide' : ''), { type: 'button', 'aria-label': label, html: iCopy + (wide ? `<span>${label}</span>` : '') });
  b.onclick = async () => {
    const text = get();
    try { await navigator.clipboard.writeText(text); } catch { const x = h('textarea', { style: { position: 'fixed', opacity: 0 } }, text); app.root.append(x); x.select(); document.execCommand('copy'); x.remove(); }
    done?.(); b.innerHTML = iCheck + (wide ? `<span>${app.t('copied')}</span>` : ''); b.classList.add('is-on'); app.toast(app.t('copied'));
    setTimeout(() => { b.innerHTML = iCopy + (wide ? `<span>${label}</span>` : ''); b.classList.remove('is-on'); }, 1800);
  };
  return b;
}

/** The words around a match, cut between words. */
const lead = (s, i) => { if (i <= 34) return s.slice(0, i); const a = s.slice(i - 34, i), k = a.indexOf(' '); return '…' + (k >= 0 && k < 14 ? a.slice(k + 1) : a); };
const tail = (s, i) => { const a = s.slice(i, i + 46), k = a.lastIndexOf(' '); return i + 46 >= s.trimEnd().length ? a : (k > 24 ? a.slice(0, k) : a) + '…'; };

/** text: [{ n, t: [[string, x, y, w, h], ...] }] with positions as fractions of the page. */
export function find(text, q) {
  const needle = fold(q), hits = []; let total = 0;
  for (const p of text) {
    if (!p.f) { p.f = ''; p.o = ''; p.map = []; (p.t || []).forEach((it, i) => { const s = fold(it[0]); p.map.push([p.f.length, i, s.length]); p.f += s + ' '; p.o += it[0] + ' '; }); }
    let i = -1; const lines = [], boxes = [];
    while ((i = p.f.indexOf(needle, i + 1)) >= 0) {
      total++;
      if (lines.length < 4) lines.push({ a: lead(p.o, i), b: p.o.slice(i, i + needle.length), c: tail(p.o, i + needle.length) });
      for (const [at, k, len] of p.map) {
        if (at + len <= i || at >= i + needle.length || !len) continue;
        const [, x, y, w, hh] = p.t[k], a = Math.max(0, i - at) / len, b = Math.min(len, i + needle.length - at) / len;
        boxes.push([x + w * a, y, w * (b - a), hh]);
      }
      if (boxes.length > 80) break;
    }
    if (lines.length) hits.push({ page: p.n, lines, boxes });
  }
  return { hits, total };
}
