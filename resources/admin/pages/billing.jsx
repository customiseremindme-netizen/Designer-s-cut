import { useState } from 'preact/hooks';
import { api } from '../lib/api.js';
import { boot, useLoad, useTitle, say, setAccount, useBusy } from '../lib/store.js';
import { day, money, megabytes, num, plural, size } from '../lib/format.js';
import { Button, Copy, Dialog, Icon, Loaded, Meter, Page, Section, Segment, Text, Select, useForm, ask, cx } from '../ui/kit.jsx';
import { LIMITS, PaymentsTable, planLine } from '../ui/bits.jsx';
import { qrSvg } from '../../shared/qr.js';
import { iCheck, iWarningCircle, iClock, iCheckCircle } from '../../shared/icons.js';

export const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];
export const showLimit = (k, v) => (v === null ? { books: 'Unlimited flipbooks', pages: 'Any number of pages', storage: 'Unlimited storage', members: 'Any number of people' }[k] : { books: plural(v, 'flipbook'), pages: `Up to ${num(v)} pages each`, storage: `${megabytes(v)} storage`, members: plural(v, 'person', 'people') }[k]);

const script = (src) => new Promise((ok, no) => { if (window.Razorpay) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('The payment window did not load. Check your connection.')); document.head.append(s); });

function Pay({ plan, d, cycle: first, onClose, onPaid }) {
  const cycles = [plan.monthly && ['monthly', 'Monthly'], plan.yearly && ['yearly', 'Yearly']].filter(Boolean), [cycle, setCycle] = useState(plan[first] ? first : cycles[0][0]), due = plan.due[cycle];
  const ways = [d.online && ['online', 'Card or UPI, renews itself'], d.upi && ['upi', 'UPI'], d.bank && ['bank', 'Bank transfer']].filter(Boolean), [way, setWay] = useState(ways[0]?.[0]), [ref, setRef] = useState(''), [bad, setBad] = useState(null), [busy, run] = useBusy();
  const saves = plan.monthly && plan.yearly ? Math.round((1 - plan.yearly / (plan.monthly * 12)) * 100) : 0, cur = boot.value.site.currency;
  const upi = d.upi && `upi://pay?pa=${encodeURIComponent(d.upi.id)}&pn=${encodeURIComponent(d.upi.name)}&am=${(due.total / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`${plan.name} ${d.account.handle}`)}`;
  const online = () => run('pay', async () => {
    const o = await api.post('billing/checkout', { plan: plan.uid, cycle }); await script('https://checkout.razorpay.com/v1/checkout.js');
    await new Promise((ok) => { const r = new window.Razorpay({ key: o.key, subscription_id: o.subscription_id, name: o.name, description: o.description, prefill: o.prefill, theme: o.theme, handler: async (x) => { try { onPaid(await api.post('billing/confirm', x)); } catch (e) { say(e); } ok(); }, modal: { ondismiss: ok } }); r.on('payment.failed', (e) => say(e.error?.description || 'The payment did not go through.', { bad: true })); r.open(); });
  });
  const claim = () => run('pay', async () => { try { const r = await api.post('billing/claim', { plan: plan.uid, cycle, method: way, ref }); onPaid(null, r); } catch (e) { if (e.field === 'ref') setBad(e.message); else throw e; } });
  return <Dialog title={`${plan.name} plan`} onClose={onClose} onSubmit={() => (way === 'online' ? online() : way && claim())} foot={way && <Button kind="main" type="submit" busy={!!busy}>{way === 'online' ? `Pay ${money(due.total)}` : 'I have paid'}</Button>}>
    {cycles.length > 1 && <Segment wide value={cycle} onChange={setCycle} options={cycles.map(([v, t]) => [v, v === 'yearly' && saves > 0 ? `${t}, save ${saves}%` : t])} />}
    <div class="pay-sum"><span>{cycle === 'yearly' ? 'For one year' : 'For one month'}{due.lines.length > 0 && <small>{money(due.net)} plus {due.lines.map(([t, n]) => `${t} ${money(n)}`).join(', ')}</small>}</span><b>{money(due.total)}</b></div>
    {ways.length > 1 && <Segment wide value={way} onChange={setWay} options={ways} />}
    {way === 'upi' && <><div class="pay-qr"><span dangerouslySetInnerHTML={{ __html: qrSvg(upi) }} /><div class="stack is-tight"><p>Scan with any UPI app, or pay to</p><p class="row"><b>{d.upi.id}</b><Copy small text={d.upi.id} /></p><a class="link" href={upi}>Open a UPI app on this phone</a></div></div></>}
    {way === 'bank' && <div class="stack is-tight"><p class="pre">{d.bank}</p><Copy small text={d.bank} label="Copy bank details" /></div>}
    {way && way !== 'online' && <Text label={way === 'upi' ? 'UPI reference number' : 'Transaction reference'} value={ref} onInput={(v) => { setRef(v); setBad(null); }} error={bad} hint="Shown in your payment app after paying. We match it, switch the plan on and email your invoice." />}
    {way === 'online' && <p class="soft">It renews by itself each {cycle === 'yearly' ? 'year' : 'month'} until you stop it here.</p>}
    {!way && <><p>To take this plan, write to us and we will set it up.</p><div class="row">{d.contact.whatsapp && <Button kind="main" href={`https://wa.me/${d.contact.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(`I would like the ${plan.name} plan for ${d.account.name}.`)}`} target="_blank">WhatsApp</Button>}{d.contact.email && <Button href={`mailto:${d.contact.email}?subject=${encodeURIComponent(plan.name + ' plan')}`}>{d.contact.email}</Button>}</div></>}
  </Dialog>;
}

export function Billing() {
  useTitle('Plan and payments');
  const d = useLoad('billing', () => api.get('billing')), [pay, setPay] = useState(null), [cycle, setCycle] = useState('monthly'), [busy, run] = useBusy(), { account } = boot.value, b = account.billing, f = useForm({ ...account.bill }), names = boot.value.featureNames;
  const paid = (acc, all) => { setPay(null); if (acc) { setAccount(acc); d.reload(); say('Paid. Your plan is on.'); } else { d.set(all); say('Thank you. We check the payment and switch your plan on.'); } };
  const stop = async () => { if (await ask({ title: 'Stop this plan?', text: `Everything works until ${day(b.until)}. After that your flipbooks are paused, and nothing is deleted.`, yes: 'Stop the plan', no: 'Keep it', bad: true })) run('stop', async () => { setAccount(await api.post('billing/cancel')); d.reload(); }); };
  const saveBill = () => f.run(async (v) => { const a = await api.patch('account', { bill: v }); setAccount(a); f.setV({ ...a.bill }); d.reload(); say('Saved'); });
  return <Page title="Plan and payments">
    <Loaded of={d}>{(x) => { const wait = x.payments.find((p) => p.status === 'pending'), l = account.limits, u = account.usage; return <>
      {wait && <div class="notice"><Icon i={iClock} /><div><b>We are checking your payment of {money(wait.amount, wait.currency)}.</b> Reference {wait.note}. You get an email as soon as it is confirmed.</div></div>}
      <Section title="Your plan" text={planLine(b)} actions={b.provider !== 'comp' && ['active', 'trial'].includes(b.state) && (b.ending ? b.provider !== 'razorpay' && <button type="button" class="link" onClick={() => run('stop', async () => { setAccount(await api.post('billing/cancel', { resume: true })); d.reload(); })}>Keep the plan after all</button> : <button type="button" class="link" onClick={stop}>Stop the plan</button>)}>
        {b.state === 'due' && <div class="notice is-bad"><Icon i={iWarningCircle} /><div><b>Payment is due.</b> Your flipbooks stay online until {day(b.grace)}.</div></div>}
        {b.state === 'lapsed' && <div class="notice is-bad"><Icon i={iWarningCircle} /><div><b>Your flipbooks are paused.</b> Nothing is deleted. Pay for any plan and they are back at once, on the same links.</div></div>}
        <div class="stack"><Meter label={LIMITS.books} used={u.books} max={l.books} show={num} /><Meter label={LIMITS.storage} used={u.storage} max={l.storage} show={(v) => size(v * 1048576)} /><Meter label={LIMITS.members} used={u.members} max={l.members} show={num} /></div>
      </Section>
      {!b.comp && account.kind !== 'owner' && x.plans.length > 0 && <section class="block"><header class="row is-wrap"><h2>{b.state === 'active' && !b.ending ? 'Renew or change' : 'Choose a plan'}</h2>{x.plans.some((p) => p.monthly) && x.plans.some((p) => p.yearly) && <Segment small value={cycle} onChange={setCycle} options={[['monthly', 'Monthly'], ['yearly', 'Yearly']]} />}</header>
        <div class="offers">{x.plans.map((p, i) => { const now = b.plan?.uid === p.uid && b.state !== 'none', c = p[cycle] ? cycle : p.monthly ? 'monthly' : 'yearly', prev = x.plans[i - 1], more = prev && prev.features.every((k) => p.features.includes(k)); return <div class={cx('offer', now && 'is-now')}><b>{p.name}</b><p>{p.tagline}</p><p class="price" style={{ color: 'inherit' }}>{p[c] ? money(p[c]) : 'Free'}<small>{p[c] ? `${c === 'yearly' ? 'a year' : 'a month'}${p.due[c].total !== p[c] ? `, ${money(p.due[c].total)} with GST` : ''}` : 'No payment needed'}</small></p>
          {p[c] ? <Button kind={now || p.highlight ? 'main' : 'quiet'} onClick={() => setPay(p)}>{now ? (b.state === 'trial' ? 'Pay and keep it' : 'Renew') : b.state === 'none' || b.state === 'lapsed' ? 'Choose' : 'Change to this'}</Button> : now ? <Button disabled>Your plan</Button> : null}
          <ul>{['books', 'pages', 'storage', 'members'].map((k) => <li><Icon i={iCheck} />{showLimit(k, p.limits[k])}</li>)}{more && <li><b>Everything in {prev.name}, plus</b></li>}{p.features.filter((k) => !more || !prev.features.includes(k)).map((k) => <li><Icon i={iCheck} />{names[k]}</li>)}</ul></div>; })}</div></section>}
      <Section title="Billing details" text="Printed on your invoices."><div class="pair"><Text label="Business name" placeholder={account.name} {...f.bind('name')} /><Text label="Send invoices to" type="email" {...f.bind('email')} /></div><div class="pair"><Text label="GSTIN" {...f.bind('gstin')} hint="Optional. For input tax credit." /><Select label="State" value={f.v.state} onChange={f.set('state')} options={[['', 'Choose'], ...STATES.map((s) => [s, s])]} /></div><Text label="Address" area={2} {...f.bind('address')} /><div><Button kind="main" busy={f.busy} disabled={JSON.stringify(f.v) === JSON.stringify(account.bill)} onClick={saveBill}>Save details</Button></div></Section>
      <section class="block"><header><h2>Payments and invoices</h2></header><PaymentsTable list={x.payments} /></section>
      {pay && <Pay plan={pay} d={x} cycle={cycle} onClose={() => setPay(null)} onPaid={paid} />}
    </>; }}</Loaded>
  </Page>;
}
