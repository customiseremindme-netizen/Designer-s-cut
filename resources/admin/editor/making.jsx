/** While a PDF is being taken apart: the pages are laid out on the cutting mat as they come. */
import { Button, Icon, Toggle, Segment, cx } from '../ui/kit.jsx';
import { progress } from '../ui/tray.jsx';
import { plural } from '../lib/format.js';
import { iWarningCircle, iArrowClockwise } from '../../shared/icons.js';

export function Making({ job }) {
  const p = progress(job), s = job.state.value, i = job.info.value, sheets = job.sheets.value, n = i?.pages || 0, failed = s === 'failed', wide = (i?.ratio || 0.7) > 1;
  const done = Math.min(n, job.sent.value), marks = n ? Array.from({ length: Math.min(n, 40) + 1 }, (_, k) => k / Math.min(n, 40)) : [];
  return <div class="making mat" style={{ '--r': i?.ratio || 0.707 }}>
    <div class="making-head"><div><h2>{failed ? 'This did not work' : s === 'waiting' ? 'Next in line' : s === 'reading' ? 'Opening your file' : s === 'finishing' ? 'Almost there' : job.how === 'insert' ? 'Adding pages' : 'Cutting your pages'}</h2><p role={failed ? 'alert' : 'status'}>{failed ? job.error.value?.message : s === 'working' ? `${done} of ${plural(n, 'page')}. You can already set the title and the design.` : p.text}</p></div>
      <div class="acts">{failed && ![402, 413].includes(job.error.value?.status) && <Button icon={iArrowClockwise} onClick={() => job.again()}>Try again</Button>}{failed && job.error.value?.status === 402 && <Button href="/admin/billing">See plans</Button>}<Button kind="plain" onClick={() => job.stop()}>{failed ? 'Close' : 'Cancel'}</Button></div></div>
    {!failed && <div class="making-rule" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(p.k * 100)} aria-label="Progress"><i style={{ width: p.k * 100 + '%' }} />{marks.map((k) => <u style={{ left: k * 100 + '%' }} class={k <= p.k ? 'is-done' : ''} />)}</div>}
    {failed ? <Icon i={iWarningCircle} class="making-bad" /> : <div class={cx('making-pages', wide && 'is-wide')} aria-hidden="true">{sheets.map((u, k) => <span class={cx(u && 'is-in', k < done && 'is-sent')} style={{ '--t': ((k * 37) % 7) - 3 }}>{u && <img src={u} alt="" />}<small>{k + 1}</small></span>)}</div>}
  </div>;
}

/** Choices about how the file is cut, shown while it is still quick to start over. */
export function Cutting({ job }) {
  const i = job.info.value, o = job.opts.value; if (!i || i.kind !== 'pdf' || (!i.canTrim && !i.canCut)) return null;
  return <div class="cutting">
    <h2>How to cut it</h2>
    {i.canTrim && <Toggle label="Remove printer’s marks" hint="This PDF has bleed and crop marks. They are cut off at the trim line." on={o.trim} onChange={(v) => job.change({ trim: v })} />}
    {i.canCut && <Segment wide label="Double pages" value={o.spreads === 'auto' ? (i.spreads ? 'cut' : 'keep') : o.spreads} onChange={(v) => job.change({ spreads: v })} options={[['cut', 'Cut in half'], ['keep', 'Leave whole']]} />}
    {i.canCut && i.spreads && i.firstWide && <Toggle label="The first sheet is back and front cover" hint="Printers send the cover as one wide sheet, with the back on the left." on={o.wrap} onChange={(v) => job.change({ wrap: v })} />}
    <p class="hint">Changing this starts the cutting again.</p>
  </div>;
}
