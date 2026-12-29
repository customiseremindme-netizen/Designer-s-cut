/** The pages themselves: their order, adding and taking away, and the contents list. */
import { useState, useEffect, useRef } from 'preact/hooks';
import { api, download } from '../lib/api.js';
import { say, useBusy, forget } from '../lib/store.js';
import { plural, size } from '../lib/format.js';
import { Button, Icon, Menu, ask, cx } from '../ui/kit.jsx';
import { Sortable } from '../ui/sortable.jsx';
import { pickFiles } from '../lib/pick.js';
import { Group } from './design.jsx';
import { iPlus, iTrash, iArrowsClockwise, iDownloadSimple, iX, iArrowLeft, iArrowRight, iCaretLineLeft, iCaretLineRight, iCheck, iFilePlus, iFilePdf } from '../../shared/icons.js';

/** Sends the new order. The server moves products, links and contents along with their pages. */
async function arrange(bk, files, text) {
  const was = bk.data.value, by = Object.fromEntries(was.sheets.map((s) => [s.file, s]));
  await bk.flush();
  bk.data.value = { ...bk.data.value, sheets: files.map((f) => by[f]) };
  try { bk.fresh(await api.post(`books/${bk.id}/arrange`, { files })); forget('home'); if (text) say(text); } catch (e) { bk.data.value = was; say(e); }
}

export function PageGrid({ bk, b }) {
  const [on, setOn] = useState([]), [busy, run] = useBusy(), last = useRef(null), files = b.sheets.map((s) => s.file);
  useEffect(() => setOn((o) => o.filter((f) => files.includes(f))), [b.sheets]);
  const pick = (e, f) => {
    if (e.shiftKey && last.current) { const [x, y] = [files.indexOf(last.current), files.indexOf(f)].sort((p, q) => p - q); setOn((o) => [...new Set([...o, ...files.slice(x, y + 1)])]); } else { setOn((o) => (o.includes(f) ? o.filter((x) => x !== f) : [...o, f])); last.current = f; }
  };
  const go = (l, text) => run('arrange', () => arrange(bk, l, text)), rest = files.filter((f) => !on.includes(f)), mine = files.filter((f) => on.includes(f));
  const drop = async (l) => {
    if (l.length === files.length) return say('A flipbook needs at least one page.', { bad: true });
    const spots = b.hotspots.filter((h) => l.includes(files[h.page - 1])).length;
    if (!(await ask({ title: `Delete ${plural(l.length, 'page')}?`, text: spots ? `${plural(spots, 'interaction')} on ${l.length === 1 ? 'it' : 'them'} will go too.` : 'You can add the pages again from the PDF.', yes: 'Delete', bad: true }))) return;
    setOn([]); await go(files.filter((f) => !l.includes(f)), 'Deleted');
  };
  return <div class="grid-stage" data-scroll>
    <div class={cx('grid-bar', on.length && 'is-on')}>{on.length ? <><b>{plural(on.length, 'page')} selected</b><div class="acts"><Button small icon={iCaretLineLeft} onClick={() => go([...mine, ...rest])}>To the front</Button><Button small icon={iCaretLineRight} onClick={() => go([...rest, ...mine])}>To the back</Button><Button small icon={iTrash} onClick={() => drop(on)}>Delete</Button><Button small kind="plain" onClick={() => setOn([])}>Cancel</Button></div></> : <span class="soft">Drag pages to change their order. Click to select.</span>}</div>
    <Sortable class="grid" tag="ol" items={b.sheets} id={(s) => s.file} off={!!busy} onChange={(l) => go(l.map((s) => s.file))} itemProps={(s) => ({ class: cx('sheet', on.includes(s.file) && 'is-on') })}>{(s, i) => <>
      <span class="sheet-pic" style={{ aspectRatio: b.ratio }} role="checkbox" aria-checked={on.includes(s.file)} tabIndex={-1} aria-label={`Page ${i + 1}`} onClick={(e) => pick(e, s.file)}><img src={s.s} alt="" loading="lazy" draggable={false} />{on.includes(s.file) && <Icon i={iCheck} />}</span>
      <span class="sheet-foot"><b>{i + 1}</b><Menu small label={`Page ${i + 1}`} items={[{ text: 'Add pages before', icon: iFilePlus, run: () => pickFiles({ how: 'insert', book: bk.data.value, at: i }) }, { text: 'Add pages after', icon: iFilePlus, run: () => pickFiles({ how: 'insert', book: bk.data.value, at: i + 1 }) }, '-', { text: 'Delete page', icon: iTrash, bad: true, run: () => drop([s.file]) }]} /></span></>}</Sortable>
  </div>;
}

function Contents({ bk, b }) {
  const list = b.outline, set = (l) => bk.set({ outline: l }), at = (i, o) => set(list.map((x, k) => (k === i ? { ...x, ...o } : x))), box = useRef(), max = b.sheets.length;
  const sort = () => { const l = [...list].sort((x, y) => x.page - y.page); if (l.some((x, i) => x !== list[i])) set(l); };
  const add = () => { set([...list, { title: '', page: Math.min(max, (list.at(-1)?.page || 0) + 1), level: 0 }]); requestAnimationFrame(() => [...box.current.querySelectorAll('input[type=text]')].at(-1)?.focus()); };
  return <div ref={box} class="stack is-tight">
    <p class="soft small">Readers open this list to jump to a chapter.</p>
    {list.length > 0 && <ul class="toc">{list.map((x, i) => <li style={{ '--l': x.level }}><input type="text" aria-label={`Entry ${i + 1}`} placeholder="Chapter" value={x.title} maxlength={160} onInput={(e) => at(i, { title: e.currentTarget.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /><input type="number" aria-label="Page" min="1" max={max} value={x.page} onChange={(e) => at(i, { page: Math.min(max, Math.max(1, +e.currentTarget.value || 1)) })} onBlur={sort} /><Button kind="plain" small icon={x.level ? iArrowLeft : iArrowRight} label={x.level ? 'Move out' : 'Move in, under the entry above'} disabled={!i} onClick={() => at(i, { level: x.level ? 0 : 1 })} /><Button kind="plain" small icon={iX} label={`Remove ${x.title || 'entry'}`} onClick={() => set(list.filter((_, k) => k !== i))} /></li>)}</ul>}
    <div><Button small icon={iPlus} onClick={add}>Add an entry</Button></div>
  </div>;
}

export function PagesPanel({ bk, b }) {
  const [busy, run] = useBusy();
  return <>
    <Group title="Pages">
      <div class="stack is-tight">
        <Button icon={iFilePlus} class="is-wide" onClick={() => pickFiles({ how: 'insert', book: bk.data.value, at: b.sheets.length })}>Add pages at the end</Button>
        <Button icon={iArrowsClockwise} class="is-wide" onClick={() => pickFiles({ how: 'replace', book: bk.data.value })}>Replace with a new PDF</Button>
        <p class="hint">For a new edition or a corrected price list. The link, the design, embeds and everything you placed on the pages stay.</p>
      </div>
      {b.source && <div class="file"><Icon i={iFilePdf} /><span><b>{b.source.name}</b><small>Original, {size(b.source.size)}</small></span><Button small kind="plain" icon={iDownloadSimple} label="Download the original PDF" busy={busy === 'get'} onClick={() => run('get', () => download(`books/${b.uid}/source`))} /></div>}
    </Group>
    <Group title="Contents list"><Contents bk={bk} b={b} /></Group>
  </>;
}
