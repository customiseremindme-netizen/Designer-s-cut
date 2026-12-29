import { api } from '../lib/api.js';
import { boot, useLoad, useTitle, say, useBusy, loadBoot, forget } from '../lib/store.js';
import { dayTime, money } from '../lib/format.js';
import { Button, Icon, Loaded, Page, ask } from '../ui/kit.jsx';
import { PaymentsTable } from '../ui/bits.jsx';
import { iCheck, iReceipt } from '../../shared/icons.js';

export function Payments() {
  useTitle('Payments');
  const d = useLoad('payments', () => api.get('payments')), [busy, run] = useBusy();
  const act = (p, how) => run(p.uid + how, async () => { d.set(await api.post(`payments/${p.uid}/${how}`)); loadBoot(); forget('home'); forget('customer'); say(how === 'confirm' ? `${p.account} is paid up. The invoice is on its way.` : 'Marked as not received'); });
  return <Page title="Payments" sub="Everything received from customers. Online payments arrive by themselves; UPI and bank payments wait here for you to confirm.">
    <Loaded of={d}>{(x) => { const wait = x.payments.filter((p) => p.status === 'pending'), rest = x.payments.filter((p) => p.status !== 'pending'); return <>
      <dl class="figures"><div><dt>This month</dt><dd>{money(x.month)}</dd></div><div><dt>Last 12 months</dt><dd>{money(x.year)}</dd></div></dl>
      {wait.length > 0 && <section class="block"><header><h2>Check these against your account</h2></header><ul class="list">{wait.map((p) => <li class="claim"><span class="list-main"><b>{p.account}, {money(p.amount, p.currency)}</b><small>{p.method} reference {p.note || 'missing'}. {p.plan}, {p.cycle}. Reported {dayTime(p.created_at)}</small></span><span class="acts"><Button small kind="main" icon={iCheck} busy={busy === p.uid + 'confirm'} onClick={() => act(p, 'confirm')}>Received</Button><Button small busy={busy === p.uid + 'reject'} onClick={async () => { if (await ask({ title: 'Not received?', text: `${p.account} keeps the plan they have now. Let them know yourself, so they can check on their side.`, yes: 'Not received', bad: true })) act(p, 'reject'); }}>Not received</Button></span></li>)}</ul></section>}
      <section class="block"><header><h2>All payments</h2></header>{rest.length ? <PaymentsTable list={rest} who /> : <p class="soft">No payments yet. Record one from a customer’s page, or switch on UPI, bank or online payment under Settings.</p>}</section>
    </>; }}</Loaded>
  </Page>;
}
