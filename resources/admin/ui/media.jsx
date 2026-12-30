/** A sound or a film: sent from this computer, or one that was sent before. */
import { useState, useRef, useEffect } from 'preact/hooks';
import { api } from '../lib/api.js';
import { boot, can, say, useLoad } from '../lib/store.js';
import { sendMedia, SOUND, FILM } from '../lib/files.js';
import { size } from '../lib/format.js';
import { Button, Dialog, Field, Icon, Wait, ask } from './kit.jsx';
import { iFilmStrip, iPause, iPlay, iTrash, iUploadSimple, iX } from '../../shared/icons.js';

const KIND = {
  sound: { ...SOUND, pick: 'Choose a sound', yours: 'Your sounds', add: 'Upload a sound', types: 'MP3 or M4A', wrong: 'Choose an MP3 or M4A file.', gone: 'Flipbooks that use it will be silent there.' },
  film: { ...FILM, pick: 'Choose a film', yours: 'Your films', add: 'Upload a film', types: 'MP4 or WebM', wrong: 'Choose an MP4 or WebM file.', gone: 'Flipbooks that use it will show an empty space there.' }
};
/** Files kept here, as opposed to an address somewhere on the web. */
export const kept = (u) => /^\/media\//.test(u || '');

/** Plays a sound, one at a time. */
let playing = null;
function Listen({ src, name }) {
  const [on, set] = useState(false), at = useRef(null);
  useEffect(() => () => at.current?.pause(), [src]);
  const run = () => {
    if (on) return at.current.pause();
    playing?.pause();
    const a = at.current = playing = new Audio(src);
    a.onplay = () => set(true); a.onpause = a.onended = () => set(false);
    return a.play().catch((e) => { set(false); if (e.name !== 'AbortError') say('This browser cannot play that file.', { bad: true }); });
  };
  return <Button kind="plain" small icon={on ? iPause : iPlay} label={on ? 'Stop' : `Listen to ${name}`} onClick={run} />;
}

function MediaDialog({ kind, all, onPick, onClose }) {
  const k = KIND[kind], list = all.data?.assets.filter((a) => k.is.test(a.url));
  const drop = async (a) => { if (!(await ask({ title: `Delete “${a.name}”?`, text: k.gone, yes: 'Delete', bad: true }))) return; try { await api.del('assets/' + a.uid); all.set((d) => ({ assets: d.assets.filter((x) => x.uid !== a.uid) })); } catch (e) { say(e); } };
  return <Dialog title={k.pick} onClose={onClose}>
    {!list ? <Wait rows={3} /> : list.length ? <ul class="list is-files">{list.map((a) => <li key={a.uid}>{kind === 'sound' ? <Listen src={a.url} name={a.name} /> : <Icon i={iFilmStrip} />}<button type="button" onClick={() => onPick(a.url)}><b>{a.name}</b><small>{size(a.bytes)}</small></button><Button kind="plain" small icon={iTrash} label={`Delete ${a.name}`} onClick={() => drop(a)} /></li>)}</ul> : <p class="soft">Nothing here yet.</p>}
  </Dialog>;
}

export function Media({ kind = 'sound', label, value, onChange, hint }) {
  const k = KIND[kind], all = useLoad('media', () => api.get('assets', { kind: 'media' })), input = useRef(), stop = useRef(), here = useRef(true), [way, setWay] = useState(null), [open, setOpen] = useState(false), off = !can('editor');
  useEffect(() => () => { here.current = false; }, []);
  const file = kept(value) ? all.data?.assets.find((a) => a.url === value) : null, some = all.data?.assets.some((a) => k.is.test(a.url));
  const send = async (f) => {
    if (!f) return;
    if (!k.is.test(f.name)) { say(k.wrong, { bad: true }); return; }
    stop.current = new AbortController(); setWay({ name: f.name, k: 0 });
    try {
      const r = await sendMedia(f, { signal: stop.current.signal, progress: (x) => setWay({ name: f.name, k: x }) });
      all.set((d) => ({ assets: [r, ...(d?.assets || []).filter((a) => a.uid !== r.uid)] }));
      if (!k.is.test(r.url)) throw new Error(k.wrong);
      onChange(r.url); if (!here.current) say(`“${f.name}” is in place.`);
    } catch (e) { if (e.name !== 'AbortError') say(e); } finally { setWay(null); }
  };
  return <Field label={label} hint={hint}>{(a) => <>
    {way ? <div class="file is-going"><Icon i={iUploadSimple} /><span><b>{way.name}</b><small>{way.k ? `${Math.round(way.k * 100)}% uploaded` : 'Uploading…'}</small><i class="going"><u style={{ width: Math.max(4, way.k * 100) + '%' }} /></i></span><Button kind="plain" small icon={iX} label="Stop the upload" onClick={() => stop.current.abort()} /></div>
      : kept(value) ? <div class="file">{kind === 'sound' ? <Listen src={value} name={file?.name || 'it'} /> : <Icon i={iFilmStrip} />}<span><b>{file?.name || (all.data ? 'A file from before' : '…')}</b><small>{file ? size(file.bytes) : ''}</small></span><Button kind="plain" small icon={iX} label="Remove" disabled={off} onClick={() => onChange('')} /></div>
        : <div class="row is-wrap"><Button small icon={iUploadSimple} disabled={off} onClick={() => input.current.click()} {...a} aria-label={`${label}: ${k.add.toLowerCase()}`}>{k.add}</Button>{some && <Button small disabled={off} onClick={() => setOpen(true)}>{k.yours}</Button>}<small class="soft">{k.types}, up to {boot.value.site.maxUpload} MB</small></div>}
    <input ref={input} type="file" accept={k.accept} hidden onChange={(e) => { const f = e.currentTarget.files[0]; e.currentTarget.value = ''; send(f); }} />
    {open && <MediaDialog kind={kind} all={all} onClose={() => setOpen(false)} onPick={(u) => { setOpen(false); onChange(u); }} />}
  </>}</Field>;
}
