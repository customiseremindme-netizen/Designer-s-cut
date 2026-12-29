import { useState } from 'preact/hooks';
import { api } from '../lib/api.js';
import { boot, useLoad, useTitle, can, has, say } from '../lib/store.js';
import { plural, bare } from '../lib/format.js';
import { Button, Dialog, Icon, Loaded, Page, Empty, Text, Toggle, CopyField, Menu, Wait, useForm, ask, cx } from '../ui/kit.jsx';
import { Sortable } from '../ui/sortable.jsx';
import { Cover, Locked } from '../ui/bits.jsx';
import { copyText } from './books.jsx';
import { iPlus, iArrowSquareOut, iLinkSimple, iTrash, iPencilSimple, iDotsSixVertical, iX, iCheck, iEyeSlash } from '../../shared/icons.js';

function Edit({ shelf, books, onClose, onSaved, onGone }) {
  const f = useForm({ title: '', intro: '', slug: '', visible: true, books: [], ...shelf }), by = Object.fromEntries(books.map((b) => [b.uid, b])), on = f.v.books.map((u) => by[u]).filter(Boolean), rest = books.filter((b) => !f.v.books.includes(b.uid));
  const save = () => f.run(async (v) => { const body = { title: v.title, intro: v.intro, slug: v.slug, visible: v.visible, books: v.books }; const r = shelf ? await api.patch('shelves/' + shelf.uid, body) : await api.post('shelves', body); say('Shelf saved'); onSaved(r); });
  const drop = async () => { if (!(await ask({ title: `Delete “${shelf.title}”?`, text: 'The flipbooks on it stay. Only the shelf and its link go.', yes: 'Delete shelf', bad: true }))) return; try { await api.del('shelves/' + shelf.uid); onGone(shelf); } catch (e) { say(e); } };
  const site = boot.value.account.url.replace(/\/$/, '');
  return <Dialog side title={shelf ? 'Edit shelf' : 'New shelf'} onClose={onClose} onSubmit={save} foot={<>{shelf && <Button kind="plain" icon={iTrash} onClick={drop} style={{ marginRight: 'auto' }}>Delete</Button>}<Button onClick={onClose}>Cancel</Button><Button kind="main" type="submit" busy={f.busy}>Save</Button></>}>
    <Text label="Name" {...f.bind('title')} placeholder="Summer collection" autofocus={!shelf} />
    <Text label="Introduction" area={2} {...f.bind('intro')} hint="Optional. Shown above the flipbooks." />
    {shelf && <Text label="Link" before={`${bare(site)}/shelf/`} {...f.bind('slug')} />}
    <Toggle label="Show on your bookshelf page" hint="When off, only people with the link can open it." on={f.v.visible} onChange={f.set('visible')} />
    <div class="field"><label>On this shelf</label>{on.length ? <Sortable class="list" items={on} grip onChange={(l) => f.set('books')(l.map((b) => b.uid))}>{(b) => <><span data-grip class="grip"><Icon i={iDotsSixVertical} /></span><span class="mini"><Cover book={b} /></span><span class="list-main"><b>{b.title}</b>{(b.status !== 'live' || b.visibility !== 'public') && <small>Hidden until it is live and public</small>}</span><Button kind="plain" small icon={iX} label={`Take ${b.title} off this shelf`} onClick={() => f.set('books')(f.v.books.filter((u) => u !== b.uid))} /></>}</Sortable> : <p class="soft small">{books.length ? 'Nothing yet. Add flipbooks from the list below.' : 'You have no flipbooks yet. Save the shelf now and add them later.'}</p>}</div>
    {rest.length > 0 && <div class="field"><label>Add to this shelf</label><div class="list">{rest.map((b) => <button type="button" onClick={() => f.set('books')([...f.v.books, b.uid])}><span class="mini"><Cover book={b} /></span><span class="list-main"><b>{b.title}</b></span><Icon i={iPlus} /></button>)}</div></div>}
  </Dialog>;
}

export function Shelves() {
  useTitle('Shelves');
  const d = useLoad('shelves', () => api.get('shelves')), books = useLoad('books', () => api.get('books')), [open, setOpen] = useState(null), edit = can('editor') && has('shelves'), { account } = boot.value;
  const by = Object.fromEntries((books.data?.books || []).map((b) => [b.uid, b])), link = (s) => `${account.url.replace(/\/$/, '')}/shelf/${s.slug}`;
  const order = async (l) => { d.set({ shelves: l }); try { await api.post('shelves/order', { uids: l.map((s) => s.uid) }); } catch (e) { say(e); d.reload(); } };
  const saved = (s) => { d.set((x) => ({ shelves: x.shelves.some((o) => o.uid === s.uid) ? x.shelves.map((o) => (o.uid === s.uid ? s : o)) : [...x.shelves, s] })); setOpen(null); };
  return <Page title="Shelves" sub="Group flipbooks into collections. Every shelf has its own link, and appears on your bookshelf page." actions={<><Button icon={iArrowSquareOut} href={account.url} target="_blank">Your bookshelf</Button>{edit && <Button kind="main" icon={iPlus} onClick={() => setOpen({})}>New shelf</Button>}</>}>
    <Locked feature="shelves">Shelves are not in this plan. All your public flipbooks still appear together on your bookshelf page.</Locked>
    <Loaded of={d}>{({ shelves }) => (shelves.length ? <Sortable class="shelf-rows" items={shelves} off={!edit} onChange={order} itemProps={() => ({ class: 'shelf-row' })}>{(s) => <>
      <header><div><h2>{edit ? <button type="button" class="plain-text" onClick={() => setOpen(s)}>{s.title}</button> : s.title}</h2><p class="soft small">{s.count ? plural(s.count, 'flipbook') : 'Empty'}{!s.visible && ', reached by link only'}</p></div><Menu label={`More for ${s.title}`} items={[edit && { text: 'Edit', icon: iPencilSimple, run: () => setOpen(s) }, { text: 'Open', icon: iArrowSquareOut, href: link(s), target: '_blank' }, { text: 'Copy link', icon: iLinkSimple, run: () => copyText(link(s)) }]} /></header>
      <div class="shelf-books">{s.books.map((u) => by[u]).filter(Boolean).slice(0, 14).map((b) => <span title={b.title}><Cover book={b} /></span>)}{!s.books.length && <p class="soft">Add flipbooks to fill this shelf.</p>}</div>
    </>}</Sortable> : has('shelves') ? <Empty title="No shelves yet" action={edit && <Button kind="main" onClick={() => setOpen({})}>Make a shelf</Button>}>A shelf groups flipbooks by season, range or language. Your bookshelf page shows every public flipbook even without one.</Empty> : null)}</Loaded>
    {open && (books.data ? <Edit shelf={open.uid ? open : null} books={books.data.books} onClose={() => setOpen(null)} onSaved={saved} onGone={(s) => { d.set((x) => ({ shelves: x.shelves.filter((o) => o.uid !== s.uid) })); setOpen(null); }} /> : <Wait />)}
  </Page>;
}
