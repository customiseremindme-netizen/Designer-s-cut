/** Things on the page that do something: products, links, films, and the canvas they are placed on. */
import { useState, useEffect, useRef, useLayoutEffect } from 'preact/hooks';
import { boot, has, go, say } from '../lib/store.js';
import { bare, plural } from '../lib/format.js';
import { Button, Color, Icon, Menu, Segment, Text, Toggle, Field, ask, cx } from '../ui/kit.jsx';
import { Media, kept } from '../ui/media.jsx';
import { Picture, PictureDialog } from '../ui/picture.jsx';
import { Sortable } from '../ui/sortable.jsx';
import { Group } from './design.jsx';
import { newId } from '../lib/files.js';
import { iTag, iLinkSimple, iBookOpen, iWhatsappLogo, iPhone, iEnvelopeSimple, iPlay, iImage, iImages, iTextAlignLeft, iMusicNotes, iFrameCorners, iCopy, iTrash, iCaretDown, iCaretLeft, iCaretRight, iMagnifyingGlassPlus, iMagnifyingGlassMinus, iLockSimple, iArrowLeft, iStack, iDotsSixVertical, iPlus, iX } from '../../shared/icons.js';

/** type: name, picture, what it does, how it looks at first, width as a share of the page, shape (width over height). */
export const KINDS = {
  product: ['Product', iTag, 'Price, photo, enquiry', 'marker', 0.32, 1], link: ['Link', iLinkSimple, 'Opens a website', 'area', 0.36, 5], page: ['Page jump', iBookOpen, 'Goes to a page', 'area', 0.36, 5],
  whatsapp: ['WhatsApp', iWhatsappLogo, 'Starts a chat', 'button', 0.36, 5], phone: ['Call', iPhone, 'Dials a number', 'button', 0.3, 4.4], email: ['Email', iEnvelopeSimple, 'Starts a message', 'button', 0.3, 4.4],
  video: ['Video', iPlay, 'YouTube, Vimeo, file', 'embed', 0.72, 16 / 9], image: ['Picture', iImage, 'Placed on the page', 'embed', 0.5, 1.2], gallery: ['Gallery', iImages, 'Several pictures', 'marker', 0.3, 1],
  text: ['Note', iTextAlignLeft, 'Opens a short text', 'marker', 0.2, 1], audio: ['Sound', iMusicNotes, 'Plays a file', 'button', 0.32, 4.6], iframe: ['Web page', iFrameCorners, 'Map, form, 360° view', 'embed', 0.8, 1.35]
};
const LOOKS = { area: 'Area', marker: 'Dot', button: 'Button', embed: 'On the page' };
const FITS = { product: ['marker', 'area'], link: ['area', 'button', 'marker'], page: ['area', 'button', 'marker'], whatsapp: ['button', 'area', 'marker'], phone: ['button', 'area', 'marker'], email: ['button', 'area', 'marker'], video: ['embed', 'marker', 'area'], image: ['embed', 'marker', 'area'], gallery: ['marker', 'area', 'button'], text: ['marker', 'area', 'button'], audio: ['button', 'marker', 'embed'], iframe: ['embed', 'button', 'area'] };
export const free = (k) => ['link', 'page'].includes(k) || has('interactive');
const larger = () => say('This is part of a larger plan.', { action: { text: 'See plans', run: () => go('/admin/billing') } });

export const nameOf = (h) => h.label || (h.type === 'product' ? h.data.name : h.type === 'page' ? `Page ${h.data.page || 1}` : h.type === 'text' ? h.data.title : h.type === 'email' ? h.data.email : ['phone', 'whatsapp'].includes(h.type) ? h.data.phone : kept(h.data.url) ? '' : bare(h.data.url)) || KINDS[h.type][0];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), r5 = (v) => Math.round(v * 1e5) / 1e5;
const tidy = (o) => { const w = clamp(o.w, 0.012, 1), h = clamp(o.h, 0.008, 1); return { x: r5(clamp(o.x, 0, 1 - w)), y: r5(clamp(o.y, 0, 1 - h)), w: r5(w), h: r5(h) }; };
/** What is wrong or missing, so nothing is published half done. */
export function lacks(h, pages) {
  const d = h.data;
  if (h.type === 'link' && !d.url) return 'Add the address it opens.'; if (h.type === 'page' && (!d.page || d.page > pages)) return 'Choose the page it goes to.';
  if (h.type === 'product' && !d.name) return 'Give the product a name.'; if (h.type === 'whatsapp' && !d.phone) return 'Add the WhatsApp number.'; if (h.type === 'phone' && !d.phone) return 'Add the phone number.';
  if (h.type === 'email' && !d.email) return 'Add the email address.'; if (h.type === 'image' && !d.src) return 'Choose a picture.'; if (h.type === 'gallery' && !d.images?.length) return 'Add some pictures.';
  if (h.type === 'video' && !d.url) return 'Add its address, or upload a film.'; if (h.type === 'audio' && !d.url) return 'Upload a sound, or add its address.'; if (h.type === 'iframe' && !d.url) return 'Add its address.'; if (h.type === 'text' && !d.text) return 'Write the text.'; return '';
}
/** The starting contents of a new one, from what is known about the brand. */
function begin(type, page, pages) {
  const br = boot.value.account.brand;
  return { page: { page: Math.min(pages, page + 1) }, whatsapp: { phone: br.whatsapp, text: '' }, phone: { phone: br.phone || br.whatsapp }, email: { email: br.email, subject: '' }, link: { url: '', target: 'new' }, gallery: { images: [] } }[type] || {};
}
export function make(bk, type, box) {
  const b = bk.data.value, page = bk.page.value, [name, , , style, w, shape] = KINDS[type];
  // Placed with a click: a sensible size around that point. Drawn: exactly what was drawn.
  const s = box.w ? box : { x: box.x - w / 2, y: box.y - (w * b.ratio) / shape / 2, w, h: (w * b.ratio) / shape };
  return bk.addHotspot({ type, style, ...tidy(s), label: style === 'button' ? { whatsapp: 'Chat on WhatsApp', phone: 'Call us', email: 'Write to us' }[type] || name : '', data: begin(type, page, b.sheets.length) });
}

let clip = null;
const DIRS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export function Canvas({ bk, b, tool, setTool, area, setArea }) {
  const page = clamp(bk.page.value, 1, b.sheets.length), sheet = b.sheets[page - 1], sel = bk.sel.value, list = b.hotspots.filter((h) => h.page === page);
  const room = useRef(), paper = useRef(), strip = useRef(), [size, setSize] = useState(null), [zoom, setZoom] = useState(1), [live, setLive] = useState(null), [lines, setLines] = useState([]);
  useLayoutEffect(() => { const o = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height])); o.observe(room.current); return () => o.disconnect(); }, []);
  const small = size && size[0] < 640, pad = small ? 14 : 28, top = small ? 4 : 10, W = size ? Math.max(120, Math.min(size[0] - pad * 2, (size[1] - pad - top) * b.ratio)) * zoom : 0, H = W / b.ratio;
  const turn = (n) => { const p = clamp(n, 1, b.sheets.length); if (p !== page) { bk.sel.value = null; setArea(null); bk.page.value = p; } };
  useEffect(() => { strip.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }, [page]);

  /** Pulls edges onto the page's middle and onto the edges of its neighbours. */
  const snap = (o, dir, own) => {
    const near = list.filter((h) => h.id !== own), axis = (a, s, len, px) => {
      const at = dir === 'move' ? [a, a + s / 2, a + s] : [dir.includes(px === 'x' ? 'w' : 'n') ? a : null, null, dir.includes(px === 'x' ? 'e' : 's') ? a + s : null];
      const to = [0, 0.5, 1, ...near.flatMap((h) => (px === 'x' ? [h.x, h.x + h.w / 2, h.x + h.w] : [h.y, h.y + h.h / 2, h.y + h.h]))]; let best = null;
      at.forEach((v, i) => { if (v !== null) for (const t of to) { const d = t - v; if (Math.abs(d) * len < 6 && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, i, t }; } }); return best;
    };
    const n = { ...o }, g = [], X = axis(o.x, o.w, W, 'x'), Y = axis(o.y, o.h, H, 'y');
    if (X) { if (dir === 'move') n.x += X.d; else if (X.i === 0) { n.x += X.d; n.w -= X.d; } else n.w += X.d; g.push(['x', X.t]); }
    if (Y) { if (dir === 'move') n.y += Y.d; else if (Y.i === 0) { n.y += Y.d; n.h -= Y.d; } else n.h += Y.d; g.push(['y', Y.t]); }
    return [n, g];
  };
  const down = (e) => {
    if (e.button > 0) return;
    const hand = e.target.closest('[data-dir]')?.dataset.dir, el = e.target.closest('[data-spot]'), h = el && list.find((x) => x.id === el.dataset.spot), r = paper.current.getBoundingClientRect(), px = (ev) => [clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1)], [x0, y0] = px(e), touch = e.pointerType === 'touch';
    if (!h && touch && !tool) { bk.sel.value = null; setArea(null); return; }
    e.preventDefault(); document.activeElement?.blur?.(); if (h) { bk.sel.value = h.id; el.focus({ preventScroll: true }); setArea(null); }
    paper.current.setPointerCapture(e.pointerId); let moved = false, out = null;
    const move = (ev) => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
      moved = true; const [x, y] = px(ev), dx = x - x0, dy = y - y0; let o, g = [];
      if (h && !hand) o = { ...h, x: clamp(h.x + dx, 0, 1 - h.w), y: clamp(h.y + dy, 0, 1 - h.h) };
      else if (h) {
        o = { ...h }; if (hand.includes('w')) { o.x = Math.min(h.x + h.w - 0.012, h.x + dx); o.w = h.x + h.w - o.x; } if (hand.includes('e')) o.w = Math.max(0.012, h.w + dx); if (hand.includes('n')) { o.y = Math.min(h.y + h.h - 0.008, h.y + dy); o.h = h.y + h.h - o.y; } if (hand.includes('s')) o.h = Math.max(0.008, h.h + dy);
        if (ev.shiftKey && hand.length === 2) { const k = h.h / h.w; o.h = o.w * k; if (hand.includes('n')) o.y = h.y + h.h - o.h; }
      } else o = { x: Math.min(x0, x), y: Math.min(y0, y), w: Math.abs(dx), h: Math.abs(dy) };
      if (!ev.altKey && !(ev.shiftKey && hand)) [o, g] = snap(o, h ? hand || 'move' : (x < x0 ? 'w' : 'e') + (y < y0 ? 'n' : 's'), h?.id);
      out = o; setLive({ id: h?.id || 'new', ...o }); setLines(g);
    };
    const up = () => {
      paper.current?.removeEventListener('pointermove', move); paper.current?.removeEventListener('pointerup', up); paper.current?.removeEventListener('pointercancel', up); setLive(null); setLines([]);
      if (h) { if (out) bk.hotspot(h.id, tidy(out)); return; }
      if (out && out.w * r.width > 9 && out.h * r.height > 9) { if (tool) { make(bk, tool, tidy(out)); setTool(null); } else { bk.sel.value = null; setArea(tidy(out)); } } else if (tool) { make(bk, tool, { x: x0, y: y0 }); setTool(null); } else { bk.sel.value = null; setArea(null); }
    };
    paper.current.addEventListener('pointermove', move); paper.current.addEventListener('pointerup', up); paper.current.addEventListener('pointercancel', up);
  };
  useEffect(() => {
    const key = (e) => {
      if (e.target.closest?.('input, textarea, select, dialog, .menu')) return;
      const h = bk.data.value.hotspots.find((x) => x.id === bk.sel.value), mod = e.ctrlKey || e.metaKey, k = e.key;
      if (mod && k === 'c' && h) { clip = h; say('Copied'); } else if (mod && k === 'v' && clip) { const { id, page: from, ...x } = clip; bk.addHotspot({ ...x, ...(from === bk.page.value ? tidy({ ...x, x: x.x + 0.03, y: x.y + 0.03 }) : {}) }); } else if (mod && k === 'd' && h) { copy(bk, h); } else if (k === 'Escape') { setTool(null); setArea(null); bk.sel.value = null; } else if ((k === 'Delete' || k === 'Backspace') && h) bk.dropHotspot(h.id); else if (/^Arrow/.test(k)) {
        const s = e.shiftKey ? 0.01 : 0.002, d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[k];
        if (h) bk.hotspot(h.id, tidy({ ...h, x: h.x + d[0], y: h.y + d[1] })); else if (d[0]) turn(bk.page.value + Math.sign(d[0])); else return;
      } else if (k === 'PageDown') turn(bk.page.value + 1); else if (k === 'PageUp') turn(bk.page.value - 1); else return;
      e.preventDefault();
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  });
  const count = {}; for (const h of b.hotspots) count[h.page] = (count[h.page] || 0) + 1;
  const pos = (o) => ({ left: o.x * 100 + '%', top: o.y * 100 + '%', width: o.w * 100 + '%', height: o.h * 100 + '%' });
  return <div class="canvas">
    <div class={cx('canvas-room', tool && 'is-armed')} ref={room}>{size && <div class="canvas-pad" style={{ minWidth: W + pad * 2 + 'px', minHeight: H + pad + top + 'px', paddingBottom: pad - top + 'px' }}><div class="paper" ref={paper} style={{ width: W + 'px', height: H + 'px' }} onPointerDown={down}>
      <img src={zoom > 1 || W * devicePixelRatio > 1500 ? sheet.l || sheet.m : sheet.m} alt={`Page ${page}`} draggable={false} />
      {list.map((h) => { const o = live?.id === h.id ? live : h, on = sel === h.id, [, icon] = KINDS[h.type], pic = h.style === 'embed' && (h.data.src || h.data.poster); return <div key={h.id} class={cx('spot', 'is-' + h.style, on && 'is-on', lacks(h, b.sheets.length) && 'is-open')} data-spot={h.id} style={{ ...pos(o), '--c': h.color || undefined }} role="button" tabIndex={0} aria-pressed={on} aria-label={`${KINDS[h.type][0]}: ${nameOf(h)}`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bk.sel.value = h.id; } }}>{pic && <img src={pic} alt="" style={{ objectFit: h.data.fit || 'cover' }} draggable={false} />}{h.style === 'marker' && <i class="spot-dot" />}{h.style === 'button' ? <span class="spot-button"><Icon i={icon} /><span>{h.label || nameOf(h)}</span></span> : <span class="spot-tag"><Icon i={icon} /><span>{nameOf(h)}</span></span>}{on && DIRS.map((d) => <b data-dir={d} />)}</div>; })}
      {(live?.id === 'new' || area) && <div class="spot is-new" style={pos(live?.id === 'new' ? live : area)} />}
      {lines.map(([a, v]) => <u class={'guide is-' + a} style={a === 'x' ? { left: v * 100 + '%' } : { top: v * 100 + '%' }} />)}
    </div></div>}</div>
    <div class="canvas-foot"><Button kind="plain" small icon={iCaretLeft} label="Previous page" disabled={page < 2} onClick={() => turn(page - 1)} /><div class="strip" ref={strip}>{b.sheets.map((s, i) => <button type="button" key={s.file} aria-current={i + 1 === page ? 'true' : undefined} aria-label={`Page ${i + 1}${count[i + 1] ? `, ${plural(count[i + 1], 'interaction')}` : ''}`} onClick={() => turn(i + 1)}><img src={s.s} alt="" loading="lazy" style={{ aspectRatio: b.ratio }} />{count[i + 1] && <b>{count[i + 1]}</b>}<small>{i + 1}</small></button>)}</div><Button kind="plain" small icon={iCaretRight} label="Next page" disabled={page >= b.sheets.length} onClick={() => turn(page + 1)} />
      <span class="canvas-zoom"><Button kind="plain" small icon={iMagnifyingGlassMinus} label="Smaller" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(1, z / 1.4))} /><Button kind="plain" small icon={iMagnifyingGlassPlus} label="Larger" disabled={zoom >= 4} onClick={() => setZoom((z) => Math.min(4, z * 1.4))} /></span></div>
  </div>;
}

const copy = (bk, h) => { const { id, ...x } = h; bk.addHotspot({ ...x, ...tidy({ ...x, x: x.x + 0.03, y: x.y + 0.03 }) }); };

// ------------------------------------------------------------------ the panel
const web = (v) => { v = String(v || '').trim(); if (!v || /^(https?:\/\/|mailto:|tel:|\/|#)/i.test(v)) return v; return /^[a-z][a-z0-9+.-]*:/i.test(v) ? '' : 'https://' + v; };
const badWeb = (v) => { v = String(v || '').trim(); if (!v) return null; try { const u = new URL(web(v), location.href); return /^https?:$/.test(u.protocol) && !/\./.test(u.hostname) && u.origin !== location.origin ? 'This does not look like a web address yet.' : /\s/.test(v) ? 'A web address has no spaces.' : null; } catch { return 'This does not look like a web address yet.'; } };
/** Ten digits typed in India get their country code. */
export const phoneIn = (v) => { const d = String(v || '').replace(/\D/g, ''); return boot.value.site.currency === 'INR' && !/^\s*\+/.test(v) && /^[6-9]\d{9}$/.test(d) ? '+91 ' + d.slice(0, 5) + ' ' + d.slice(5) : v; };
const Url = ({ label, value, onChange, hint, placeholder = 'https://' }) => <Text label={label} type="url" value={value} placeholder={placeholder} spellcheck={false} autocapitalize="off" onInput={onChange} onDone={(v) => { const w = web(v); if (w !== v) onChange(w); }} error={value && value.length > 6 ? badWeb(value) : null} hint={hint} />;
const Tel = ({ label, value, onChange, hint }) => <Text label={label} type="tel" value={value} onInput={onChange} onDone={(v) => { const w = phoneIn(v); if (w !== v) onChange(w); }} hint={hint || 'With the country code.'} />;

/** The part of the page under a box, as readers will see it when a product has no photo of its own. */
function Cut({ b, h }) {
  const s = b.sheets[h.page - 1]; if (!s || h.w < 0.06 || h.h < 0.04) return null;
  return <span class="cut-pic" style={{ aspectRatio: (h.w * b.ratio) / h.h }}><img src={s.m} alt="" style={{ width: 100 / h.w + '%', left: (-h.x / h.w) * 100 + '%', top: (-h.y / h.h) * 100 + '%' }} /></span>;
}
function Gallery({ value = [], onChange }) {
  const [open, set] = useState(false), keyed = value.map((x, i) => ({ ...x, k: i + x.src }));
  return <div class="field"><label>Pictures</label>{value.length > 0 && <Sortable class="list is-tight" items={keyed} id={(x) => x.k} grip onChange={(l) => onChange(l.map(({ k, ...x }) => x))}>{(x, i) => <><span class="grip" data-grip><Icon i={iDotsSixVertical} /></span><img class="tiny" src={x.src} alt="" /><input type="text" class="bare" aria-label={`Caption ${i + 1}`} placeholder="Caption" value={x.caption} onInput={(e) => onChange(value.map((y, n) => (n === i ? { ...y, caption: e.currentTarget.value } : y)))} /><Button small kind="plain" icon={iX} label="Remove" onClick={() => onChange(value.filter((_, n) => n !== i))} /></>}</Sortable>}<div><Button small icon={iPlus} onClick={() => set(true)}>Add pictures</Button></div>{open && <PictureDialog many long={2400} onClose={() => set(false)} onPick={(l) => { set(false); onChange([...value, ...l.map((src) => ({ src, caption: '' }))].slice(0, 40)); }} />}</div>;
}

function Fields({ bk, b, h }) {
  const d = h.data, set = (k) => (v) => bk.hotspot(h.id, { data: { [k]: v } }), t = (k, label, p = {}) => <Text label={label} value={d[k]} onInput={set(k)} {...p} />, first = useRef(); void first;
  switch (h.type) {
    case 'product': return <>{t('name', 'Name')}<div class="pair">{t('code', 'Code')}{t('price', 'Price', { placeholder: '₹1,250' })}</div><div class="pair">{t('was', 'Price before', { hint: 'Shown struck through.' })}{t('cta', 'Button', { placeholder: 'View online' })}</div>{t('text', 'Details', { area: 3 })}
      <Picture label="Photo" value={d.image} onChange={set('image')} long={1600} hint={d.image ? null : h.w >= 0.06 && h.h >= 0.04 ? 'Without one, readers see this part of the page:' : 'Without one, make the box larger so it covers the product. That part of the page is then shown.'} />{!d.image && <Cut b={b} h={h} />}
      <Url label="Link to buy or read more" value={d.url} onChange={set('url')} hint="Optional. Your online shop, for example." /></>;
    case 'link': return <><Url label="Address" value={d.url} onChange={set('url')} /><Segment wide label="Opens" value={d.target || 'new'} onChange={set('target')} options={[['new', 'In a new tab'], ['same', 'In the same tab']]} /></>;
    case 'page': return <div class="jump"><Text label="Go to page" type="number" min="1" max={b.sheets.length} value={d.page} onInput={(v) => set('page')(v === '' ? '' : clamp(+v || 1, 1, b.sheets.length))} />{b.sheets[d.page - 1] && <img src={b.sheets[d.page - 1].s} alt="" />}</div>;
    case 'email': return <>{t('email', 'Email address', { type: 'email' })}{t('subject', 'Subject')}</>;
    case 'phone': return <Tel label="Phone number" value={d.phone} onChange={set('phone')} />;
    case 'whatsapp': return <><Tel label="WhatsApp number" value={d.phone} onChange={set('phone')} />{t('text', 'Message that is already typed', { area: 2, placeholder: `Hello, I am looking at ${b.title}.` })}</>;
    case 'image': return <><Picture label="Picture" value={d.src} onChange={set('src')} long={2400} />{h.style === 'embed' ? <Segment wide label="In its box" value={d.fit || 'cover'} onChange={set('fit')} options={[['cover', 'Fill it'], ['contain', 'Show all of it']]} /> : t('caption', 'Caption')}</>;
    case 'gallery': return <Gallery value={d.images} onChange={set('images')} />;
    case 'video': return <>{!kept(d.url) && <Url label="Address" value={d.url} onChange={set('url')} placeholder="https://youtu.be/…" hint="From YouTube or Vimeo, or a link to an MP4 file." />}<Media kind="film" label={kept(d.url) ? 'Film' : 'Or your own film'} value={kept(d.url) ? d.url : ''} onChange={set('url')} />{h.style === 'embed' && /\.(mp4|webm|mov)(\?|$)/i.test(d.url || '') && <Toggle label="Plays silently by itself" on={d.autoplay} onChange={set('autoplay')} />}<Picture label="Picture before it plays" value={d.poster} onChange={set('poster')} long={1600} /></>;
    case 'audio': return <><Media kind="sound" label="Sound" value={kept(d.url) ? d.url : ''} onChange={set('url')} />{!kept(d.url) && <Url label="Or its address on the web" value={d.url} onChange={set('url')} placeholder="https://…/song.mp3" />}</>;
    case 'iframe': return <Url label="Address of the page" value={d.url} onChange={set('url')} hint="Use the embed address from Google Maps, Typeform, Matterport and the like. Some websites refuse to be shown inside others." />;
    default: return <>{t('title', 'Heading')}{t('text', 'Text', { area: 5 })}</>;
  }
}

function One({ bk, b, h }) {
  const [name, icon] = KINDS[h.type], set = (o) => bk.hotspot(h.id, o), miss = lacks(h, b.sheets.length), box = useRef(), pct = (k) => (v) => { if (v !== '') set(tidy({ ...h, [k]: +v / 100 })); };
  useEffect(() => { if (!matchMedia('(pointer: coarse)').matches && miss) box.current?.querySelector('input:not([type=radio]), textarea')?.focus({ preventScroll: true }); }, [h.id]);
  const all = async () => { const n = b.sheets.length - 1; if (await ask({ title: `Put it on every page?`, text: `${plural(n, 'copy', 'copies')} will be added in the same place on the other pages.`, yes: 'Add copies' })) { const { id, ...x } = h; bk.set({ hotspots: [...b.hotspots, ...b.sheets.map((_, i) => i + 1).filter((p) => p !== h.page).map((p) => ({ ...x, id: newId(), page: p }))] }); say('Added to every page'); } };
  return <div class="one" ref={box}>
    <header><button type="button" class="one-back" onClick={() => { bk.sel.value = null; }}><Icon i={iArrowLeft} /><Icon i={icon} /><b>{name}</b></button><Menu label="More" items={[{ text: 'Make a copy', icon: iCopy, run: () => copy(bk, h) }, b.sheets.length > 1 && { text: 'Put it on every page', icon: iStack, run: all }]} /><Button kind="plain" icon={iTrash} label="Delete" onClick={() => bk.dropHotspot(h.id)} /></header>
    <div class="group-body">
      {miss && <p class="hint">{miss}</p>}
      <Fields bk={bk} b={b} h={h} key={h.id} />
      <Segment wide label="How it looks" value={h.style} onChange={(style) => set({ style, ...(style === 'button' && !h.label ? { label: name } : {}) })} options={FITS[h.type].map((k) => [k, LOOKS[k]])} />
      {h.style !== 'embed' && <Text label={h.style === 'button' ? 'Words on the button' : 'Name when pointed at'} value={h.label} placeholder={nameOf({ ...h, label: '' })} onInput={(v) => set({ label: v })} />}
      {['marker', 'button'].includes(h.style) && <Color label="Colour" value={h.color} none="Default" near={[boot.value.account.brand.accent, b.tint, '#ffffff', '#10201b', '#b3261e']} onChange={(v) => set({ color: v })} />}
      {h.style !== 'embed' && <Toggle label="Draw attention to it" hint="A soft pulse when the page opens." on={h.animate} onChange={(v) => set({ animate: v })} />}
      <details class="place-at"><summary>Exact size and place<Icon i={iCaretDown} /></summary><div class="four">{[['x', 'Left'], ['y', 'Top'], ['w', 'Width'], ['h', 'Height']].map(([k, t]) => <Text label={t + ' %'} type="number" step="0.1" min="0" max="100" value={Math.round(h[k] * 1000) / 10} onInput={pct(k)} />)}</div></details>
    </div>
  </div>;
}

export function SpotsPanel({ bk, b, tool, setTool, area, setArea }) {
  const h = b.hotspots.find((x) => x.id === bk.sel.value); if (h) return <One bk={bk} b={b} h={h} key={h.id} />;
  const page = bk.page.value, list = b.hotspots.filter((x) => x.page === page), others = b.hotspots.length - list.length;
  const choose = (k) => { if (!free(k)) return larger(); if (area) { make(bk, k, area); setArea(null); } else setTool(tool === k ? null : k); return null; };
  return <>
    <Group title={area ? 'What should happen here?' : 'Add to the page'}>
      <p class="soft small">{area ? 'Choose one for the area you drew.' : tool ? 'Now draw a box on the page, or click once where it should go.' : 'Choose one, then draw it on the page. Or draw first and choose after.'}</p>
      <div class="kinds">{Object.entries(KINDS).map(([k, [t, i, s]]) => <button type="button" aria-pressed={tool === k} class={cx(!free(k) && 'is-locked')} onClick={() => choose(k)} title={s}><Icon i={i} /><b>{t}</b>{!free(k) && <Icon i={iLockSimple} class="kind-lock" />}</button>)}</div>
      {area && <div><Button small kind="plain" onClick={() => setArea(null)}>Never mind</Button></div>}
    </Group>
    <Group title={`On page ${page}`}>{list.length ? <ul class="spots">{list.map((x) => <li><button type="button" onClick={() => { bk.sel.value = x.id; }}><Icon i={KINDS[x.type][1]} /><span><b>{nameOf(x)}</b><small>{lacks(x, b.sheets.length) || (x.type === 'product' && x.data.price) || KINDS[x.type][0]}</small></span></button></li>)}</ul> : <p class="soft small">Nothing here yet.{others > 0 && ` ${plural(others, 'interaction')} on other pages.`}</p>}</Group>
  </>;
}
