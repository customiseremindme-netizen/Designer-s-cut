/** Uploads in progress, wherever you are in the panel. */
import { useState } from 'preact/hooks';
import { jobs, asking, active, drop } from '../lib/upload.js';
import { path, go, boot } from '../lib/store.js';
import { Button, Dialog, Icon, Text, cx } from './kit.jsx';
import { iX, iCheckCircle, iWarningCircle, iArrowClockwise, iFilePdf } from '../../shared/icons.js';

export function progress(j) {
  const s = j.state.value, n = j.info.value?.pages || 0, done = j.sent.value;
  if (s === 'waiting') return { text: 'Waiting for its turn', k: 0 };
  if (s === 'reading') return { text: 'Opening the file', k: 0.02 };
  if (s === 'working') return { text: `Page ${Math.min(n, done + 1)} of ${n}`, k: 0.03 + (done / Math.max(1, n)) * 0.94 };
  if (s === 'finishing') return { text: 'Putting the pages in order', k: 0.98 };
  if (s === 'failed') return { text: j.error.value?.message, k: 0 };
  return j.original.value !== null ? { text: `Storing the original PDF, ${Math.round(j.original.value * 100)}%`, k: j.original.value } : { text: 'Ready', k: 1 };
}

export function Tray() {
  const list = jobs.value.filter((j) => !(j.uid.value && path.value === '/admin/books/' + j.uid.value && j.state.value !== 'failed'));
  if (!list.length || !boot.value) return null;
  return <section class="tray" aria-label="Uploads">{list.map((j) => {
    const p = progress(j), s = j.state.value, first = j.sheets.value.find(Boolean);
    return <div class={cx('tray-row', 'is-' + s)} key={j.id}>
      <span class="tray-pic">{first ? <img src={first} alt="" /> : <Icon i={iFilePdf} />}</span>
      <div><b>{j.title.value}</b><small role={s === 'failed' ? 'alert' : undefined}>{p.text}</small>{active(j) && <i><u style={{ width: p.k * 100 + '%' }} /></i>}</div>
      {s === 'done' && <Icon i={iCheckCircle} class="is-good" />}{s === 'failed' && <Icon i={iWarningCircle} class="is-bad" />}
      {j.uid.value && s !== 'failed' && <Button small onClick={() => { go('/admin/books/' + j.uid.value); if (s === 'done' && j.original.value === null) drop(j); }}>Open</Button>}
      {s === 'failed' && ![402, 413].includes(j.error.value?.status) && <Button small icon={iArrowClockwise} onClick={() => j.again()}>Try again</Button>}
      {s === 'failed' && j.error.value?.status === 402 && <Button small href="/admin/billing">See plans</Button>}
      <Button kind="plain" small icon={iX} label={active(j) ? 'Stop this upload' : 'Clear'} onClick={() => (active(j) || s === 'failed' ? j.stop() : drop(j))} />
    </div>;
  })}</section>;
}

export function Password() {
  const a = asking.value, [v, set] = useState('');
  if (!a) return null;
  const done = (x) => { set(''); a.done(x); };
  return <Dialog title="This PDF is locked" size="small" onClose={() => done(null)} onSubmit={() => v && done(v)} foot={<><Button onClick={() => done(null)}>Leave it</Button><Button kind="main" type="submit" disabled={!v}>Open</Button></>}><p>“{a.job.name}” needs a password. It is used on this computer only and is not stored.</p><Text label="Password" type="password" value={v} onInput={set} error={a.again ? 'That password did not open it. Try again.' : null} autofocus autocomplete="off" /></Dialog>;
}
