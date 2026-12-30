import { useState, useMemo } from 'preact/hooks';
import { api, download } from '../lib/api.js';
import { boot, useLoad, useTitle, can, has, go, say, forget, loadBoot } from '../lib/store.js';
import { plural } from '../lib/format.js';
import { Button, Icon, Loaded, Menu, Page, Empty, Segment, ask, cx } from '../ui/kit.jsx';
import { Sortable } from '../ui/sortable.jsx';
import { BookStatus, Cover } from '../ui/bits.jsx';
import { pickFiles } from '../lib/pick.js';
import { iPlus, iMagnifyingGlass, iArrowSquareOut, iLinkSimple, iCopy, iTrash, iChartLineUp, iArrowsClockwise, iDownloadSimple, iPencilSimple, iEye, iEyeSlash, iShareFat, iCaretDown } from '../../shared/icons.js';

export async function copyText(text, done = 'Link copied') { try { await navigator.clipboard.writeText(text); say(done); } catch { await ask({ title: 'Copy this link', input: 'Link', value: text, yes: 'Done', no: 'Close' }); } }

export function bookMenu(b, { changed, gone, full }) {
  const edit = can('editor'), run = async (f, text) => { try { const r = await f(); if (text) say(text); return r; } catch (e) { say(e); return null; } };
  const status = async (to) => { const r = await run(() => api.patch('books/' + b.uid, { status: to }), to === 'live' ? 'Published' : 'Taken offline'); if (r) { forget('home'); changed(r); } };
  return [
    !full && edit && { text: 'Edit', icon: iPencilSimple, href: '/admin/books/' + b.uid },
    b.status !== 'draft' && { text: 'Open the flipbook', icon: iArrowSquareOut, href: b.url, target: '_blank' }, b.status === 'live' && { text: 'Copy link', icon: iLinkSimple, run: () => copyText(b.url) },
    !full && edit && { text: 'Share and embed', icon: iShareFat, run: () => go(`/admin/books/${b.uid}#share`) }, { text: 'Reading report', icon: iChartLineUp, href: `/admin/books/${b.uid}/report` },
    edit && '-', edit && b.pages > 0 && { text: 'Replace the PDF', icon: iArrowsClockwise, run: () => pickFiles(async () => { const x = b.settings ? b : await run(() => api.get('books/' + b.uid)); if (!x) return null; go('/admin/books/' + b.uid); return { how: 'replace', book: x }; }, true) },
    edit && b.pdf && { text: 'Download the PDF', icon: iDownloadSimple, run: () => run(() => download(`books/${b.uid}/source`)) },
    edit && { text: 'Make a copy', icon: iCopy, run: async () => { const c = await run(() => api.post(`books/${b.uid}/duplicate`), 'Copied. The copy is a draft.'); if (c) { forget('books'); loadBoot(); if (full) go('/admin/books/' + c.uid); else changed(c, true); } } },
    edit && b.pages > 0 && (b.status === 'draft' ? { text: 'Publish', icon: iEye, run: () => status('live') } : { text: 'Take offline', icon: iEyeSlash, run: () => status('draft') }),
    edit && '-', edit && { text: 'Delete', icon: iTrash, bad: true, run: async () => { if (!(await ask({ title: `Delete “${b.title}”?`, text: 'Its pages, link, products and reports are removed for good. Links and embeds on other websites stop working.', yes: 'Delete', bad: true }))) return; if (await run(() => api.del('books/' + b.uid), 'Deleted')) { forget('books'); forget('home'); loadBoot(); gone(b); } } }
  ];
}

const SORT = [['own', 'Your order'], ['new', 'Newest first'], ['views', 'Most visited'], ['name', 'By name']];
export function Books() {
  useTitle('Flipbooks');
  const d = useLoad('books', () => api.get('books')), [q, setQ] = useState(''), [show, setShow] = useState('all'), [sort, setSort] = useState(() => { try { return localStorage.getItem('sort') || 'own'; } catch { return 'own'; } }), all = d.data?.books || [];
  const pickSort = (v) => { setSort(v); try { localStorage.setItem('sort', v); } catch { /* storage blocked */ } };
  const list = useMemo(() => {
    const n = q.trim().toLowerCase(); let l = all.filter((b) => (!n || b.title.toLowerCase().includes(n)) && (show === 'all' || (show === 'live' ? b.status === 'live' : b.status !== 'live')));
    if (sort !== 'own') l = [...l].sort((a, b) => (sort === 'new' ? b.created_at - a.created_at : sort === 'views' ? b.views - a.views : a.title.localeCompare(b.title, undefined, { numeric: true }))); return l;
  }, [all, q, show, sort]);
  const put = (r, added) => d.set((x) => ({ books: added ? [r, ...x.books] : x.books.map((b) => (b.uid === r.uid ? { ...b, ...r } : b)) }));
  const order = async (l) => { d.set({ books: l }); try { await api.post('books/order', { uids: l.map((b) => b.uid) }); } catch (e) { say(e); d.reload(); } };
  const { usage, limits } = boot.value.account, edit = can('editor'), sorts = sort === 'own' && !q && show === 'all' && edit;
  return <Page title="Flipbooks" sub={all.length ? `${limits.books === null ? plural(usage.books, 'flipbook') : `${usage.books} of ${plural(limits.books, 'flipbook')} used`}${sorts && all.length > 1 ? '. Drag to set the order readers see on your shelf.' : '.'}` : null} actions={edit && <Button kind="main" icon={iPlus} onClick={() => pickFiles()}>New flipbook</Button>}>
    <Loaded of={d}>{() => (all.length === 0 ? <Empty title="No flipbooks yet" action={edit && <Button kind="main" onClick={() => pickFiles()}>Choose a PDF</Button>}>{edit ? 'Drop a PDF anywhere on this page. Each PDF becomes its own flipbook; pictures dropped together become one.' : 'When someone on your team adds a flipbook, it appears here.'}</Empty> : <>
      <div class="bar"><span class="find"><Icon i={iMagnifyingGlass} /><input type="search" placeholder="Find a flipbook" aria-label="Find a flipbook" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></span><Segment value={show} onChange={setShow} options={[['all', 'All'], ['live', 'Live'], ['draft', 'Not live']]} /><span class="select push"><select aria-label="Sort" value={sort} onChange={(e) => pickSort(e.currentTarget.value)}>{SORT.map(([v, t]) => <option value={v}>{t}</option>)}</select><Icon i={iCaretDown} /></span></div>
      {list.length ? <Sortable class="books" items={list} off={!sorts} onChange={order} itemProps={() => ({ class: 'book' })}>{(b) => <><a class="book-pic" href={'/admin/books/' + b.uid + (edit ? '' : '/report')} data-drag tabIndex={-1} aria-hidden="true"><Cover book={b} /></a><div class="book-text"><div><a href={'/admin/books/' + b.uid + (edit ? '' : '/report')}>{b.title}</a><BookStatus book={b} views />{edit && b.notes > 0 && <a class="book-notes" href={`/admin/books/${b.uid}#notes`}>{plural(b.notes, 'note')} to look at</a>}</div><Menu small label={`More for ${b.title}`} items={bookMenu(b, { changed: put, gone: (x) => d.set((o) => ({ books: o.books.filter((y) => y.uid !== x.uid) })) })} /></div></>}</Sortable> : <Empty title="Nothing matches" action={<Button onClick={() => { setQ(''); setShow('all'); }}>Show all</Button>}>{q ? `No flipbook here has “${q}” in its title.` : 'No flipbooks have this status.'}</Empty>}
    </>)}</Loaded>
  </Page>;
}
