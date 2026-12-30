/** What readers drew and wrote on the pages, and who may do it. */
import { useState, useEffect, useMemo, useRef } from 'preact/hooks';
import { api } from '../lib/api.js';
import { has, say } from '../lib/store.js';
import { ago, plural } from '../lib/format.js';
import { Button, Icon, Segment, Toggle, Wait, ask, cx } from '../ui/kit.jsx';
import { Group } from './design.jsx';
import { UNIT, WIDTH, box, groups, shape } from '../../shared/notes.js';
import { iArrowUUpLeft, iChatCenteredText, iCheck, iEyeSlash, iLockSimple, iPen, iTray, iTrash, iUsers } from '../../shared/icons.js';

const WHO = [['off', iEyeSlash, 'Nobody', 'The pages stay as they are.'], ['private', iPen, 'Readers, for themselves', 'Notes stay in their own browser. Nobody else sees them.'], ['studio', iTray, 'Readers, to you', 'Every note arrives here, and you get an email.'], ['shared', iUsers, 'Everybody together', 'All readers see each other’s notes. Good for approving a draft.']];
const TOOLS = [['pen', 'Pen'], ['marker', 'Marker'], ['shapes', 'Arrows and circles'], ['text', 'Comments']];

/** The notes of a flipbook, kept fresh while somebody looks at them. */
export function useNotes(bk, on) {
  const [list, set] = useState(null), turn = useRef(0), now = useRef(null); now.current = list;
  const put = (l) => { set(l); const d = bk.data.value, notes = groups(l.filter((n) => !n.done)).length; if (d && d.notes !== notes) bk.data.value = { ...d, notes }; };
  const load = async () => { const mine = ++turn.current; try { const r = await api.get(`books/${bk.id}/notes`); if (mine === turn.current) put(r.notes); } catch (e) { if (!now.current) { say(e); set([]); } } };
  useEffect(() => { if (!on) return undefined; load(); const t = setInterval(() => { if (!document.hidden) load(); }, 15000); return () => { turn.current++; clearInterval(t); }; }, [bk, on]);
  /** Shows the change at once and takes it back when the server says no. */
  const change = async (next, send) => { const was = now.current; turn.current++; put(next); try { await send(); } catch (e) { put(was); say(e); } };
  return {
    list,
    tick: (ids, done) => change(list.map((n) => (ids.includes(n.id) ? { ...n, done } : n)), () => api.patch(`books/${bk.id}/notes`, { ids, done })),
    drop: (ids) => change(list.filter((n) => !ids.includes(n.id)), () => api.del(`books/${bk.id}/notes`, { ids })),
    clear: () => change(list.filter((n) => !n.done), () => api.del(`books/${bk.id}/notes?only=done`))
  };
}

const VIEW = 2; // width over height of the cut-out
/** The part of the page a note is about, with the note on it. */
function Cut({ b, g }) {
  const s = b.sheets[g.page - 1]; if (!s) return null;
  const at = box(g.items), H = 1 / b.ratio, pad = 1.35;
  const w = Math.min(1, H * VIEW, Math.max(0.42, at.w * pad, at.h * H * VIEW * pad)), h = w / VIEW, clamp = (v, most) => Math.max(0, Math.min(most, v));
  const x = clamp(at.x + at.w / 2 - w / 2, 1 - w), y = clamp((at.y + at.h / 2) * H - h / 2, H - h);
  return <span class="note-cut"><span style={{ width: 100 / w + '%', aspectRatio: b.ratio, left: (-x / w) * 100 + '%', top: (-y / h) * 100 + '%' }}><img src={s.m} alt="" loading="lazy" draggable={false} />
    <svg viewBox={`0 0 ${UNIT} ${UNIT * H}`} preserveAspectRatio="none" aria-hidden="true">{g.items.filter((n) => n.kind !== 'text').map((n) => { const d = shape(n, b.ratio); return <g class={'is-' + n.kind} key={n.id}>{n.kind !== 'marker' && <path d={d} stroke="#fff" stroke-width={WIDTH[n.kind] + 3.5} stroke-opacity=".75" />}<path d={d} stroke={n.color} stroke-width={WIDTH[n.kind]} /></g>; })}</svg>
    {g.kind === 'text' && <i class="note-pin" style={{ left: g.items[0].pts[0] * 100 + '%', top: g.items[0].pts[1] * 100 + '%', background: g.items[0].color }}><Icon i={iChatCenteredText} /></i>}</span></span>;
}

function Card({ b, g, notes, show, on }) {
  const ids = g.items.map((n) => n.id), text = g.kind === 'text' ? g.items[0].text : '';
  const drop = async () => { if (await ask({ title: 'Delete this note?', text: 'It disappears for the reader who made it, too.', yes: 'Delete', bad: true })) notes.drop(ids); };
  return <li class={cx('note-card', on && 'is-on')}>
    <button type="button" class="note-see" aria-label={`Show on page ${g.page}`} onClick={() => show(g)}><Cut b={b} g={g} />{text && <span class="note-text" dir="auto">{text}</span>}</button>
    <div class="note-foot"><span><b dir="auto">{g.name || 'A reader'}</b><small>{ago(g.at)}</small></span>{g.done ? <Button small icon={iArrowUUpLeft} onClick={() => notes.tick(ids, false)}>Open again</Button> : <Button small icon={iCheck} onClick={() => notes.tick(ids, true)}>Done</Button>}<Button kind="plain" small icon={iTrash} label="Delete note" onClick={drop} /></div>
  </li>;
}

export function Who({ s, set, need }) {
  const m = s.notes, locked = (v) => ['studio', 'shared'].includes(v) && need && !has('notes');
  return <>
    <fieldset class="cards" aria-label="Who can write on the pages">{WHO.map(([v, i, t, about]) => <label><input type="radio" name="who" checked={m.mode === v} onClick={(e) => { if (locked(v)) { e.preventDefault(); need('notes')(); } }} onChange={() => { if (!locked(v)) set('notes.mode', v); }} /><span><Icon i={i} /><span><b>{t}{locked(v) && <Icon i={iLockSimple} />}</b><small>{about}</small></span></span></label>)}</fieldset>
    {m.mode !== 'off' && <div>{TOOLS.map(([k, t]) => <Toggle label={t} on={m[k]} onChange={(v) => set('notes.' + k, v)} />)}</div>}
  </>;
}

export function NotesPanel({ b, set, need, notes, view, setView, show, seen }) {
  const all = useMemo(() => groups(notes.list || []), [notes.list]), open = all.filter((g) => !g.done), done = all.filter((g) => g.done), list = view === 'done' ? done : open, pages = [...new Set(list.map((g) => g.page))];
  const clear = async () => { if (await ask({ title: `Delete ${plural(done.length, 'note')} that ${done.length === 1 ? 'is' : 'are'} done?`, text: 'They disappear for readers, too.', yes: 'Delete', bad: true })) notes.clear(); };
  const mode = b.settings.notes.mode, sent = ['studio', 'shared'].includes(mode);
  return <>
    {(sent || all.length > 0) && <Group title="On the pages">
      {!notes.list ? <Wait rows={3} /> : !all.length ? <p class="soft">Nothing yet. What readers draw and write appears here, page by page.</p> : <>
        <Segment wide small value={view} onChange={setView} options={[['open', `To do, ${open.length}`], ['done', `Done, ${done.length}`]]} />
        {!list.length && <p class="soft">{view === 'done' ? 'Notes you tick off move here.' : 'All done.'}</p>}
        {pages.map((p) => <div class="note-page" key={p}><h3>Page {p}</h3><ul>{list.filter((g) => g.page === p).map((g) => <Card key={g.id} {...{ b, g, notes, show }} on={seen === g.id} />)}</ul></div>)}
        {view === 'done' && done.length > 0 && <div><Button small icon={iTrash} onClick={clear}>Delete all that are done</Button></div>}
      </>}
    </Group>}
    <Group title="Who can write on the pages"><Who s={b.settings} set={set} need={need} /></Group>
  </>;
}
