/**
 * The reading report, drawn the same way in the admin panel and on the page a client opens.
 * One hue carries every value; words and numbers stay in the text colour.
 */
import { h, digits } from '../viewer/ui/dom.js';
import { iArrowUp, iArrowDown } from './icons.js';

export const clock = (s) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s`);
const at = (d) => { const s = String(d); return new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8))); };
const say = (d, o) => d.toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
const short = { day: 'numeric', month: 'short' }, long = { weekday: 'short', day: 'numeric', month: 'long' };
const plural = (n, a, b = a + 's') => `${digits(n)} ${n === 1 ? a : b}`;

const NAMES = {
  sources: { link: 'Opened the link', embed: 'On a website, embedded', qr: 'QR code', shelf: 'Bookshelf', library: 'Library' },
  devices: { phone: 'Phone', tablet: 'Tablet', desktop: 'Computer' },
  events: { product: 'Products opened', enquire: 'Products added to an enquiry', whatsapp: 'WhatsApp messages started', buy: 'Shop links followed', click: 'Taps on links and products', search: 'Searches', share: 'Shares', download: 'Downloads', print: 'Prints', jump: 'Contents used' }
};
let regions; try { regions = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { /* codes will do */ }
const country = (c) => { try { return regions?.of(c) || c; } catch { return c; } };

/** Round axis steps: 1, 2, 5, 10, 20 … */
function steps(max, n = 4) {
  const raw = Math.max(1, max) / n, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 5, 10].map((x) => x * p).find((x) => x >= raw) || 10 * p, step = Math.max(1, s);
  return Array.from({ length: Math.ceil(Math.max(1, max) / step) + 1 }, (_, i) => i * step);
}
const compact = (n) => (n >= 10000 ? new Intl.NumberFormat('en', { notation: 'compact' }).format(n) : digits(n));

function tooltip(host) {
  const el = h('div.rp-tip', { hidden: true }); host.append(el);
  return {
    show(x, y, lines) {
      el.replaceChildren(h('b', { text: lines[0] }), ...lines.slice(1).filter(Boolean).map((t) => h('span', { text: t })));
      el.hidden = false;
      const w = el.offsetWidth, box = host.clientWidth;
      el.style.transform = `translate(${Math.max(0, Math.min(box - w, x - w / 2))}px, ${Math.max(0, y - el.offsetHeight - 12)}px)`;
    },
    hide() { el.hidden = true; }
  };
}
const asTable = (cap, head, rows) => h('details.rp-table', {}, h('summary', { text: 'Show the numbers' }), h('div.rp-scroll', {}, h('table', {}, h('caption.sr', { text: cap }), h('thead', {}, h('tr', {}, head.map((t) => h('th', { scope: 'col', text: t })))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c, i) => h(i ? 'td' : 'th', i ? { text: c } : { scope: 'row', text: c }))))))));

/** Visits over time: one series, so a line with a light wash. The last day is today and still filling up, so its part is dotted. */
export function visitsChart(series) {
  const weekly = series.length > 120, points = [];
  if (weekly) for (let i = series.length % 7; i < series.length; i += 7) { const w = series.slice(i, i + 7); points.push({ from: w[0].day, to: w[w.length - 1].day, n: w.reduce((a, x) => a + x.n, 0) }); } else for (const x of series) points.push({ from: x.day, n: x.n });
  const max = Math.max(...points.map((p) => p.n)), ticks = steps(max), top = ticks[ticks.length - 1], H = 220, pad = { t: 12, b: 28, l: 44, r: 10 };
  const open = !weekly && points.length > 2, label = (p) => (p.to ? `${say(at(p.from), short)} to ${say(at(p.to), short)}` : say(at(p.from), long) + (open && p === points[points.length - 1] ? ', so far' : ''));
  const best = points.reduce((a, p) => (p.n > a.n ? p : a), points[0]);
  const plot = h('div.rp-plot', { tabindex: 0, role: 'img', 'aria-label': `Visits ${weekly ? 'per week' : 'per day'}. Most: ${plural(best.n, 'visit')} on ${label(best)}. Use the arrow keys to read each value.` });
  const art = h('div'); plot.append(art); const tip = tooltip(plot); let W = 0, i = -1, x, y;
  const draw = () => {
    W = plot.clientWidth; if (!W) return;
    x = (k) => pad.l + (points.length > 1 ? (k / (points.length - 1)) * (W - pad.l - pad.r) : (W - pad.l - pad.r) / 2); y = (v) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
    const spot = (k) => `${x(k).toFixed(1)} ${y(points[k].n).toFixed(1)}`, last = points.length - 1, end = open ? last - 1 : last, line = 'M' + points.slice(0, end + 1).map((_, k) => spot(k)).join('L'), want = Math.max(2, Math.min(points.length, Math.floor(W / 110))), marks = [...new Set(Array.from({ length: want }, (_, k) => Math.round((k / (want - 1)) * last)))];
    art.innerHTML = `<svg width="${W}" height="${H}" aria-hidden="true">${ticks.map((t) => `<path class="rp-grid" d="M${pad.l} ${y(t).toFixed(1)}H${W - pad.r}"/><text class="rp-axis" x="${pad.l - 10}" y="${y(t) + 4}" text-anchor="end">${compact(t)}</text>`).join('')}${marks.map((k) => `<text class="rp-axis" x="${x(k)}" y="${H - 6}" text-anchor="${k === 0 && points.length > 1 ? 'start' : k === last && last ? 'end' : 'middle'}">${say(at(points[k].from), short)}</text>`).join('')}<path class="rp-wash" d="${line}L${x(end)} ${y(0)}L${x(0)} ${y(0)}Z"/><path class="rp-line" d="${line}"/>${open ? `<path class="rp-line is-open" d="M${spot(end)}L${spot(last)}"/>` : ''}<path class="rp-cross" d="M0 ${pad.t}V${y(0)}" visibility="hidden"/><circle class="rp-dot" r="4.5" visibility="hidden"/>${points.length === 1 ? `<circle class="rp-dot" r="4.5" cx="${x(0)}" cy="${y(points[0].n)}"/>` : ''}</svg>`;
  };
  const point = (k) => {
    i = Math.max(0, Math.min(points.length - 1, k)); const p = points[i], c = art.querySelector('.rp-cross'), d = art.querySelector('.rp-dot'); if (!c) return;
    c.setAttribute('transform', `translate(${x(i)} 0)`); d.setAttribute('cx', x(i)); d.setAttribute('cy', y(p.n)); c.removeAttribute('visibility'); d.removeAttribute('visibility');
    tip.show(x(i), y(p.n), [plural(p.n, 'visit'), label(p)]);
  };
  const off = () => { i = -1; tip.hide(); art.querySelector('.rp-cross')?.setAttribute('visibility', 'hidden'); if (points.length > 1) art.querySelector('.rp-dot')?.setAttribute('visibility', 'hidden'); };
  plot.addEventListener('pointermove', (e) => point(Math.round(((e.clientX - plot.getBoundingClientRect().left - pad.l) / (W - pad.l - pad.r)) * (points.length - 1))));
  plot.addEventListener('pointerleave', off); plot.addEventListener('blur', off); plot.addEventListener('focus', () => { if (plot.matches(':focus-visible')) point(points.length - 1); });
  plot.addEventListener('keydown', (e) => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (s) { e.preventDefault(); point((i < 0 ? points.length : i) + s); } });
  new ResizeObserver(draw).observe(plot);
  return h('section.rp-block', {}, h('h3', { text: weekly ? 'Visits per week' : 'Visits per day' }), plot, asTable('Visits', [weekly ? 'Week' : 'Day', 'Visits'], points.map((p) => [label(p), digits(p.n)])));
}

/** The catalogue laid out page by page, with attention standing on each page. */
export function pageChart(pages, heat) {
  const by = Object.fromEntries(heat.map((x) => [x.page, x])), all = pages.map((p, i) => ({ page: i + 1, img: p.s, views: 0, seconds: 0, clicks: 0, ...by[i + 1] }));
  const kinds = [['seconds', 'Time on page'], ['views', 'Views'], ['clicks', 'Taps']], strip = h('div.rp-pages'), box = h('div.rp-pagebox', {}, strip), tip = tooltip(box);
  const buttons = kinds.map(([k, t]) => h('button', { type: 'button', text: t, onclick: () => show(k) }));
  const cells = all.map((p) => {
    const bar = h('i'), el = h('button.rp-page', { type: 'button', 'aria-label': `Page ${p.page}: ${clock(p.seconds)} on average, ${plural(p.views, 'view')}, ${plural(p.clicks, 'tap')}` }, h('span.rp-bar', {}, bar), h('img', { src: p.img, alt: '', loading: 'lazy', draggable: 'false' }), h('small', { text: p.page }));
    const open = () => { const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(), q = bar.getBoundingClientRect(); tip.show(r.left - b.left + r.width / 2, q.top - b.top, [p.views ? clock(p.seconds) : 'Not opened yet', `Page ${p.page}`, p.views ? `${plural(p.views, 'view')}, ${plural(p.clicks, 'tap')}` : '']); };
    el.addEventListener('pointerenter', open); el.addEventListener('focus', open); el.addEventListener('pointerleave', () => tip.hide()); el.addEventListener('blur', () => tip.hide());
    return { el, bar, p };
  });
  strip.append(...cells.map((c) => c.el)); strip.addEventListener('scroll', () => tip.hide(), { passive: true });
  const show = (k) => { const max = Math.max(...all.map((p) => p[k]), 0.001); cells.forEach(({ el, bar, p }) => { bar.style.height = p[k] ? Math.max(1.5, (p[k] / max) * 100) + '%' : '0'; el.classList.toggle('is-most', p[k] === max); }); buttons.forEach((b, i) => b.setAttribute('aria-pressed', kinds[i][0] === k)); };
  show('seconds');
  return h('section.rp-block', {}, h('div.rp-head', {}, h('h3', { text: 'Page by page' }), h('div.rp-seg', { role: 'group', 'aria-label': 'Measure' }, buttons)), box, asTable('Every page', ['Page', 'Average time', 'Views', 'Taps'], all.map((p) => [p.page, clock(p.seconds), digits(p.views), digits(p.clicks)])));
}

/** Ranked bars on one baseline. */
export function ranked(title, items, name = (x) => x) {
  if (!items?.length) return null;
  const max = Math.max(...items.map((x) => x.n));
  return h('section.rp-list', {}, h('h3', { text: title }), h('ul', {}, items.map((x) => h('li', {}, h('span.rp-name', { text: name(x.name) || x.name, title: String(x.name) }), h('b', { text: digits(x.n) }), h('span.rp-track', { 'aria-hidden': 'true' }, h('i', { style: { width: Math.max(1.5, (x.n / max) * 100) + '%' } }))))));
}

function tile(label, value, now, before, days) {
  let d = null;
  if (before > 0 && now !== before) { const p = Math.round(((now - before) / before) * 100); if (p) d = h('span.rp-delta', { title: `Compared with the ${days} days before` }, h('i', { html: p > 0 ? iArrowUp : iArrowDown }), h('span', { text: `${digits(Math.abs(p))}% ${p > 0 ? 'more' : 'less'} than before` })); }
  return h('div.rp-tile', {}, h('dt', { text: label }), h('dd', { text: value }), d);
}

/** r: the report from the server. o: { pages: [{s}] for one flipbook, basic } */
export function renderReport(root, r, o = {}) {
  root.classList.add('rp');
  const t = r.total, b = r.before;
  if (!t.visits && !b.visits) { root.replaceChildren(h('p.rp-none', { text: o.empty || 'No visits in this period yet. Share the link and the first readers will show up here within a minute.' })); return; }
  const events = Object.keys(NAMES.events).filter((k) => r.events?.[k]).map((k) => ({ name: k, n: r.events[k] })).sort((x, y) => y.n - x.n);
  root.replaceChildren(...[
    h('dl.rp-tiles', {}, tile('Visits', digits(t.visits), t.visits, b.visits, r.days), tile('Readers', digits(t.readers), t.readers, b.readers, r.days), tile('Pages seen', digits(t.pages), t.pages, b.pages, r.days), tile('Average visit', clock(t.seconds), t.seconds, b.seconds, r.days), r.leads ? tile('Enquiries', digits(r.leads), 0, 0) : null),
    visitsChart(r.series),
    o.pages?.length && r.heat ? pageChart(o.pages, r.heat) : null,
    r.sources ? h('div.rp-lists', {}, r.books ? ranked('Most opened', r.books) : null, r.spots ? ranked('Most tapped', r.spots.map((s) => ({ ...s, name: `${s.name}, page ${s.page}` }))) : null, ranked('What readers did', events, (k) => NAMES.events[k]), ranked('What they searched for', r.searches), ranked('How they arrived', r.sources, (k) => NAMES.sources[k]), ranked('Websites they came from', r.referrers), ranked('Countries', r.countries, country), ranked('Devices', r.devices, (k) => NAMES.devices[k]), ranked('Browsers', r.browsers)) : null
  ].filter(Boolean));
}
