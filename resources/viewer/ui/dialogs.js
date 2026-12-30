import { h, button, safeUrl } from './dom.js';
import { waLink } from './hotspots.js';
import { iX, iCaretLeft, iCaretRight, iWhatsappLogo, iListPlus, iCheck, iArrowUpRight } from '../../shared/icons.js';

/** A modal on the native dialog element: focus stays inside, Escape closes, works in full screen. */
export function dialog(app, cls, content, { dismiss = true, label, onclose } = {}) {
  const d = h('dialog.fv-dialog' + (cls ? '.' + cls : ''), { 'aria-label': label || '' });
  const close = () => { if (d.dataset.closing) return; d.dataset.closing = '1'; setTimeout(() => { d.close(); d.remove(); onclose?.(); app.stage?.root.focus({ preventScroll: true }); }, app.reduced ? 0 : 160); };
  d.append(typeof content === 'function' ? content(close) : content);
  if (dismiss) d.prepend(button('fv-x', iX, app.t('close'), close, { 'data-tip': null }));
  d.addEventListener('cancel', (e) => { e.preventDefault(); if (dismiss) close(); });
  d.addEventListener('pointerdown', (e) => { if (dismiss && e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close(); } });
  app.root.append(d);
  d.showModal();
  return { el: d, close };
}

export function mediaDialog(app, src, hs) {
  const label = hs.label || hs.data?.title || app.t(src.audio ? 'playAudio' : 'view');
  const body = src.audio ? h('div.fv-audio', {}, h('b', { text: label }), h('audio', { src: src.audio, controls: true, autoplay: true }))
    : src.file ? h('video', { src: src.file, controls: true, autoplay: true, playsinline: true })
      : h('div.fv-frame', { style: { aspectRatio: hs.type === 'iframe' ? 'auto' : '16 / 9', height: hs.type === 'iframe' ? 'min(78vh, 760px)' : '' } }, h('iframe', { src: src.frame, title: label, allow: 'autoplay; fullscreen; picture-in-picture; encrypted-media', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' }));
  app.music.hold('dialog');
  return dialog(app, src.audio ? 'is-small' : 'is-media', body, { label, onclose: () => app.music.release('dialog') });
}

export function textDialog(app, title, text) {
  return dialog(app, 'is-text', h('div.fv-text', {}, title ? h('h2', { text: title }) : '', String(text || '').split(/\n{2,}/).map((p) => h('p', { text: p }))), { label: title });
}

export function galleryDialog(app, items, at = 0) {
  items = items.filter((i) => i.src);
  if (!items.length) return;
  const img = h('img', { alt: '' }), cap = h('figcaption');
  const show = (i) => { at = (i + items.length) % items.length; img.src = items[at].src; img.alt = cap.textContent = items[at].caption || ''; cap.hidden = !items[at].caption; count.textContent = `${at + 1} / ${items.length}`; };
  const count = h('span.fv-count');
  const body = h('div.fv-gallery', {}, h('figure', {}, img, cap), items.length > 1 ? [button('fv-round.prev', iCaretLeft, app.t('prev'), () => show(at - 1)), button('fv-round.next', iCaretRight, app.t('next'), () => show(at + 1)), count] : '');
  const d = dialog(app, 'is-gallery', body, { label: app.t('openGallery') });
  d.el.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(at + 1); if (e.key === 'ArrowLeft') show(at - 1); });
  show(at);
  return d;
}

/** Picture of a product: its own image, or the part of the page the marker covers. */
export function productImage(app, hs, page) {
  const d = hs.data || {};
  if (d.image) return h('img', { src: d.image, alt: d.name || '', loading: 'lazy' });
  const c = d.crop || (hs.w > 0.06 && hs.h > 0.04 ? { x: hs.x, y: hs.y, w: hs.w, h: hs.h } : null);
  const p = app.book.pages[page - 1];
  if (!c || !p) return null;
  const cv = h('canvas.fv-crop', { role: 'img', 'aria-label': d.name || '', style: { aspectRatio: String((c.w * app.book.ratio) / c.h) } });
  app.images.load(page, 'm', true).then((im) => {
    const W = im.naturalWidth, H = im.naturalHeight, w = cv.width = Math.max(1, Math.round(c.w * W)), hh = cv.height = Math.max(1, Math.round(c.h * H));
    cv.getContext('2d').drawImage(im, c.x * W, c.y * H, w, hh, 0, 0, w, hh);
  }).catch(() => {});
  return cv;
}

export function productDialog(app, hs, page) {
  const d = hs.data || {}, t = app.t, { brand } = app, key = hs.id ?? d.name;
  const pic = productImage(app, hs, page);
  const item = { key, page, hs, name: d.name || t('view'), code: d.code || '', price: d.price || '' };
  const has = () => app.enquiry.has(key);
  const add = h('button.fv-cta.is-quiet', { type: 'button' });
  const paint = () => { add.innerHTML = (has() ? iCheck : iListPlus) + `<span></span>`; add.lastChild.textContent = has() ? t('inList') : t('addToList'); add.classList.toggle('is-on', has()); };
  add.onclick = () => { if (has()) { dlg.close(); app.open('list'); return; } app.enquiry.add(item); app.track.event('enquire', page, hs.id); paint(); };
  const buy = safeUrl(d.url);
  const wa = brand.whatsapp && app.settings.enquiry?.whatsapp !== false;
  const dlg = dialog(app, 'is-product', h('div.fv-product' + (pic ? '' : '.no-pic'), {},
    pic ? h('div.fv-product-pic', {}, pic) : '',
    h('div.fv-product-info', {},
      h('h2', { text: item.name }),
      d.code ? h('p.fv-code', { text: `${t('code')} ${d.code}` }) : '',
      h('p.fv-price', {}, h('b', { text: d.price || t('onRequest') }), d.was ? h('s', { text: d.was }) : ''),
      d.text ? h('p.fv-desc', { text: d.text }) : '',
      h('div.fv-ctas', {},
        buy ? h('a.fv-cta', { href: buy, target: '_blank', rel: 'noopener', onclick: () => app.track.event('buy', page, hs.id) }, h('span', { text: d.cta || t('openLink') }), h('i', { html: iArrowUpRight })) : '',
        wa ? h('a.fv-cta' + (buy ? '.is-quiet' : ''), { href: waLink(brand.whatsapp, app.enquiry.message([{ ...item, qty: 0 }])), target: '_blank', rel: 'noopener', onclick: () => app.track.event('whatsapp', page, hs.id) }, h('i', { html: iWhatsappLogo }), h('span', { text: t('askWhatsApp') })) : '',
        app.settings.enquiry?.enabled !== false ? add : ''))), { label: item.name });
  paint();
  app.track.event('product', page, hs.id);
  return dlg;
}
