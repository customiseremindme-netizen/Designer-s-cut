import { useState, useEffect, useRef } from 'preact/hooks';
import { api, download } from '../lib/api.js';
import { boot, useLoad, useTitle, can, has, say, setCount, useMedia } from '../lib/store.js';
import { ago, dayTime, plural } from '../lib/format.js';
import { Button, Dialog, Icon, Loaded, Page, Empty, Segment, ask, cx } from '../ui/kit.jsx';
import { Locked } from '../ui/bits.jsx';
import { iMagnifyingGlass, iDownloadSimple, iWhatsappLogo, iEnvelopeSimple, iPhone, iCheck, iTrash, iArrowCounterClockwise } from '../../shared/icons.js';

const who = (l) => l.name || l.email || l.phone || 'A reader';
let regions; try { regions = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { /* codes will do */ }

function Letter({ l, onDone, onDrop, close }) {
  const n = l.phone.replace(/\D/g, ''), items = l.items, main = ['name', 'email', 'phone'];
  const hello = `Hello${l.name ? ' ' + l.name.split(' ')[0] : ''}, thank you for your enquiry about ${items.length ? items.slice(0, 3).map((i) => i.name).join(', ') : l.book || 'our catalogue'}.`;
  return <div class="stack">
    <div class="row is-wrap">{n && <Button kind="main" icon={iWhatsappLogo} href={`https://wa.me/${n.length === 10 ? '91' + n : n}?text=${encodeURIComponent(hello)}`} target="_blank" rel="noopener">WhatsApp</Button>}{l.email && <Button kind={n ? 'quiet' : 'main'} icon={iEnvelopeSimple} href={`mailto:${l.email}?subject=${encodeURIComponent('Your enquiry' + (l.book ? ': ' + l.book : ''))}&body=${encodeURIComponent(hello)}`}>Email</Button>}{n && <Button icon={iPhone} href={`tel:${l.phone}`}>Call</Button>}</div>
    {items.length > 0 && <table class="asked"><thead><tr><th>Asked about</th><th style={{ textAlign: 'right' }}>Quantity</th></tr></thead><tbody>{items.map((i) => <tr><td><b>{i.name}</b><small>{[i.code, i.price, i.page && `page ${i.page}`].filter(Boolean).join(', ')}</small></td><td>{i.qty}</td></tr>)}</tbody></table>}
    <dl class="facts">{l.fields.map((x) => <><dt>{x.label}</dt><dd>{x.value}</dd></>)}<dt>Flipbook</dt><dd>{l.book ? (can('editor') ? <a href={'/admin/books/' + l.book_uid}>{l.book}</a> : l.book) : 'Deleted'}{l.page > 0 && `, page ${l.page}`}</dd><dt>Received</dt><dd>{dayTime(l.created_at)}{l.country && `, from ${(() => { try { return regions?.of(l.country) || l.country; } catch { return l.country; } })()}`}</dd></dl>
    {can('editor') && <div class="row">{l.status === 'new' ? <Button icon={iCheck} onClick={() => onDone(l, 'done')}>Mark as done</Button> : <Button icon={iArrowCounterClockwise} onClick={() => onDone(l, 'new')}>Mark as new</Button>}<Button kind="plain" icon={iTrash} onClick={() => onDrop(l)}>Delete</Button></div>}
  </div>;
}

export function Leads() {
  useTitle('Enquiries');
  const [status, setStatus] = useState(''), [q, setQ] = useState(''), [find, setFind] = useState(''), [sel, setSel] = useState(null), [more, setMore] = useState(false), narrow = useMedia('(max-width: 1000px)');
  const d = useLoad(`leads:${status}:${find}`, () => api.get('leads', { status, q: find })), t = useRef();
  useEffect(() => { clearTimeout(t.current); t.current = setTimeout(() => setFind(q.trim()), 260); return () => clearTimeout(t.current); }, [q]);
  const items = d.data?.items || [], cur = items.find((l) => l.uid === sel) || (narrow ? null : items[0]);
  const done = async (l, to) => { d.set((x) => ({ ...x, items: x.items.map((i) => (i.uid === l.uid ? { ...i, status: to } : i)) })); setCount('leads', boot.value.counts.leads + (to === 'done' ? -1 : 1)); try { await api.patch('leads/' + l.uid, { status: to }); } catch (e) { say(e); d.reload(); } };
  const drop = async (l) => { if (!(await ask({ title: `Delete the enquiry from ${who(l)}?`, text: 'Their details are removed for good.', yes: 'Delete', bad: true }))) return; try { await api.del('leads/' + l.uid); d.set((x) => ({ total: x.total - 1, items: x.items.filter((i) => i.uid !== l.uid) })); if (l.status === 'new') setCount('leads', boot.value.counts.leads - 1); setSel(null); } catch (e) { say(e); } };
  const next = async () => { setMore(true); try { const r = await api.get('leads', { status, q: find, offset: items.length }); d.set((x) => ({ ...x, items: [...x.items, ...r.items] })); } catch (e) { say(e); } setMore(false); };
  const about = (l) => (l.items.length ? `Asked about ${l.items.length === 1 ? l.items[0].name : plural(l.items.length, 'product')}` : `Filled in the form in ${l.book || 'a flipbook'}`);
  return <Page title="Enquiries" sub="People who asked about products or filled in a form in your flipbooks." actions={d.data?.total > 0 && <Button icon={iDownloadSimple} onClick={() => download('leads.csv').catch(say)}>Download as CSV</Button>}>
    <Locked feature="leads">This plan does not include reader forms. Readers can still message you on WhatsApp from a product.</Locked>
    <div class="bar"><span class="find"><Icon i={iMagnifyingGlass} /><input type="search" placeholder="Find a name, email or phone" aria-label="Find a name, email or phone" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></span><Segment value={status} onChange={(v) => { setStatus(v); setSel(null); }} options={[['', 'All'], ['new', 'New'], ['done', 'Done']]} /></div>
    <Loaded of={d}>{(x) => (x.items.length ? <div class="inbox">
      <div class="stack is-tight"><div class="list">{x.items.map((l) => <button type="button" key={l.uid} class={l.status === 'new' ? 'is-new' : ''} aria-pressed={cur?.uid === l.uid} onClick={() => setSel(l.uid)}><i class={cx('dot', l.status !== 'new' && 'is-off')} /><span class="list-main"><b>{who(l)}</b><small>{about(l)}</small></span><small class="soft">{ago(l.created_at)}</small></button>)}</div>{x.items.length < x.total && <Button onClick={next} busy={more}>Show more, {x.total - x.items.length} left</Button>}</div>
      {cur && !narrow && <article class="letter"><header><h2>{who(cur)}</h2></header><Letter l={cur} onDone={done} onDrop={drop} /></article>}
      {cur && narrow && <Dialog title={who(cur)} onClose={() => setSel(null)}><Letter l={cur} onDone={done} onDrop={drop} /></Dialog>}
    </div> : <Empty title={find || status ? 'Nothing matches' : 'No enquiries yet'} action={!find && !status && can('editor') && has('leads') && <Button href="/admin/books">Go to flipbooks</Button>}>{find || status ? 'Try another word, or show all enquiries.' : 'Mark products on a page, or switch on the reader form under Access in a flipbook. What readers send lands here and in your email.'}</Empty>)}</Loaded>
  </Page>;
}
