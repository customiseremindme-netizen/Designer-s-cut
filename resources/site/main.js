/** Small behaviours of the public pages. The live flipbook on the home page is a separate file, loaded when it is needed. */
import './site.css';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const seen = (el, run, margin = '0px') => { const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { o.disconnect(); run(); } }, { rootMargin: margin }); o.observe(el); };

const hero = $('#hero');
if (hero?.dataset.engine) {
  const load = () => { for (const [tag, at] of [['link', { rel: 'stylesheet', href: hero.dataset.engineCss }], ['script', { src: hero.dataset.engine, async: '' }]]) { const n = document.createElement(tag); for (const k in at) n.setAttribute(k, at[k]); document.head.append(n); } };
  const later = () => ('requestIdleCallback' in window ? requestIdleCallback(load, { timeout: 1500 }) : setTimeout(load, 200));
  if (document.readyState === 'complete') later(); else addEventListener('load', later);
}

// A link from an email to one part of a page, such as the notes of a flipbook, keeps its end while signing in.
const next = $('form [name=next]');
if (next && /^#[a-z]{1,20}$/.test(location.hash)) next.value = next.value.split('#')[0] + location.hash;

/** A magnifier that shows the print-size image under the pointer. */
for (const box of $$('.loupe')) {
  const glass = $('.loupe-glass', box), img = $('img', box); let x = 0.62, y = 0.46, big = false;
  const place = () => {
    const w = box.clientWidth, h = box.clientHeight, g = glass.offsetWidth, z = 3.1, fit = Math.max(w / img.naturalWidth, h / img.naturalHeight) || 1, iw = img.naturalWidth * fit, ih = img.naturalHeight * fit;
    glass.style.left = x * w + 'px'; glass.style.top = y * h + 'px';
    glass.style.backgroundSize = `${iw * z}px ${ih * z}px`;
    glass.style.backgroundPosition = `${-((x * w + (iw - w) / 2) * z - g / 2 + 5)}px ${-((y * h + (ih - h) / 2) * z - g / 2 + 5)}px`;
  };
  const sharpen = () => { if (big) return; big = true; const i = new Image(); i.onload = () => { glass.style.backgroundImage = `url("${box.dataset.large}")`; place(); }; i.src = box.dataset.large; };
  const start = () => { glass.style.backgroundImage = `url("${img.currentSrc || img.src}")`; place(); };
  if (img.complete && img.naturalWidth) start(); else img.addEventListener('load', start);
  seen(box, sharpen, '200px');
  const move = (e) => { const r = box.getBoundingClientRect(); x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)); place(); };
  box.addEventListener('pointermove', move); box.addEventListener('pointerdown', move);
  new ResizeObserver(place).observe(box);
}

/** A correction, drawn while you watch. Without this script it is simply there. */
for (const box of $$('.proof')) { if (calm) break; box.classList.add('is-blank'); seen(box, () => box.classList.replace('is-blank', 'is-drawn'), '-22% 0px'); }

/** The three kinds of address, typed one after another. */
for (const box of $$('[data-names]')) {
  const names = JSON.parse(box.dataset.names), out = $('.browser-url', box);
  out.textContent = names[0];
  if (calm || names.length < 2) continue;
  let n = 0, len = names[0].length, dir = -1, on = false;
  const tick = () => {
    if (!on) return;
    len += dir; out.textContent = names[n].slice(0, len);
    if (len <= 0) { dir = 1; n = (n + 1) % names.length; return void setTimeout(tick, 260); }
    if (len >= names[n].length) { dir = -1; return void setTimeout(tick, 2600); }
    setTimeout(tick, dir > 0 ? 52 : 22);
  };
  new IntersectionObserver((e) => { const v = e[0].isIntersecting; if (v && !on) { on = true; setTimeout(tick, 1600); } on = v; }).observe(box);
}

for (const box of $$('.plans')) for (const b of $$('[data-set]', box)) b.addEventListener('click', () => { box.dataset.cycle = b.dataset.set; $$('[data-set]', box).forEach((x) => x.setAttribute('aria-pressed', String(x === b))); });

/** Suggest a link from the brand name until the person types their own. */
const brand = $('#f-brand'), handle = $('#f-handle');
if (brand && handle) {
  let own = handle.value !== '';
  const slug = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  brand.addEventListener('input', () => { if (!own) handle.value = slug(brand.value); });
  handle.addEventListener('input', () => { own = handle.value !== ''; });
  handle.addEventListener('blur', () => { handle.value = slug(handle.value); });
}

/** An embedded shelf tells the page around it how tall it is, and opens catalogues over that page. */
if (document.body.classList.contains('is-embed') && window.parent !== window) {
  const say = (m) => window.parent.postMessage(m, '*');
  new ResizeObserver(() => say({ flipbook: 'height', height: document.documentElement.scrollHeight })).observe(document.body);
  let host = false;
  addEventListener('message', (e) => { if (e.source === window.parent && e.data?.flipbookCommand === 'hello') host = true; });
  document.addEventListener('click', (e) => { const a = e.target.closest('a.tome'); if (a && host && !e.metaKey && !e.ctrlKey) { e.preventDefault(); say({ flipbook: 'open', url: a.href, title: $('b', a)?.textContent || '' }); } });
}
