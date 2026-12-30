/** How a flipbook looks and moves. Used in the editor and for the starting style of new flipbooks. */
import { useState } from 'preact/hooks';
import { Button, Color, Icon, Range, Segment, Select, Text, Toggle, cx } from '../ui/kit.jsx';
import { Media } from '../ui/media.jsx';
import { Picture } from '../ui/picture.jsx';
import { iCaretDown } from '../../shared/icons.js';

/** Little drawings of each page effect. */
const P = (d, o = {}) => <path d={d} {...o} />, page = 'var(--pg)', back = 'var(--pg2)', edge = 'var(--ln)';
const ART = {
  magazine: <>{P('M10 9h22v30H10z', { fill: back })}{P('M32 9h22v30H32z', { fill: page })}{P('M32 9c9-5 15-3 17 1v29c-3-4-9-5-17 0z', { fill: page, stroke: edge })}{P('M32 9v30', { stroke: edge })}</>,
  book: <>{P('M7 8h50v34H7z', { fill: 'var(--ln)' })}{P('M10 7h21v30H10z', { fill: back })}{P('M33 7h21v30H33z', { fill: page })}{P('M10 38.5h21M33 38.5h21M10 40h21M33 40h21', { stroke: page })}{P('M32 7v30', { stroke: edge })}</>,
  album: <>{P('M8 10h23v28H8z', { fill: back, stroke: edge })}{P('M32 10l19-6v28l-19 6z', { fill: page, stroke: edge })}{P('M51 4l3 1v28l-3-1z', { fill: 'var(--ln)' })}</>,
  notebook: <>{P('M8 9h22v30H8z', { fill: back })}{P('M34 9h22v30H34z', { fill: page })}{[13, 18, 23, 28, 33].map((y) => P(`M28.5 ${y}h7`, { stroke: 'var(--ring)', 'stroke-width': 2, 'stroke-linecap': 'round' }))}</>,
  slider: <>{P('M20 7h24v34H20z', { fill: page, stroke: edge })}{P('M2 11h13v26H2zM49 11h13v26H49z', { fill: back })}{P('M10 24H5m2-2.5L4.5 24 7 26.5M54 24h5m-2-2.5l2.5 2.5-2.5 2.5', { stroke: 'var(--ring)', fill: 'none', 'stroke-width': 1.5 })}</>,
  coverflow: <>{P('M21 8h22v32H21z', { fill: page, stroke: edge })}{P('M5 13l12-3v28L5 35zM59 13l-12-3v28l12-3z', { fill: back, stroke: edge })}</>,
  cards: <>{P('M25 9h22v31H25z', { fill: back, stroke: edge, transform: 'rotate(9 36 24)' })}{P('M23 9h22v31H23z', { fill: back, stroke: edge, transform: 'rotate(4 34 24)' })}{P('M19 8h22v32H19z', { fill: page, stroke: edge })}</>,
  scroll: <>{P('M18 -8h28v20H18z', { fill: back })}{P('M18 14h28v20H18z', { fill: page, stroke: edge })}{P('M18 36h28v20H18z', { fill: back })}{P('M56 13v22m-2.5-3l2.5 3 2.5-3', { stroke: 'var(--ring)', fill: 'none', 'stroke-width': 1.5 })}</>
};
const EFFECTS = [['magazine', 'Magazine', 'Soft pages that bend'], ['book', 'Hardcover', 'Stiff covers, page block'], ['album', 'Album', 'Thick boards, flat spreads'], ['notebook', 'Spiral', 'Wire binding'], ['slider', 'Slider', 'Pages slide past'], ['coverflow', 'Cover flow', 'Pages stand in a row'], ['cards', 'Cards', 'A stack you flick'], ['scroll', 'Scroll', 'One long page']];
const FLIPS = ['magazine', 'book', 'album', 'notebook'];

export function mix(a, b, k) { const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join(''); }
export function looks(tint, accent) {
  const t = /^#[\da-f]{6}$/i.test(tint || '') ? tint : '#c9d3cd';
  return [
    ['Daylight', { type: 'color', color: '#e4e7e3' }, 'light'], ['From the cover', { type: 'gradient', color: mix(t, '#ffffff', 0.22), color2: mix(t, '#000000', 0.16), angle: 165 }, 'auto'], ['Linen', { type: 'pattern', pattern: 'linen', color: '#e6dfd3' }, 'light'],
    ['Cutting mat', { type: 'pattern', pattern: 'mat', color: accent || '#0f4d3f' }, 'light'], ['Spotlight', { type: 'pattern', pattern: 'spot', color: '#33413c' }, 'dark'], ['Evening', { type: 'gradient', color: '#29342f', color2: '#0f1613', angle: 170 }, 'dark']
  ];
}
export function backdrop(b) {
  const g = b.type === 'gradient' ? `linear-gradient(${b.angle ?? 160}deg, ${b.color}, ${b.color2})` : b.type === 'image' && b.image ? `url("${b.image}") center / cover` : b.type === 'pattern' ? { mat: 'linear-gradient(rgb(214 240 226 / .22) 1px, transparent 1px) 0 0 / 12px 12px, linear-gradient(90deg, rgb(214 240 226 / .22) 1px, transparent 1px) 0 0 / 12px 12px', dots: 'radial-gradient(rgb(0 0 0 / .3) 1px, transparent 1.3px) 0 0 / 9px 9px', linen: 'repeating-linear-gradient(0deg, rgb(255 255 255 / .2) 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, rgb(0 0 0 / .1) 0 1px, transparent 1px 3px)', spot: 'radial-gradient(75% 70% at 50% 42%, rgb(255 255 255 / .34), transparent 70%)' }[b.pattern] : '';
  return { background: g ? `${g}${b.type === 'pattern' ? `, ${b.color}` : ''}` : b.color };
}

export function Group({ title, children, open: first = true }) { const [open, set] = useState(first); return <section class={cx('group', open && 'is-open')}><h2><button type="button" aria-expanded={open} onClick={() => set(!open)}>{title}<Icon i={iCaretDown} /></button></h2>{open && <div class="group-body">{children}</div>}</section>; }

export function Design({ s, set, many, tint, accent, landscape }) {
  const b = s.background, flips = FLIPS.includes(s.effect), two = flips, bg = (k) => (v) => set('background.' + k, v), pct = (v) => Math.round(v * 100) + '%';
  const same = (l) => b.type === l[1].type && b.color === l[1].color && (b.type !== 'pattern' || b.pattern === l[1].pattern);
  return <>
    <Group title="Page effect">
      <fieldset class="effects" aria-label="Page effect">{EFFECTS.map(([v, t, d]) => <label title={d}><input type="radio" name="effect" checked={s.effect === v} onChange={() => set('effect', v)} /><span><svg viewBox="0 0 64 48" aria-hidden="true">{ART[v]}</svg>{t}</span></label>)}</fieldset>
      {two && <Segment wide label="Pages shown" value={s.layout} onChange={(v) => set('layout', v)} options={[['auto', 'Fit the screen'], ['double', 'Two'], ['single', 'One']]} />}
      {flips && <Toggle label="First page is a cover" hint="Off when the first two pages belong side by side." on={s.cover} onChange={(v) => set('cover', v)} />}
      <Segment wide label="Reads from" value={s.direction} onChange={(v) => set('direction', v)} options={[['ltr', 'Left to right'], ['rtl', 'Right to left']]} />
    </Group>
    <Group title="Background">
      <div class="looks">{looks(tint, accent).map((l) => <button type="button" aria-pressed={same(l)} onClick={() => many({ background: l[1], panel: l[2], tone: 'auto' })}><span style={backdrop(l[1])}><i style={{ aspectRatio: landscape ? '1.4' : '.72' }} /></span>{l[0]}</button>)}</div>
      <Segment wide value={b.type} onChange={bg('type')} options={[['color', 'Colour'], ['gradient', 'Blend'], ['pattern', 'Pattern'], ['image', 'Picture']]} />
      {b.type === 'pattern' && <Segment wide small value={b.pattern} onChange={bg('pattern')} options={[['mat', 'Mat'], ['dots', 'Dots'], ['linen', 'Linen'], ['spot', 'Spotlight']]} />}
      {b.type === 'image' ? <><Picture label="Picture" value={b.image} onChange={bg('image')} long={2400} hint="A calm photo works best. It sits behind the book." />{b.image && <><Segment wide small value={b.fit} onChange={bg('fit')} options={[['cover', 'Fill the screen'], ['tile', 'Repeat']]} /><Range label="Darken" value={b.dim} max={0.9} onChange={bg('dim')} show={pct} /><Range label="Blur" value={b.blur} max={60} step={1} onChange={bg('blur')} show={(v) => v + ' px'} /></>}</> : <><Color label={b.type === 'gradient' ? 'From' : 'Colour'} value={b.color} onChange={bg('color')} near={[tint, accent, '#ffffff', '#e4e7e3', '#e6dfd3', '#10201b']} />{b.type === 'gradient' && <><Color label="To" value={b.color2} onChange={bg('color2')} near={[tint, accent, '#cfd6d1', '#10201b']} /><Range label="Angle" value={b.angle} max={360} step={5} onChange={bg('angle')} show={(v) => v + '°'} /></>}</>}
    </Group>
    <Group title="Colours of the controls">
      <Color label="Highlight colour" value={s.accent} none="Brand" onChange={(v) => set('accent', v)} near={[accent, tint, '#0f4d3f', '#b3261e', '#1f4fa3', '#10201b']} />
      <Segment wide label="Icons and text" value={s.tone} onChange={(v) => set('tone', v)} options={[['auto', 'Automatic'], ['light', 'Dark on light'], ['dark', 'Light on dark']]} />
      <Segment wide label="Panels and buttons" value={s.panel} onChange={(v) => set('panel', v)} options={[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']]} />
    </Group>
    <Group title="Paper" open={false}>
      {flips && <Range label="Turning speed" value={2300 - s.speed} min={300} max={2000} step={50} onChange={(v) => set('speed', 2300 - v)} show={() => (s.speed / 1000).toFixed(2) + ' s'} />}
      {flips && <Range label="Shading near the fold" value={s.shading} max={1.6} step={0.05} onChange={(v) => set('shading', v)} show={pct} />}
      <Range label="Shadow under the book" value={s.shadow} max={1.6} step={0.05} onChange={(v) => set('shadow', v)} show={pct} />
      <Range label="Rounded corners" value={s.corners} max={40} step={1} onChange={(v) => set('corners', v)} show={(v) => v + ' px'} />
      {flips && <Toggle label="Glossy paper" hint="Light glides over a page as it turns." on={s.gloss} onChange={(v) => set('gloss', v)} />}
      {flips && <Toggle label="Show the page edges" hint="The stack on each side grows and shrinks as you read." on={s.edges} onChange={(v) => set('edges', v)} />}
      {flips && <Toggle label="Corner lifts under the pointer" on={s.peek} onChange={(v) => set('peek', v)} />}
    </Group>
  </>;
}

const CONTROLS = [['title', 'Title'], ['search', 'Search the text'], ['contents', 'Contents list'], ['thumbs', 'All pages'], ['zoom', 'Zoom'], ['fullscreen', 'Full screen'], ['saved', 'Save pages', 'Readers mark pages and find them again.'], ['copy', 'Copy text', 'Readers can select the words on a page.'], ['share', 'Share'], ['embed', 'Embed code in the share panel'], ['download', 'Download the PDF'], ['print', 'Print'], ['sound', 'Sound switch'], ['autoplay', 'Play by itself'], ['arrows', 'Arrows beside the book'], ['ruler', 'Page ruler']];
const share = (v) => Math.round(v * 100) + '%';

/** A tune behind the pages, all through or only for some of them. */
function Music({ m, set, pages }) {
  const n = (k) => (v) => { if (v !== '' || k === 'to') set('music.' + k, v === '' ? 0 : Math.max(1, Math.min(pages, Math.round(+v) || 1))); };
  return <>
    <Media kind="sound" label="Background music" value={m.src} onChange={(v) => set('music.src', v)} hint={m.src ? 'It starts with the reader’s first touch, and pauses for films. The sound switch turns it off.' : 'Use music you have the rights to.'} />
    {m.src && <><Range label="Music volume" value={m.volume} step={0.05} onChange={(v) => set('music.volume', v)} show={share} />
      {pages > 1 && <div class="pair"><Text label="From page" type="number" min="1" max={pages} value={m.from} onInput={n('from')} /><Text label="To page" type="number" min="1" max={pages} value={m.to || ''} placeholder="The last" onInput={n('to')} error={m.to && m.to < m.from ? 'This is before it starts.' : null} /></div>}
      <Toggle label="Start again at the end" on={m.loop} onChange={(v) => set('music.loop', v)} /></>}
  </>;
}

export function Controls({ s, set, need, source = true, pages }) {
  const c = (k) => (v) => set('controls.' + k, v);
  return <>
    <Group title="Toolbar">
      <fieldset class="bars" aria-label="Toolbar">{[['split', 'Top and bottom'], ['bottom', 'Bottom'], ['minimal', 'Minimal'], ['none', 'None']].map(([v, t]) => <label><input type="radio" name="bar" checked={s.toolbar === v} onChange={() => set('toolbar', v)} /><span><i class={'is-' + v} />{t}</span></label>)}</fieldset>
      {s.toolbar !== 'none' && <div>{CONTROLS.map(([k, t, about]) => <Toggle label={t} hint={k === 'download' && !source ? 'The original PDF is not stored for this flipbook.' : about} on={s.controls[k]} onChange={c(k)} disabled={k === 'download' && !source} locked={k === 'download' ? need?.('download') : k === 'embed' ? need?.('embed') : null} />)}</div>}
      <Toggle label="Your logo" on={s.logo.show} onChange={(v) => set('logo.show', v)} />
    </Group>
    <Group title="Turning pages">
      <Segment wide label="Mouse wheel" value={s.wheel} onChange={(v) => set('wheel', v)} options={[['turn', 'Turns pages'], ['zoom', 'Zooms'], ['none', 'Nothing']]} />
      <Segment wide label="A click turns the page" value={s.clickTurn} onChange={(v) => set('clickTurn', v)} options={[['edges', 'Near the edge'], ['page', 'Anywhere on it']]} />
      <Range label="Closest zoom" value={s.maxZoom} min={1.5} max={8} step={0.5} onChange={(v) => set('maxZoom', v)} show={(v) => v + ' times'} />
      <Toggle label="Show how to turn, the first time" on={s.hint} onChange={(v) => set('hint', v)} />
      <Toggle label="Put the page number in the address" hint="So a copied link opens the same page." on={s.deepLink} onChange={(v) => set('deepLink', v)} />
      {pages > 1 && <Range label="Opens at page" value={Math.min(s.start, pages)} min={1} max={pages} step={1} onChange={(v) => set('start', v)} />}
    </Group>
    <Group title="Sound">
      <Toggle label="Page sound" on={s.sound.on} onChange={(v) => set('sound.on', v)} />{s.sound.on && <Range label="Volume" value={s.sound.volume} step={0.05} onChange={(v) => set('sound.volume', v)} show={share} />}
      {pages > 0 && <Music m={s.music} set={set} pages={pages} />}
    </Group>
    <Group title="Playing by itself">
      <Toggle label="Start playing by itself" hint="For shop windows and event screens." on={s.autoplay.on} onChange={(v) => set('autoplay.on', v)} />{s.autoplay.on && <><Range label="Seconds on each page" value={s.autoplay.seconds} min={2} max={60} step={1} onChange={(v) => set('autoplay.seconds', v)} /><Toggle label="Start again at the end" on={s.autoplay.loop} onChange={(v) => set('autoplay.loop', v)} /></>}
    </Group>
    <Group title="Product enquiries">
      <Toggle label="Readers can collect products" hint="They pick products from the pages and send you the list." on={s.enquiry.enabled} onChange={(v) => set('enquiry.enabled', v)} />
      {s.enquiry.enabled && <><Toggle label="Send by WhatsApp" on={s.enquiry.whatsapp} onChange={(v) => set('enquiry.whatsapp', v)} /><Toggle label="Send by form" on={s.enquiry.form} onChange={(v) => set('enquiry.form', v)} locked={need?.('leads')} /></>}
    </Group>
  </>;
}
