/** Styling and sharing one flipbook. The stage shows it as readers will see it. */
import { useState, useEffect, useMemo, useRef } from 'preact/hooks';
import { boot, can, has, go, say, setGuard, useTitle, useMedia, forget } from '../lib/store.js';
import { jobs, active, start } from '../lib/upload.js';
import { pickFiles } from '../lib/pick.js';
import { aim } from '../lib/aim.js';
import { Button, Dialog, Empty, Icon, Menu, Segment, Wait, cx } from '../ui/kit.jsx';
import { BookStatus } from '../ui/bits.jsx';
import { bookMenu, copyText } from '../pages/books.jsx';
import { Book, shown } from './state.js';
import { Design, Controls } from './design.jsx';
import { PageGrid, PagesPanel } from './pages.jsx';
import { Canvas, SpotsPanel } from './spots.jsx';
import { NotesPanel, useNotes } from './notes.jsx';
import { Access } from './access.jsx';
import { Share } from './share.jsx';
import { Details } from './details.jsx';
import { Preview } from './preview.jsx';
import { Making, Cutting } from './making.jsx';
import { iArrowLeft, iPalette, iSlidersHorizontal, iFiles, iCursorClick, iNotepad, iLockSimple, iShareFat, iFileText, iArrowUUpLeft, iArrowUUpRight, iEye, iCheck, iCaretDown, iLinkSimple, iEyeSlash, iArrowSquareOut, iUploadSimple } from '../../shared/icons.js';

const TABS = [['design', 'Design', iPalette], ['controls', 'Controls', iSlidersHorizontal], ['pages', 'Pages', iFiles], ['spots', 'Interactions', iCursorClick], ['notes', 'Notes', iNotepad], ['access', 'Access', iLockSimple], ['share', 'Share', iShareFat], ['details', 'Details', iFileText]];
const SAVED = { saved: 'Saved', waiting: 'Saving…', saving: 'Saving…', failed: 'Not saved yet. Trying again…' };

export function Editor({ id }) {
  const bk = useMemo(() => new Book(id), [id]), b = bk.data.value, small = useMedia('(max-width: 900px)');
  const [tab, setTabNow] = useState(() => (TABS.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : 'design')), [tool, setTool] = useState(null), [area, setArea] = useState(null), [trying, setTrying] = useState(false), [jump, setJump] = useState(null), [fresh, setFresh] = useState(false), [busy, setBusy] = useState(false), [dropped, setDropped] = useState(null), panel = useRef(), tabs = useRef();
  const job = jobs.value.find((j) => j.uid.value === id && (active(j) || j.state.value === 'failed')), state = job?.state.value, edit = can('editor');
  useTitle(b?.title || 'Flipbook');
  // Notes are drawn on the pages only while their tab is open: those in the list, and no others.
  const notes = useNotes(bk, tab === 'notes' && !!b), [view, setView] = useState('open'), [seen, setSeen] = useState(null), drawn = useMemo(() => (tab === 'notes' ? (notes.list || []).filter((n) => !!n.done === (view === 'done')) : []), [tab, notes.list, view]);
  useEffect(() => { bk.load(); return () => bk.close(); }, [bk]);
  useEffect(() => { setGuard(() => { bk.flush(); return true; }); return () => setGuard(null); }, [bk]);
  // When an upload ends, and again when the original PDF is stored, take in what is new.
  const mine = jobs.value.find((j) => j.uid.value === id), key = mine ? mine.state.value + (mine.original.value === null) : '';
  useEffect(() => { if (mine?.state.value === 'done') { const first = !bk.data.value?.sheets.length || mine.how !== 'new'; bk.reload(first); } }, [key]);

  const setTab = (t) => {
    if (t === tab) return;
    if (tab === 'spots') { setTool(null); setArea(null); setTrying(false); }
    if (!['pages', 'spots'].includes(t) && ['pages', 'spots'].includes(tab)) setJump({ page: bk.page.value });
    setTabNow(t); history.replaceState(null, '', '#' + t); panel.current?.scrollTo(0, 0);
  };
  // A link to another tab, from an email or the address bar, while the editor is already open.
  useEffect(() => { const on = () => { const t = location.hash.slice(1); if (TABS.some(([k]) => k === t)) setTab(t); }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, [tab]);
  useEffect(() => { tabs.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }, [tab, !!b]);
  useEffect(() => {
    const on = (e) => {
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(); if (!mod) return;
      if (k === 's') { e.preventDefault(); bk.flush(); } else if ((k === 'z' || k === 'y') && !e.target.closest?.('input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea')) { e.preventDefault(); if (k === 'y' || e.shiftKey) bk.redo(); else bk.undo(); }
    };
    addEventListener('keydown', on); return () => removeEventListener('keydown', on);
  }, [bk]);
  // A file dropped here can mean three things, so ask.
  useEffect(() => { aim.value = edit && b?.sheets.length ? { text: 'Drop it here', small: 'Then choose: a new edition, extra pages, or a new flipbook.', run: setDropped } : null; return () => { aim.value = null; }; }, [!!b?.sheets.length]);

  const imprint = b ? b.sheets.map((s) => s.m).join() : '', stamp = useMemo(() => Math.random().toString(36).slice(2), [imprint]), looks = useMemo(() => (b ? shown(b) : null), [b?.settings, b?.title, b?.outline, b?.hotspots, b?.source, b?.visibility, boot.value]);
  if (bk.error.value) return <div class="fail"><Empty title={bk.error.value.status === 404 ? 'This flipbook is gone' : 'This flipbook did not open'} action={<div class="acts"><Button kind="main" href="/admin/books">All flipbooks</Button>{bk.error.value.status !== 404 && <Button onClick={() => bk.load()}>Try again</Button>}</div>}>{bk.error.value.status === 404 ? 'It was deleted, or it belongs to another workspace.' : bk.error.value.message}</Empty></div>;
  if (!b) return <div class="ed is-loading"><header class="ed-top"><Button kind="plain" icon={iArrowLeft} label="All flipbooks" href="/admin/books" /></header><div class="fail"><Wait /></div></div>;
  if (!edit) { go(`/admin/books/${id}/report`, true); return null; }

  const status = async (to) => {
    setBusy(true);
    try { await bk.now({ status: to }); if (to === 'live') { setFresh(true); setTab('share'); say(bk.data.value.status === 'scheduled' ? 'Published. It goes online on the date you set.' : 'Published'); } else { setFresh(false); say('Taken offline. Its link shows a short notice.'); } } catch (e) { say(e.message, { bad: true, action: e.status === 402 ? { text: 'See plans', run: () => go('/admin/billing') } : null }); } finally { setBusy(false); }
  };
  const publish = () => status('live'), making = job && (state !== 'failed' || !b.sheets.length || job.how !== 'new'), none = !b.sheets.length && !making;
  const p = { bk, b }, set = (k, v) => bk.setting(k, v), many = (o) => bk.settings(o), need = (f) => (has(f) ? null : () => say(`${boot.value.featureNames[f]} is part of a larger plan.`, { action: { text: 'See plans', run: () => go('/admin/billing') } }));
  const body = { design: () => <Design s={b.settings} set={set} many={many} tint={b.tint} accent={boot.value.account.brand.accent} landscape={b.ratio > 1} />, controls: () => <Controls s={b.settings} set={set} need={need} source={!!b.source} pages={b.pages} />, pages: () => <PagesPanel {...p} />, spots: () => <SpotsPanel {...p} {...{ tool, setTool, area, setArea }} />, notes: () => <NotesPanel {...{ b, set, need, notes, view, setView, seen }} show={(g) => { setSeen(g.id); setJump({ page: g.page, note: g }); }} />, access: () => <Access {...p} />, share: () => <Share {...p} fresh={fresh} publish={publish} />, details: () => <Details {...p} /> }[tab];
  const flat = !making && !none && (tab === 'pages' || (tab === 'spots' && !trying)), needs = ['pages', 'spots'].includes(tab) && (making || none);
  return <div class="ed">
    <header class="ed-top">
      <Button kind="plain" icon={iArrowLeft} label="All flipbooks" href="/admin/books" />
      <div class="ed-name"><input type="text" aria-label="Title" value={b.title} maxlength={200} onInput={(e) => bk.set({ title: e.currentTarget.value })} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} aria-invalid={bk.bad.value.title ? true : undefined} /><small role="status" class={cx(bk.state.value === 'failed' && 'is-bad')}>{bk.bad.value.title || SAVED[bk.state.value]}</small></div>
      <div class="ed-acts">
        <span class="ed-undo"><Button kind="plain" icon={iArrowUUpLeft} label="Undo" disabled={!bk.canUndo.value} onClick={() => bk.undo()} /><Button kind="plain" icon={iArrowUUpRight} label="Redo" disabled={!bk.canRedo.value} onClick={() => bk.redo()} /></span>
        {b.pages > 0 && !small && <Button icon={iEye} href={b.status === 'live' ? b.url : '/admin/preview/' + b.uid} target="_blank">View</Button>}
        {b.live ? <Menu kind="quiet" icon={null} tail={iCaretDown} label={`Status: ${b.status}`} items={[b.status === 'live' && { text: 'Open the flipbook', icon: iArrowSquareOut, href: b.url, target: '_blank' }, { text: 'Copy link', icon: iLinkSimple, run: () => copyText(b.url) }, { text: 'Take offline', icon: iEyeSlash, run: () => status('draft') }]}><BookStatus book={b} /></Menu> : <Button kind="main" busy={busy} disabled={!b.pages} onClick={publish}>Publish</Button>}
        <Menu items={bookMenu(b, { full: true, changed: (r) => bk.take(r), gone: () => go('/admin/books') })} />
      </div>
    </header>
    <nav class="ed-tabs" role="tablist" aria-label="Edit" ref={tabs}>{TABS.map(([k, t, i]) => <button type="button" role="tab" id={'tab-' + k} aria-selected={tab === k} aria-controls="panel" onClick={() => setTab(k)}><Icon i={i} /><span>{t}</span>{k === 'spots' && b.hotspots.length > 0 && <b>{b.hotspots.length}</b>}{k === 'notes' && b.notes > 0 && <b>{b.notes}</b>}</button>)}</nav>
    <section class="ed-panel" id="panel" role="tabpanel" aria-labelledby={'tab-' + tab} ref={panel} data-scroll>{making && <Cutting job={job} />}{needs ? <p class="soft ed-soon">{making ? 'Available as soon as the pages are ready.' : 'Add a PDF first.'}</p> : body()}</section>
    <main class="ed-stage">
      {making ? <Making job={job} /> : none ? <div class="making mat"><div class="making-none"><h2>No pages yet</h2><p>Drop a PDF anywhere on this page.</p><Button icon={iUploadSimple} onClick={() => pickFiles({ how: 'replace', book: b })}>Choose a PDF</Button></div></div> : <>
        <div class={cx('ed-live', flat && 'is-behind', trying && tab === 'spots' && 'is-low')} aria-hidden={flat} inert={flat}><Preview uid={b.uid} state={looks} notes={drawn} stamp={stamp} page={bk.page.value} goTo={jump} onPage={(n) => { if (!flat) bk.page.value = n; }} /></div>
        {flat && tab === 'pages' && <PageGrid {...p} />}
        {flat && tab === 'spots' && <Canvas {...p} {...{ tool, setTool, area, setArea }} />}
        {tab === 'spots' && <div class="ed-try"><Segment small value={trying ? 'try' : 'place'} onChange={(v) => { setTrying(v === 'try'); if (v === 'try') setJump({ page: bk.page.value }); }} options={[['place', 'Place'], ['try', 'Try it']]} /></div>}
      </>}
    </main>
    {dropped && <Dialog title={dropped.length > 1 ? `${dropped.length} files` : dropped[0].name} size="small" onClose={() => setDropped(null)}><div class="choices">{[['replace', 'Replace this flipbook’s pages', 'For a new edition. Link, design and interactions stay.'], ['insert', 'Add the pages at the end', 'The pages that are there now stay as they are.'], ['', 'Make a new flipbook', 'This one stays as it is.']].map(([how, t, s]) => <button type="button" onClick={() => { const f = dropped; setDropped(null); start(f, how ? { how, book: bk.data.value, at: b.sheets.length } : {}); }}><b>{t}</b><small>{s}</small></button>)}</div></Dialog>}
  </div>;
}
