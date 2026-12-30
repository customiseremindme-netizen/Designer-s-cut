/** Pieces that know about flipbooks, plans and people. */
import { boot, can, has } from '../lib/store.js';
import { Button, Icon, Status, cx } from './kit.jsx';
import { day, money, plural } from '../lib/format.js';
import { iLockSimple, iArrowLeft, iX } from '../../shared/icons.js';

export const Back = ({ to, children }) => <a class="page-back" href={to}><Icon i={iArrowLeft} />{children}</a>;

/** Shown where a plan does not include something. */
export function Locked({ feature, children }) {
  if (has(feature)) return null;
  const mine = can('admin') && boot.value.account.kind !== 'owner';
  return <div class="locked"><Icon i={iLockSimple} /><p>{children || `${boot.value.featureNames[feature]} is not in this plan.`}</p>{mine && <Button small href="/admin/billing">See plans</Button>}</div>;
}

export function Cover({ book, size }) {
  const src = size === 'm' ? book.cover : book.thumb;
  return src ? <span class="cover" style={{ '--r': book.ratio, '--tint': book.tint || undefined }}><img src={src} alt="" loading="lazy" draggable={false} /></span> : <span class="cover is-blank" style={{ '--r': 0.75 }} />;
}

export const PHASE = { live: ['good', 'Live'], draft: ['none', 'Draft'], scheduled: ['warn', 'Scheduled'], expired: ['bad', 'Ended'] };
export function BookStatus({ book, views }) {
  const [k, t] = PHASE[book.status] || PHASE.draft, how = book.status === 'live' ? { unlisted: 'Live, link only', password: book.invited ? 'Live, by invitation' : 'Live, with password' }[book.visibility] || t : t;
  return <Status kind={k}>{how}{views && book.status === 'live' && book.views > 0 ? `, ${plural(book.views, 'visit')}` : ''}</Status>;
}

/** A customer's plan in one line. */
export function planLine(b) {
  const p = b.plan?.name || b.plan || 'No plan';
  return { owner: 'Your studio, no limits', none: 'No plan yet', free: `${p}, free`, trial: `${p} trial until ${day(b.until)}`, active: b.comp ? `${p}, complimentary${b.until ? ' until ' + day(b.until) : ''}` : b.ending ? `${p}, stops on ${day(b.until)}` : `${p} until ${day(b.until)}`, due: `${p}, payment due since ${day(b.until)}`, lapsed: `${p}, ended ${day(b.until)}` }[b.state];
}
export const STATE = { owner: 'good', free: 'good', active: 'good', trial: 'warn', due: 'bad', lapsed: 'bad', none: 'none' };
export const PAID = { paid: ['good', 'Paid'], pending: ['warn', 'To check'], failed: ['bad', 'Not received'], refunded: ['none', 'Refunded'] };
export const PayStatus = ({ of }) => { const [k, t] = PAID[of] || ['none', of]; return <Status kind={k}>{t}</Status>; };

export const LIMITS = { books: 'Flipbooks', pages: 'Pages in one flipbook', storage: 'Storage', members: 'People' };

/** Words added one by one: domains, options. */
export function Words({ value, onChange, placeholder, id }) {
  const add = (el) => { const v = el.value.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean); el.value = ''; if (v.length) onChange([...new Set([...value, ...v])]); };
  return <div class="words">{value.map((w) => <span key={w}>{w}<button type="button" aria-label={`Remove ${w}`} onClick={() => onChange(value.filter((x) => x !== w))}><Icon i={iX} /></button></span>)}<input id={id} type="text" placeholder={placeholder} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(e.currentTarget); } else if (e.key === 'Backspace' && !e.currentTarget.value && value.length) onChange(value.slice(0, -1)); }} onBlur={(e) => add(e.currentTarget)} /></div>;
}
export function PaymentsTable({ list, who }) {
  if (!list.length) return <p class="soft">No payments yet.</p>;
  return <div class="table-wrap"><table class="table is-cards"><thead><tr><th>Date</th>{who && <th>Customer</th>}<th>For</th><th>How</th><th>Status</th><th class="is-num">Amount</th><th><span class="sr">Invoice</span></th></tr></thead><tbody>{list.map((p) => <tr key={p.uid}><td class="nums at-main" style={{ whiteSpace: 'nowrap' }}>{day(p.paid_at || p.created_at)}</td>{who && <td class="at-line">{p.account_uid ? <a href={'/admin/customers/' + p.account_uid}>{p.account}</a> : p.account}</td>}<td class="at-line">{p.plan}, {p.cycle}{p.from && p.status === 'paid' && <small>{day(p.from)} to {day(p.to)}</small>}</td><td data-l="How">{p.method}{p.note && <small class="cut" style={{ maxWidth: '22ch' }} title={p.note}>{p.note}</small>}</td><td data-l="Status"><PayStatus of={p.status} /></td><td class="is-num at-side">{money(p.amount, p.currency)}</td><td class="is-num" data-l={p.invoice ? 'Invoice' : undefined}>{p.invoice && <a href={p.invoice} target="_blank" rel="noopener">{p.number}</a>}</td></tr>)}</tbody></table></div>;
}
export { cx };
