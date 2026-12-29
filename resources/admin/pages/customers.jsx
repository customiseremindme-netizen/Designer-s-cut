import { useState, useMemo } from 'preact/hooks';
import { api, request } from '../lib/api.js';
import { boot, useLoad, useTitle, say, go, useBusy, openWorkspace, loadBoot, owner, forget } from '../lib/store.js';
import { ago, bare, day, megabytes, money, num, plural, size, fromField } from '../lib/format.js';
import { Button, Dialog, Icon, Loaded, Logo, Menu, Meter, Page, Section, Segment, Select, Status, Text, Check, Empty, Copy, useForm, ask, cx } from '../ui/kit.jsx';
import { Back, Cover, BookStatus, LIMITS, PaymentsTable, STATE, planLine } from '../ui/bits.jsx';
import { Invited, ROLES } from './team.jsx';
import { STATES } from './billing.jsx';
import { iPlus, iMagnifyingGlass, iArrowSquareOut, iTrash, iPause, iPlay, iReceipt, iCheck, iPaintBrush, iUserPlus, iClock, iX } from '../../shared/icons.js';

const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export const METHODS = [['upi', 'UPI'], ['bank', 'Bank transfer'], ['cash', 'Cash'], ['card', 'Card'], ['cheque', 'Cheque'], ['other', 'Other']];

export function AddCustomer({ plans, onClose, onAdded }) {
  const f = useForm({ name: '', handle: '', email: '', person: '', kind: plans.length ? 'trial' : 'none', plan: (plans.find((p) => p.highlight) || plans[0])?.uid || '', until: '', note: '' }), v = f.v;
  const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40), plan = plans.find((p) => p.uid === v.plan);
  const add = () => f.run(async (x) => { const r = await api.post('customers', { ...x, handle: x.handle || slug(x.name), until: x.until ? fromField(x.until + 'T23:59') : null }); onAdded(r, x); });
  return <Dialog title="Add a customer" onClose={onClose} onSubmit={add} foot={<><Button onClick={onClose}>Cancel</Button><Button kind="main" type="submit" busy={f.busy}>Add customer</Button></>}>
    <Text label="Brand or company" {...f.bind('name')} autofocus />
    <Text label="Link name" before={bare(boot.value.site.url) + '/'} placeholder={slug(v.name)} {...f.bind('handle')} spellcheck={false} />
    <div class="pair"><Text label="Their email" type="email" {...f.bind('email')} hint="Optional. They get their own sign-in." /><Text label="Their name" {...f.bind('person')} /></div>
    {plans.length > 0 && <><Segment wide label="Start with" value={v.kind} onChange={f.set('kind')} options={[['trial', 'A trial'], ['free', 'Complimentary'], ['none', 'No plan yet']]} />
      {v.kind !== 'none' && <div class="pair"><Select label="Plan" value={v.plan} onChange={f.set('plan')} options={plans.map((p) => [p.uid, p.name])} /><Text label="Until" type="date" min={today()} {...f.bind('until')} hint={v.kind === 'trial' ? `Empty: ${plan?.trial_days || 0} days` : 'Empty: no end date'} /></div>}</>}
    <Text label="Note" area={2} {...f.bind('note')} hint="Only you and your staff see this." />
  </Dialog>;
}

const SHOW = [['', 'All'], ['pending', 'Waiting'], ['trial', 'Trial'], ['active', 'Paying'], ['due', 'Needs payment']];
export function Customers() {
  useTitle('Customers');
  const d = useLoad('customers', () => api.get('customers')), p = useLoad('plans', () => api.get('plans')), [q, setQ] = useState(''), [show, setShow] = useState(''), [add, setAdd] = useState(false), [made, setMade] = useState(null), all = d.data?.customers || [];
  const list = useMemo(() => all.filter((c) => (!q.trim() || `${c.name} ${c.handle} ${c.domain || ''}`.toLowerCase().includes(q.trim().toLowerCase())) && (!show || (show === 'pending' ? c.status === 'pending' : show === 'due' ? ['due', 'lapsed', 'none'].includes(c.state) && c.status !== 'pending' : show === 'active' ? c.state === 'active' && !c.comp : c.state === show))), [all, q, show]);
  return <Page title="Customers" sub="Each customer has a workspace of their own, with their brand, flipbooks and people." actions={<Button kind="main" icon={iPlus} onClick={() => setAdd(true)}>Add a customer</Button>}>
    <Loaded of={d}>{() => (all.length ? <>
      <div class="bar"><span class="find"><Icon i={iMagnifyingGlass} /><input type="search" placeholder="Find a customer" aria-label="Find a customer" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></span><span class="scroll-x"><Segment value={show} onChange={setShow} options={SHOW} /></span></div>
      {list.length ? <div class="table-wrap"><table class="table is-cards"><thead><tr><th>Customer</th><th>Plan</th><th class="is-num">Flipbooks</th><th class="is-num">Visits</th><th class="is-num">Storage</th><th><span class="sr">Open</span></th></tr></thead><tbody>{list.map((c) => <tr key={c.uid} data-to onClick={(e) => { if (!e.target.closest('a, button')) go('/admin/customers/' + c.uid); }}><td class="at-main"><div class="who-cell"><Logo of={c} size={40} /><span><a href={'/admin/customers/' + c.uid}>{c.name}</a><small>{c.domain || c.handle}{c.sample && ', sample'}</small></span></div></td><td class="at-line">{c.status === 'pending' ? <Status kind="warn">Waiting for you</Status> : c.status === 'suspended' ? <Status kind="bad">Paused by you</Status> : <Status kind={STATE[c.state]}>{planLine({ state: c.state, plan: c.plan, until: c.until, comp: c.comp })}</Status>}</td><td class="is-num" data-l="Flipbooks">{num(c.books)}</td><td class="is-num" data-l="Visits">{num(c.views)}</td><td class="is-num" data-l="Storage">{size(c.bytes)}</td><td class="is-num at-side"><Button small onClick={() => openWorkspace(c.uid)}>Open</Button></td></tr>)}</tbody></table></div> : <Empty title="Nobody matches" action={<Button onClick={() => { setQ(''); setShow(''); }}>Show all</Button>} />}
    </> : <Empty title="No customers yet" action={<Button kind="main" onClick={() => setAdd(true)}>Add a customer</Button>}>Add the first one yourself, or let them sign up on your website. You decide under Settings whether new sign-ups need your approval.</Empty>)}</Loaded>
    {add && <AddCustomer plans={p.data?.plans || []} onClose={() => setAdd(false)} onAdded={(r, v) => { setAdd(false); d.reload(); loadBoot(); if (v.email) setMade({ r, v }); else { say('Customer added'); go('/admin/customers/' + r.uid); } }} />}
    {made && <Invited r={made.r} name={made.v.person || made.v.email} onClose={() => { const u = made.r.uid; setMade(null); go('/admin/customers/' + u); }} />}
  </Page>;
}

/** Money that arrived outside the website: UPI, bank, cash. */
function Payment({ c, onClose, onDone }) {
  const cur = c.plans.find((p) => p.uid === c.billing.plan?.uid && (p.monthly || p.yearly)) || c.plans.find((p) => p.monthly || p.yearly), f = useForm({ plan: cur?.uid || '', cycle: c.billing.cycle || 'monthly', times: '1', method: 'upi', note: '', paid_at: today(), amount: '', notify: true }), v = f.v, plan = c.plans.find((p) => p.uid === v.plan), base = (plan?.[v.cycle] || 0) * (+v.times || 1);
  const save = () => f.run(async (x) => onDone(await api.post(`customers/${c.uid}/payment`, { ...x, times: +x.times || 1, amount: x.amount === '' ? '' : Math.round(+x.amount * 100), paid_at: x.paid_at === today() ? 0 : fromField(x.paid_at + 'T12:00') })));
  if (!cur) return <Dialog title="Record a payment" size="small" onClose={onClose}><p>None of your plans has a price yet. Set one under Plans first.</p></Dialog>;
  return <Dialog title="Record a payment" onClose={onClose} onSubmit={save} foot={<><Button onClick={onClose}>Cancel</Button><Button kind="main" type="submit" busy={f.busy}>Record payment</Button></>}>
    <div class="pair"><Select label="Plan" value={v.plan} onChange={f.set('plan')} options={c.plans.filter((p) => p.monthly || p.yearly).map((p) => [p.uid, p.name])} /><Segment wide label="Paid by the" value={v.cycle} onChange={f.set('cycle')} options={[['monthly', 'Month'], ['yearly', 'Year']]} /></div>
    <div class="pair"><Text label={v.cycle === 'yearly' ? 'Years' : 'Months'} type="number" min="1" max="36" {...f.bind('times')} /><Text label="Amount received" type="number" min="0" step="0.01" placeholder={base / 100} {...f.bind('amount')} hint={`Empty: ${money(base)}, plus GST if you charge it.`} /></div>
    <div class="pair"><Select label="How it was paid" value={v.method} onChange={f.set('method')} options={METHODS} /><Text label="Received on" type="date" max={today()} {...f.bind('paid_at')} /></div>
    <Text label="Reference" {...f.bind('note')} hint="Printed on the invoice." />
    <Check on={v.notify} onChange={f.set('notify')}>Email them the invoice</Check>
  </Dialog>;
}
function PlanDialog({ c, onClose, onDone }) {
  const has = c.billing.plan, f = useForm({ kind: has && c.billing.state !== 'lapsed' ? 'move' : 'trial', plan: has?.uid || c.plans[0]?.uid || '', until: '' }), v = f.v;
  const save = () => f.run(async (x) => onDone(await api.post(`customers/${c.uid}/plan`, { ...x, until: x.until ? fromField(x.until + 'T23:59') : null })));
  const text = { move: 'Same dates, different plan. Nothing is charged.', trial: 'A new trial, starting today.', free: 'No payment needed until the date you set, or for good.' };
  return <Dialog title="Change the plan" onClose={onClose} onSubmit={save} foot={<><Button onClick={onClose}>Cancel</Button><Button kind="main" type="submit" busy={f.busy}>Save</Button></>}>
    <Segment wide value={v.kind} onChange={f.set('kind')} options={[has && ['move', 'Move'], ['trial', 'Trial'], ['free', 'Complimentary']].filter(Boolean)} /><p class="soft">{text[v.kind]}</p>
    <Select label="Plan" value={v.plan} onChange={f.set('plan')} options={c.plans.map((p) => [p.uid, p.name])} />{v.kind !== 'move' && <Text label="Until" type="date" min={today()} {...f.bind('until')} hint={v.kind === 'trial' ? 'Empty: the plan’s own trial length.' : 'Empty: no end date.'} />}
  </Dialog>;
}
function AddPerson({ c, onClose, onDone }) {
  const f = useForm({ email: '', name: '', role: 'admin' });
  return <Dialog title="Give someone access" size="small" onClose={onClose} onSubmit={() => f.run(async (v) => onDone(await addPerson(c, v), v))} foot={<Button kind="main" type="submit" busy={f.busy}>Invite</Button>}><Text label="Email" type="email" {...f.bind('email')} autofocus /><Text label="Name" {...f.bind('name')} /><Select label="Role" value={f.v.role} onChange={f.set('role')} options={ROLES.map(([v, t]) => [v, t])} /></Dialog>;
}
/** Inviting happens inside the customer's workspace, so the call carries that workspace's id. */
const addPerson = (c, v) => request('POST', 'team', { body: v, ws: c.uid });

export function Customer({ id }) {
  const d = useLoad('customer:' + id, () => api.get('customers/' + id)), [open, setOpen] = useState(null), [made, setMade] = useState(null), [busy, run] = useBusy(), c = d.data;
  useTitle(c?.name || 'Customer');
  const put = (r, text) => { d.set((x) => ({ ...x, ...r, plans: x.plans })); setOpen(null); forget('customers'); forget('home'); loadBoot(); if (text) say(text); };
  const act = (k, path, body, text) => run(k, async () => put(await api.post(`customers/${id}/${path}`, body), text));
  const drop = async () => { const v = await ask({ title: `Delete ${c.name}?`, text: `Their ${plural(c.usage.books, 'flipbook')}, enquiries, reports and sign-ins are removed for good. Invoices stay in your payments list.`, match: c.name, yes: 'Delete customer', bad: true }); if (v) run('drop', async () => { await api.del('customers/' + id, { confirm: v.trim() }); forget('customers'); loadBoot(); say(`${c.name} was deleted`); go('/admin/customers'); }); };
  const pause = async (to) => { if (to === 'suspended' && !(await ask({ title: `Pause ${c.name}?`, text: 'Their flipbooks go offline and they cannot sign in until you switch them back on.', yes: 'Pause', bad: true }))) return; run('pause', async () => put(await api.patch('customers/' + id, { status: to }), to === 'active' ? 'Switched on' : 'Paused')); };
  return <Loaded of={d}>{() => { const b = c.billing, wait = c.status === 'pending', off = c.status === 'suspended'; return <Page title={c.name} back={<Back to="/admin/customers">Customers</Back>} sub={<span class="row is-wrap" style={{ gap: '6px 20px' }}><a class="link" href={c.url} target="_blank" rel="noopener">{bare(c.url)}</a>{wait ? <Status kind="warn">Waiting for you</Status> : off ? <Status kind="bad">Paused by you</Status> : <Status kind={STATE[b.state]}>{planLine(b)}</Status>}</span>}
    actions={<>{!wait && <Button kind="main" onClick={() => openWorkspace(c.uid)}>Open workspace</Button>}<Menu kind="quiet" items={[!wait && { text: 'Record a payment', icon: iReceipt, run: () => setOpen('pay') }, { text: 'Change the plan', icon: iClock, run: () => setOpen('plan') }, '-', off ? { text: 'Switch back on', icon: iPlay, run: () => pause('active') } : !wait && { text: 'Pause', icon: iPause, run: () => pause('suspended') }, owner.value && { text: 'Delete customer', icon: iTrash, bad: true, run: drop }]} /></>}>
    {wait && <div class="notice"><Icon i={iUserPlus} /><div><b>{c.name} signed up {ago(c.created_at)} and is waiting for you.</b>{c.people[0] && <p>{c.people[0].name || 'Someone'}, {c.people[0].email}</p>}{c.note && <p class="pre">{c.note}</p>}<div class="acts"><Button small kind="main" icon={iCheck} busy={busy === 'ok'} onClick={() => act('ok', 'approve', {}, `${c.name} can sign in now`)}>Let them in</Button>{owner.value && <Button small icon={iX} onClick={drop}>Turn down</Button>}</div></div></div>}
    <Section title="Plan" text={planLine(b)} actions={<div class="row" style={{ marginTop: '14px' }}><Button small icon={iReceipt} onClick={() => setOpen('pay')}>Record a payment</Button></div>}><Meter label={LIMITS.books} used={c.usage.books} max={c.limits.books} show={num} /><Meter label={LIMITS.storage} used={c.usage.storage} max={c.limits.storage} show={megabytes} /><Meter label={LIMITS.members} used={c.usage.members} max={c.limits.members} show={num} />
      {b.plan && !['lapsed', 'none'].includes(b.state) && <div class="row"><Button small onClick={() => setOpen('plan')}>Change the plan</Button><Button small kind="plain" onClick={async () => { if (await ask({ title: 'End this plan now?', text: 'Their flipbooks go offline today. Nothing is deleted.', yes: 'End now', bad: true })) act('end', 'plan', { kind: 'end' }, 'Plan ended'); }}>End now</Button></div>}</Section>
    <Section title="People" text="Who can sign in to this workspace." actions={<Button small icon={iUserPlus} onClick={() => setOpen('person')}>Give someone access</Button>}>{c.people.length ? <ul class="list">{c.people.map((p) => <li><span class="list-main"><b>{p.name || p.email}</b><small>{p.email}</small></span><span class="soft small">{p.waiting ? 'Invited' : p.last ? 'Signed in ' + ago(p.last) : 'Not signed in yet'}</span></li>)}</ul> : <p class="soft">Nobody yet. You manage this workspace yourself until you invite someone.</p>}</Section>
    <Section title="Flipbooks" text={c.books.length ? plural(c.usage.books, 'flipbook') : null}>{c.books.length ? <div class="mini-books">{c.books.slice(0, 12).map((x) => <a href={x.url} target="_blank" rel="noopener" title={x.title}><Cover book={x} /></a>)}</div> : <p class="soft">None yet. Open the workspace and drop in a PDF for them.</p>}</Section>
    <Details c={c} onSaved={(r) => put(r, 'Saved')} />
    <section class="block"><header><h2>Payments</h2></header><PaymentsTable list={c.payments} /></section>
    {open === 'pay' && <Payment c={c} onClose={() => setOpen(null)} onDone={(r) => put(r, 'Payment recorded')} />}{open === 'plan' && <PlanDialog c={c} onClose={() => setOpen(null)} onDone={(r) => put(r, 'Plan changed')} />}
    {open === 'person' && <AddPerson c={c} onClose={() => setOpen(null)} onDone={(r, v) => { setOpen(null); setMade({ r, name: v.name || v.email }); d.reload(); }} />}{made && <Invited r={made.r} name={made.name} onClose={() => setMade(null)} />}
  </Page>; }}</Loaded>;
}
function Details({ c, onSaved }) {
  const f = useForm({ name: c.name, handle: c.handle, note: c.note, buyer: c.bill.name, gstin: c.bill.gstin, state: c.bill.state, address: c.bill.address, email: c.bill.email });
  const save = () => f.run(async ({ name, handle, note, buyer, ...bill }) => onSaved(await api.patch('customers/' + c.uid, { name, handle, note, bill: { ...bill, name: buyer } })));
  return <Section title="Details" text="Name, link and what is printed on their invoices.">
    <div class="pair"><Text label="Name" {...f.bind('name')} /><Text label="Link name" {...f.bind('handle')} spellcheck={false} /></div>
    <Text label="Note" area={3} {...f.bind('note')} hint="Only you and your staff see this." />
    <div class="pair"><Text label="Name on invoices" placeholder={c.name} {...f.bind('buyer')} /><Text label="GSTIN" {...f.bind('gstin')} /></div>
    <div class="pair"><Select label="State" value={f.v.state} onChange={f.set('state')} options={[['', 'Choose'], ...STATES.map((s) => [s, s])]} /><Text label="Billing email" type="email" {...f.bind('email')} /></div>
    <Text label="Billing address" area={2} {...f.bind('address')} />
    <div><Button kind="main" busy={f.busy} onClick={save}>Save details</Button></div>
  </Section>;
}
