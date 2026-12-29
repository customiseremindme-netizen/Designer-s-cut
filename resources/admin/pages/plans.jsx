import { useState } from 'preact/hooks';
import { api } from '../lib/api.js';
import { boot, owner, useLoad, useTitle, say } from '../lib/store.js';
import { money, plural } from '../lib/format.js';
import { Button, Check, Dialog, Icon, Loaded, Page, Empty, Status, Text, Toggle, useForm, ask } from '../ui/kit.jsx';
import { Sortable } from '../ui/sortable.jsx';
import { showLimit } from './billing.jsx';
import { iPlus, iDotsSixVertical, iTrash } from '../../shared/icons.js';

const blank = { name: '', tagline: '', monthly: '', yearly: '', trial_days: '14', limits: { books: '10', pages: '200', storage: '5', members: '3' }, features: ['embed', 'interactive', 'password', 'download'], highlight: false, visible: true };
const toForm = (p) => ({ ...p, monthly: String(p.monthly / 100), yearly: String(p.yearly / 100), trial_days: String(p.trial_days), highlight: !!p.highlight, visible: !!p.visible, limits: Object.fromEntries(Object.entries(p.limits).map(([k, v]) => [k, v === null ? '' : String(k === 'storage' ? +(v / 1024).toFixed(2) : v)])) });

function Edit({ plan, onClose, onSaved }) {
  const f = useForm(plan ? toForm(plan) : blank), v = f.v, names = boot.value.featureNames, lim = (k) => (x) => f.set('limits')({ ...v.limits, [k]: x }), cur = boot.value.site.currency === 'INR' ? '₹' : boot.value.site.currency;
  const save = () => f.run(async (x) => { const n = (s) => (s === '' ? null : +s), body = { ...x, monthly: Math.round(+x.monthly * 100) || 0, yearly: Math.round(+x.yearly * 100) || 0, trial_days: +x.trial_days || 0, limits: { books: n(x.limits.books), pages: n(x.limits.pages), storage: x.limits.storage === '' ? null : Math.round(+x.limits.storage * 1024), members: n(x.limits.members) }, position: plan?.position }; onSaved(await (plan ? api.patch('plans/' + plan.uid, body) : api.post('plans', body))); });
  const drop = async () => { if (!(await ask({ title: `Delete ${plan.name}?`, yes: 'Delete plan', bad: true }))) return; try { onSaved(await api.del('plans/' + plan.uid)); } catch (e) { say(e); } };
  return <Dialog side title={plan ? 'Edit plan' : 'New plan'} onClose={onClose} onSubmit={save} foot={<>{plan && !plan.used && <Button kind="plain" icon={iTrash} onClick={drop} style={{ marginRight: 'auto' }}>Delete</Button>}<Button onClick={onClose}>Cancel</Button><Button kind="main" type="submit" busy={f.busy}>Save plan</Button></>}>
    <Text label="Name" {...f.bind('name')} autofocus={!plan} /><Text label="One line about it" {...f.bind('tagline')} />
    <div class="pair"><Text label="Price a month" before={cur} type="number" min="0" step="0.01" {...f.bind('monthly')} hint="0 for a free plan." /><Text label="Price a year" before={cur} type="number" min="0" step="0.01" {...f.bind('yearly')} hint="0 to offer months only." /></div>
    {plan?.used > 0 && <p class="soft small">{plural(plan.used, 'customer is', 'customers are')} on this plan. New prices apply from their next payment.</p>}
    <Text label="Trial days" type="number" min="0" max="365" {...f.bind('trial_days')} />
    <h3>Limits</h3><div class="pair"><Text label="Flipbooks" type="number" min="0" value={v.limits.books} onInput={lim('books')} placeholder="Unlimited" /><Text label="Pages in one flipbook" type="number" min="0" value={v.limits.pages} onInput={lim('pages')} placeholder="Unlimited" /><Text label="Storage in GB" type="number" min="0" step="0.1" value={v.limits.storage} onInput={lim('storage')} placeholder="Unlimited" /><Text label="People" type="number" min="0" value={v.limits.members} onInput={lim('members')} placeholder="Unlimited" /></div><p class="hint">Leave a limit empty for unlimited.</p>
    <fieldset class="stack is-tight"><legend><h3>Included</h3></legend><div>{Object.entries(names).map(([k, t]) => <Check on={v.features.includes(k)} onChange={(on) => f.set('features')(on ? [...v.features, k] : v.features.filter((x) => x !== k))}>{t}</Check>)}</div></fieldset>
    <div><Toggle label="Offer on the website" hint="Hidden plans can still be given to a customer by you." on={v.visible} onChange={f.set('visible')} /><Toggle label="Recommend this plan" hint="It stands out on the pricing page. Only one plan can." on={v.highlight} onChange={f.set('highlight')} /></div>
  </Dialog>;
}

export function Plans() {
  useTitle('Plans');
  const d = useLoad('plans', () => api.get('plans')), [open, setOpen] = useState(null), edit = owner.value;
  const order = async (l) => { d.set({ plans: l }); try { d.set(await api.post('plans/order', { uids: l.map((p) => p.uid) })); } catch (e) { say(e); d.reload(); } };
  return <Page title="Plans" sub="What customers can choose from, and what each plan allows. Prices are yours to set." actions={edit && <Button kind="main" icon={iPlus} onClick={() => setOpen({})}>New plan</Button>}>
    <Loaded of={d}>{({ plans }) => (plans.length ? <Sortable class="list" items={plans} off={!edit || plans.length < 2} grip onChange={order}>{(p) => <>{edit && plans.length > 1 && <span class="grip" data-grip><Icon i={iDotsSixVertical} /></span>}<span class="list-main"><b>{p.name}</b><small>{['books', 'pages', 'storage'].map((k) => showLimit(k, p.limits[k])).join(', ').toLowerCase().replace(/^./, (x) => x.toUpperCase()).replace(/ gb/g, ' GB').replace(/ mb/g, ' MB')}</small></span><span class="hide-small soft small">{plural(p.used, 'customer')}</span>{!p.visible ? <Status kind="none">Hidden</Status> : p.highlight ? <Status kind="good">Recommended</Status> : null}<span class="nums" style={{ textAlign: 'right', lineHeight: 1.35 }}><b style={{ fontWeight: 620 }}>{p.monthly ? money(p.monthly) : 'Free'}</b>{p.yearly > 0 && <><br /><small class="soft">{money(p.yearly)} a year</small></>}</span>{edit && <Button small onClick={() => setOpen(p)}>Edit</Button>}</>}</Sortable> : <Empty title="No plans yet" action={edit && <Button kind="main" onClick={() => setOpen({})}>Make a plan</Button>}>Without plans, give customers access one by one from their page.</Empty>)}</Loaded>
    {open && <Edit plan={open.uid ? open : null} onClose={() => setOpen(null)} onSaved={(r) => { d.set(r); setOpen(null); say('Saved'); }} />}
  </Page>;
}
