/** Interactive areas on a page: links, products, media, contact actions. */
import { h, safeUrl } from './dom.js';
import { mediaDialog, productDialog, textDialog, galleryDialog } from './dialogs.js';
import { iTag, iLink, iEnvelopeSimple, iPhone, iWhatsappLogo, iPlay, iImage, iImages, iMusicNotes, iInfo, iBookOpen, iFrameCorners, fPlay } from '../../shared/icons.js';

const ICON = { link: iLink, page: iBookOpen, email: iEnvelopeSimple, phone: iPhone, whatsapp: iWhatsappLogo, product: iTag, image: iImage, gallery: iImages, video: iPlay, audio: iMusicNotes, iframe: iFrameCorners, text: iInfo };

export function describe(app, hs) {
  const d = hs.data || {}, t = app.t;
  if (hs.label) return hs.label;
  switch (hs.type) {
    case 'link': return t('openLink') + (d.url ? ': ' + String(d.url).replace(/^https?:\/\/(www\.)?/, '').slice(0, 60) : '');
    case 'page': return t('page', { n: d.page || 1 });
    case 'email': return t('writeMail') + (d.email ? ': ' + d.email : '');
    case 'phone': return t('call') + (d.phone ? ': ' + d.phone : '');
    case 'whatsapp': return t('askWhatsApp');
    case 'product': return [d.name, d.price].filter(Boolean).join(', ') || t('view');
    case 'video': return t('playVideo');
    case 'audio': return t('playAudio');
    case 'gallery': return t('openGallery');
    default: return d.title || t('view');
  }
}

export function hrefFor(hs) {
  const d = hs.data || {};
  if (hs.type === 'link') return safeUrl(d.url);
  if (hs.type === 'email' && d.email) return 'mailto:' + d.email + (d.subject ? '?subject=' + encodeURIComponent(d.subject) : '');
  if (hs.type === 'phone' && d.phone) return 'tel:' + String(d.phone).replace(/[^\d+]/g, '');
  if (hs.type === 'whatsapp' && d.phone) return waLink(d.phone, d.text);
  return '';
}
export const waLink = (phone, text) => 'https://wa.me/' + String(phone || '').replace(/\D/g, '') + (text ? '?text=' + encodeURIComponent(text) : '');

export function layer(app, view) {
  const items = app.hotspots.get(view.n);
  if (!items) return;
  for (const hs of items) view.layer.append(node(app, hs, view.n));
}

function node(app, hs, page) {
  const d = hs.data || {}, style = hs.style || (hs.type === 'product' ? 'marker' : 'area'), href = hrefFor(hs), text = describe(app, hs);
  const pin = style === 'marker';
  const box = pin ? { left: (hs.x + (hs.w || 0) / 2) * 100 + '%', top: (hs.y + (hs.h || 0) / 2) * 100 + '%' } : { left: hs.x * 100 + '%', top: hs.y * 100 + '%', width: hs.w * 100 + '%', height: hs.h * 100 + '%' };
  if (hs.color) box['--hs'] = hs.color;
  if (style === 'embed' && (hs.type === 'video' || hs.type === 'image' || hs.type === 'iframe' || hs.type === 'audio')) return embed(app, hs, box);
  const run = (e) => { app.track.event('click', page, hs.id); if (href && hs.type !== 'product') return; e.preventDefault(); act(app, hs, page, e.currentTarget); };
  const n = h(href ? 'a' : 'button', {
    class: `hs hs-${style} hs-t-${hs.type}` + (hs.animate === false ? '' : ' is-alive'), 'data-hs': hs.id ?? '', 'aria-label': text, style: box, onclick: run,
    ...(href ? { href, target: d.target === 'same' ? '_top' : '_blank', rel: 'noopener' } : { type: 'button' })
  });
  if (style === 'marker') {
    n.append(h('span.hs-pin', { html: hs.type === 'product' ? '' : ICON[hs.type] || iInfo }), h('span.hs-tip', {}, h('b', { text: hs.type === 'product' ? d.name || text : text }), hs.type === 'product' && d.price ? h('span', { text: d.price }) : ''));
    if (hs.x + (hs.w || 0) / 2 > 0.62) n.classList.add('tip-left');
  } else if (style === 'button') n.append(h('span.hs-btn', {}, h('span.hs-ico', { html: ICON[hs.type] || iLink }), h('span', { text: hs.label || text })));
  return n;
}

function embed(app, hs, box) {
  const d = hs.data || {};
  if (hs.type === 'image') return h('div.hs.hs-embed', { style: box }, h('img', { src: d.src || d.url, alt: hs.label || '', style: { objectFit: d.fit || 'cover' } }));
  if (hs.type === 'audio') return h('div.hs.hs-embed', { style: box, 'data-hs': '' }, h('audio', { src: safeUrl(d.url), controls: true, preload: 'none' }));
  const v = videoSource(d.url);
  if (hs.type === 'video' && v.file) {
    const vid = h('video', { src: v.file, playsinline: true, preload: 'metadata', poster: d.poster || null, controls: d.autoplay ? null : true, 'aria-label': describe(app, hs) });
    if (d.autoplay) { vid.muted = true; vid.loop = true; vid.autoplay = true; }
    return h('div.hs.hs-embed', { style: box, 'data-hs': '' }, vid);
  }
  const src = hs.type === 'video' ? v.frame : safeUrl(d.url);
  const wrap = h('div.hs.hs-embed', { style: box, 'data-hs': '' });
  const start = () => wrap.replaceChildren(h('iframe', { src, allow: 'autoplay; fullscreen; picture-in-picture', allowfullscreen: true, loading: 'lazy', title: describe(app, hs), referrerpolicy: 'strict-origin-when-cross-origin' }));
  if (hs.type === 'video') wrap.append(h('button.hs-poster', { type: 'button', 'aria-label': describe(app, hs), style: { backgroundImage: `url("${d.poster || v.poster || ''}")` }, html: `<span>${fPlay}</span>`, onclick: () => { app.track.event('click', hs.page, hs.id); app.music.hold('page'); start(); } }));
  else start();
  return wrap;
}

export function videoSource(url) {
  const u = String(url || '');
  let m = u.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
  if (m) return { frame: `https://www.youtube-nocookie.com/embed/${m[1]}?autoplay=1&rel=0&playsinline=1`, poster: `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` };
  m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (m) return { frame: `https://player.vimeo.com/video/${m[1]}?autoplay=1` };
  return { file: safeUrl(u) };
}

export function act(app, hs, page, from) {
  const d = hs.data || {};
  switch (hs.type) {
    case 'page': return app.goTo(+d.page || 1);
    case 'product': return productDialog(app, hs, page);
    case 'video': return mediaDialog(app, videoSource(d.url), hs, from);
    case 'audio': return mediaDialog(app, { audio: safeUrl(d.url) }, hs);
    case 'iframe': return mediaDialog(app, { frame: safeUrl(d.url) }, hs);
    case 'image': return galleryDialog(app, [{ src: d.src || d.url, caption: d.caption }], 0);
    case 'gallery': return galleryDialog(app, (d.images || []).map((i) => (typeof i === 'string' ? { src: i } : i)), 0);
    case 'text': return textDialog(app, d.title || hs.label, d.text);
    default: { const href = hrefFor(hs); if (href) window.open(href, '_blank', 'noopener'); }
  }
}
