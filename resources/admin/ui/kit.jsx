/** The controls every page is built from. */
import { signal } from '@preact/signals';
import { useState, useEffect, useRef, useId, useLayoutEffect } from 'preact/hooks';
import { notes, hush, say } from '../lib/store.js';
import { iX, iCheck, iCopy, iCaretDown, iDotsThree, iCircleNotch, iWarningCircle, iCheckCircle, iLockSimple } from '../../shared/icons.js';

export const cx = (...a) => a.filter(Boolean).join(' ');
export const Icon = ({ i, class: c }) => <i class={cx('ic', c)} aria-hidden="true" dangerouslySetInnerHTML={{ __html: i }} />;

export function Button({ kind = 'quiet', icon, tail, busy, small, children, class: c, href, label, ...p }) {
  const inside = <>{busy ? <Icon i={iCircleNotch} class="is-spin" /> : icon ? <Icon i={icon} /> : null}{children !== undefined && children !== null ? <span>{children}</span> : null}{tail && <Icon i={tail} class="is-tail" />}</>;
  const all = { class: cx('btn', 'is-' + kind, small && 'is-small', !children && 'is-icon', c), 'aria-label': label, title: !children ? label : undefined, ...p };
  return href ? <a href={href} {...all}>{inside}</a> : <button type="button" {...all} disabled={p.disabled || !!busy} aria-busy={busy ? true : undefined}>{inside}</button>;
}

// ------------------------------------------------------------------ fields
/** Label above, help below, error in place of the help. */
export function Field({ label, hint, error, children, wide, id, side }) {
  const own = useId(), f = id || own;
  return <div class={cx('field', wide && 'is-wide', side && 'is-side')}>{label && <label for={f}>{label}</label>}{typeof children === 'function' ? children({ id: f, 'aria-invalid': error ? true : undefined, 'aria-describedby': error || hint ? f + '-h' : undefined }) : children}{error ? <p class="hint is-bad" id={f + '-h'} role="alert">{error}</p> : hint ? <p class="hint" id={f + '-h'}>{hint}</p> : null}</div>;
}
/** Text that is handed on as you type, and once more when you leave the field. */
export function Text({ label, hint, error, value, onInput, onDone, wide, before, area, side, type = 'text', ...p }) {
  return <Field {...{ label, hint, error, wide, side }}>{(a) => {
    const on = { value: value ?? '', onInput: (e) => onInput?.(e.currentTarget.value), onBlur: (e) => onDone?.(e.currentTarget.value), ...a, ...p };
    if (area) { const rows = area === true ? 3 : area; return <textarea rows={rows} style={{ '--rows': rows }} {...on} />; }
    const input = <input type={type} {...on} onKeyDown={(e) => { if (e.key === 'Enter' && onDone) e.currentTarget.blur(); p.onKeyDown?.(e); }} />;
    return before ? <span class="before"><span>{before}</span>{input}</span> : input;
  }}</Field>;
}
export function Select({ label, hint, error, value, onChange, options, wide, side, ...p }) {
  return <Field {...{ label, hint, error, wide, side }}>{(a) => <span class="select"><select value={value} onChange={(e) => onChange(e.currentTarget.value)} {...a} {...p}>{options.map((o) => (Array.isArray(o) ? <option value={o[0]} disabled={o[2]}>{o[1]}</option> : <option value={o}>{o}</option>))}</select><Icon i={iCaretDown} /></span>}</Field>;
}
export function Toggle({ label, hint, on, onChange, disabled, locked }) {
  const id = useId();
  return <label class={cx('toggle', (disabled || locked) && 'is-off')} for={id}><span class="toggle-text"><span>{label}{locked && <Icon i={iLockSimple} />}</span>{hint && <small>{hint}</small>}</span><input id={id} type="checkbox" role="switch" checked={!!on} disabled={disabled} onClick={(e) => { if (locked) { e.preventDefault(); locked(); } }} onChange={(e) => onChange(e.currentTarget.checked)} /><i aria-hidden="true" /></label>;
}
export function Check({ children, on, onChange, ...p }) { return <label class="check"><input type="checkbox" checked={!!on} onChange={(e) => onChange(e.currentTarget.checked)} {...p} /><span>{children}</span></label>; }
export function Segment({ label, value, onChange, options, small, wide }) {
  const n = useId();
  return <fieldset class={cx('segment-field', wide && 'is-wide')}>{label && <legend>{label}</legend>}<div class={cx('segment', small && 'is-small')}>{options.map(([v, t, i]) => <label title={i ? t : undefined}><input type="radio" name={n} value={v} checked={value === v} onChange={() => onChange(v)} /><span>{i && <Icon i={i} />}{i ? <span class="sr">{t}</span> : t}</span></label>)}</div></fieldset>;
}
export function Range({ label, value, onChange, min = 0, max = 1, step = 0.01, show = (v) => v }) {
  const id = useId(), k = ((value - min) / (max - min)) * 100;
  return <div class="range"><label for={id}>{label}</label><output for={id}>{show(value)}</output><input id={id} type="range" {...{ min, max, step, value }} style={{ '--k': k + '%' }} onInput={(e) => onChange(+e.currentTarget.value)} /></div>;
}
export function Color({ label, value, onChange, near = [], none, side }) {
  const id = useId(), [text, set] = useState(value || '');
  useEffect(() => set(value || ''), [value]);
  const type = (v) => { set(v); const m = v.trim().match(/^#?([\da-f]{6}|[\da-f]{3})$/i); if (m) onChange('#' + (m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]).toLowerCase()); else if (none && !v.trim()) onChange(''); };
  const list = [...new Set(near.filter(Boolean).map((c) => c.toLowerCase()))].slice(0, 8);
  return <div class={cx('field', side && 'is-side')}><label for={id}>{label}</label><div class="color"><span class="swatch" style={{ background: value || 'transparent' }}><input type="color" value={value || '#ffffff'} aria-label={`${label}, picker`} onInput={(e) => onChange(e.currentTarget.value)} /></span><input id={id} type="text" value={text} placeholder={none || ''} spellcheck={false} onInput={(e) => type(e.currentTarget.value)} onBlur={() => set(value || '')} />{list.length > 0 && <span class="near">{list.map((c) => <button type="button" style={{ background: c }} aria-label={`Use ${c}`} title={c} aria-pressed={c === value} onClick={() => onChange(c)} />)}</span>}</div></div>;
}
export function Copy({ text, label = 'Copy', kind = 'quiet', small }) {
  const [done, set] = useState(false);
  const run = async () => { try { await navigator.clipboard.writeText(text); } catch { const x = document.createElement('textarea'); x.value = text; x.style.cssText = 'position:fixed;opacity:0'; document.body.append(x); x.select(); document.execCommand('copy'); x.remove(); } set(true); setTimeout(() => set(false), 1600); };
  return <Button kind={kind} small={small} icon={done ? iCheck : iCopy} onClick={run}>{done ? 'Copied' : label}</Button>;
}
export function CopyField({ label, text, hint, area }) {
  return <Field {...{ label, hint }}>{(a) => <span class={cx('copy', area && 'is-area')}>{area ? <textarea readOnly rows={area} value={text} onFocus={(e) => e.currentTarget.select()} {...a} /> : <input readOnly value={text} onFocus={(e) => e.currentTarget.select()} {...a} />}<Copy text={text} small /></span>}</Field>;
}

// ------------------------------------------------------------------ layers
/** A dialog in the middle, or a sheet at the side. */
/** Open dialogs, the outermost first. Messages show inside the one on top, because everything behind it is out of reach. */
const layers = signal([]);
export function Dialog({ title, onClose, children, foot, size = '', side, onSubmit }) {
  const ref = useRef(), from = useRef(null), t = useId();
  useLayoutEffect(() => { const d = ref.current; d.showModal(); const f = d.querySelector('[autofocus]'); f?.focus(); return () => d.close(); }, []);
  useLayoutEffect(() => { layers.value = [...layers.value, t]; return () => { layers.value = layers.value.filter((x) => x !== t); }; }, []);
  const Body = onSubmit ? 'form' : 'div';
  return <dialog ref={ref} class={cx('dialog', size && 'is-' + size, side && 'is-side')} aria-labelledby={t} onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose(); } }} onPointerDown={(e) => { from.current = e.target; }} onClick={(e) => { if (e.target === ref.current && from.current === ref.current) onClose(); }}>
    <Body class="dialog-in" {...(onSubmit ? { onSubmit: (e) => { e.preventDefault(); onSubmit(); }, noValidate: true } : {})}><header><h2 id={t}>{title}</h2><Button kind="plain" icon={iX} label="Close" onClick={onClose} /></header><div class="dialog-body">{children}</div>{foot && <footer>{foot}</footer>}</Body>
    <Notes layer={t} />
  </dialog>;
}
const asking = signal(null);
/** Asks before something that cannot be taken back. Resolves true, false, or the typed text. */
export const ask = (o) => new Promise((done) => { asking.value = { ...o, done: (v) => { asking.value = null; done(v); } }; });
export function Asker() {
  const o = asking.value, [text, set] = useState('');
  useEffect(() => set(o?.value || ''), [o]);
  if (!o) return null;
  const ok = !o.match || text.trim() === o.match, field = o.match || o.input;
  return <Dialog title={o.title} size="small" onClose={() => o.done(false)} onSubmit={() => ok && o.done(field ? text : true)} foot={<><Button onClick={() => o.done(false)}>{o.no || 'Keep it'}</Button><Button kind={o.bad ? 'bad' : 'main'} type="submit" disabled={!ok}>{o.yes || 'Continue'}</Button></>}>
    {o.text && <p>{o.text}</p>}{field && <Text label={o.match ? `Type “${o.match}” to confirm` : o.input} type={o.type || 'text'} value={text} onInput={set} autofocus autocomplete="off" />}
  </Dialog>;
}
export function Menu({ items, label = 'More', icon = iDotsThree, kind = 'plain', children, small, up, tail }) {
  const [open, set] = useState(false), box = useRef();
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (!box.current?.contains(e.target)) set(false); }, key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); set(false); box.current?.querySelector('button')?.focus(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const l = [...box.current.querySelectorAll('[role=menuitem]')], i = l.indexOf(document.activeElement); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length]?.focus(); } };
    addEventListener('pointerdown', off, true); addEventListener('keydown', key, true);
    return () => { removeEventListener('pointerdown', off, true); removeEventListener('keydown', key, true); };
  }, [open]);
  return <div class={cx('menu', open && 'is-open', up && 'is-up')} ref={box}><Button kind={kind} small={small} icon={icon} tail={tail} label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => set(!open)}>{children}</Button>{open && <div class="menu-list" role="menu">{items.filter(Boolean).map((x) => (x === '-' ? <hr /> : x.href ? <a role="menuitem" href={x.href} target={x.target} rel={x.target ? 'noopener' : undefined} onClick={() => set(false)}><Icon i={x.icon} />{x.text}</a> : <button type="button" role="menuitem" class={x.bad ? 'is-bad' : ''} onClick={() => { set(false); x.run(); }}><Icon i={x.icon} />{x.text}</button>))}</div>}</div>;
}
export function Notes({ layer }) {
  const mine = layers.value[layers.value.length - 1] === layer;
  return <div class="notes" role="status" aria-live="polite">{mine && notes.value.map((n) => <div class={cx('note', n.bad && 'is-bad')} key={n.id}><Icon i={n.bad ? iWarningCircle : iCheckCircle} /><span>{n.text}</span>{n.action && <button type="button" onClick={() => { hush(n.id); n.action.run(); }}>{n.action.text}</button>}<button type="button" class="note-x" aria-label="Dismiss" onClick={() => hush(n.id)}><Icon i={iX} /></button></div>)}</div>;
}

// ------------------------------------------------------------------ page furniture
export function Page({ title, back, actions, children, class: c, sub }) {
  return <div class={cx('page', c)}><header class="page-head"><div>{back}<h1>{title}</h1>{sub && <p>{sub}</p>}</div>{actions && <div class="acts">{actions}</div>}</header>{children}</div>;
}
export function Section({ title, text, children, actions, class: c, id }) {
  return <section class={cx('section', c)} id={id}><header><h2>{title}</h2>{text && <p>{text}</p>}{actions}</header><div class="section-body">{children}</div></section>;
}
export const Status = ({ kind = '', children }) => <span class={cx('status', kind && 'is-' + kind)}>{children}</span>;
export function Meter({ label, used, max, show }) {
  const k = max ? Math.min(100, (used / max) * 100) : 0;
  return <div class={cx('meter', k >= 90 && 'is-full')}><span>{label}</span><b>{show(used)}{max !== null && max !== undefined ? ` of ${show(max)}` : ''}</b>{max !== null && max !== undefined && <i><u style={{ width: k + '%' }} /></i>}</div>;
}
export function Logo({ of, size = 36 }) {
  const w = (of.name || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean), t = ((w[0]?.[0] || '?') + (w[1]?.[0] || '')).toUpperCase();
  return <span class={cx('logo', of.logo && 'has-pic')} style={{ '--s': size + 'px', '--c': of.accent || '#4a5a54' }}>{of.logo ? <img src={of.logo} alt="" /> : t}</span>;
}
export const Empty = ({ title, children, action, pic }) => <div class="empty">{pic}<h2>{title}</h2>{children && <p>{children}</p>}{action}</div>;
export const Wait = ({ rows = 4 }) => <div class="wait" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <i style={{ width: 92 - i * 13 + '%' }} />)}</div>;
/** Waits for data, or says why it did not come. */
export function Loaded({ of, children, rows }) {
  if (of.data) return children(of.data);
  if (of.error) return <Empty title="This page did not load" action={<Button kind="main" onClick={of.reload}>Try again</Button>}>{of.error.message}</Empty>;
  return <Wait rows={rows} />;
}
/** Form state with the server's complaint shown at the field it is about. */
export function useForm(start) {
  const [v, setV] = useState(start), [bad, setBad] = useState({}), [busy, setBusy] = useState(false);
  const set = (k) => (x) => { setV((o) => ({ ...o, [k]: x })); setBad((o) => (o[k] ? { ...o, [k]: null } : o)); };
  const run = async (f) => { setBusy(true); setBad({}); try { return await f(v); } catch (e) { if (e.field) setBad({ [e.field]: e.message }); else say(e); return null; } finally { setBusy(false); } };
  return { v, set, setV, bad, setBad, busy, run, bind: (k) => ({ value: v[k], onInput: set(k), error: bad[k] }) };
}
