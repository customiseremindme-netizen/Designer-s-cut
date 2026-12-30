/** How the platform itself runs. Only owners see this. */
import { useState, useEffect, useRef } from 'preact/hooks';
import { api, download } from '../lib/api.js';
import { boot, loadBoot, useLoad, useTitle, say, setGuard, useBusy, forget } from '../lib/store.js';
import { ago, num, size } from '../lib/format.js';
import { Button, CopyField, Dialog, Icon, Loaded, Page, Section, Segment, Select, Status, Text, Toggle, useForm, ask } from '../ui/kit.jsx';
import { STATES } from './billing.jsx';
import { Invited } from './team.jsx';
import { Design, Controls, Group } from '../editor/design.jsx';
import { Who } from '../editor/notes.jsx';
import { Preview } from '../editor/preview.jsx';
import { shown } from '../editor/state.js';
import { iCheckCircle, iWarningCircle, iUserPlus, iTrash, iDownloadSimple, iPaperPlaneTilt, iArrowsClockwise } from '../../shared/icons.js';

const TABS = [['general', 'General'], ['email', 'Email'], ['payments', 'Payments'], ['invoices', 'Invoices and GST'], ['flipbooks', 'New flipbooks'], ['staff', 'Staff'], ['system', 'System']];

const SECRET = ['smtp_pass', 'razorpay_secret', 'razorpay_webhook'];
/** A page of settings: loads them, keeps the changes, saves only its own fields. */
function useSettings(d, keys) {
  const from = (x) => Object.fromEntries(keys.map((k) => [k, k === 'url' ? x.url : typeof x.settings[k] === 'number' ? String(x.settings[k]) : x.settings[k]])), f = useForm(from(d.data)), dirty = JSON.stringify(f.v) !== JSON.stringify(from(d.data));
  useEffect(() => { setGuard(dirty ? () => confirm('Leave without saving your changes?') : null); return () => setGuard(null); }, [dirty]);
  // A stored secret arrives as true. It is only sent back when a new one was typed.
  const save = () => f.run(async (v) => { const body = { ...v }; for (const k of SECRET) if (typeof body[k] === 'boolean') delete body[k]; const r = await api.patch('settings', body); d.set(r); f.setV(from(r)); loadBoot(); say('Saved'); return r; });
  return { ...f, dirty, save, undo: () => f.setV(from(d.data)), t: (k, label, p = {}) => <Text label={label} {...f.bind(k)} {...p} /> };
}
const SaveBar = ({ f }) => f.dirty && <div class="savebar"><span>Changes not saved</span><div class="row"><Button onClick={f.undo}>Undo</Button><Button kind="main" busy={f.busy} onClick={f.save}>Save</Button></div></div>;

/** Passwords and keys: never shown again once stored. */
function Secret({ f, d, k, label, hint }) {
  const v = f.v[k], stored = d.data.settings[k];
  return <Text label={label} type="password" autocomplete="new-password" value={typeof v === 'string' ? v : ''} placeholder={stored ? 'Stored. Type to replace it.' : ''} onInput={(x) => f.set(k)(x || stored)} error={f.bad[k]} hint={hint} />;
}

function General({ d }) {
  const f = useSettings(d, ['url', 'timezone', 'currency', 'max_upload_mb']);
  return <><Section title="Address" text="Links, embeds and emails use this. Change it after moving to another domain.">{f.t('url', 'Address of this website', { type: 'url', spellcheck: false, hint: 'Links already shared with the old address only work while that address still leads here.' })}</Section>
    <Section title="Region" text="Used for reports, schedules and prices."><Select label="Time zone" value={f.v.timezone} onChange={f.set('timezone')} options={d.data.timezones} /><Select label="Currency" value={f.v.currency} onChange={f.set('currency')} options={[['INR', 'Indian rupee'], ['USD', 'US dollar'], ['EUR', 'Euro'], ['GBP', 'British pound'], ['AED', 'UAE dirham'], ['SGD', 'Singapore dollar'], ['AUD', 'Australian dollar'], ['CAD', 'Canadian dollar'], ['LKR', 'Sri Lankan rupee'], ['MYR', 'Malaysian ringgit']]} hint="Prices keep their numbers when you change this, so check your plans afterwards." /></Section>
    <Section title="Uploads" text="Page images are made in the browser, so only the original PDF counts here.">{f.t('max_upload_mb', 'Largest PDF to store, in MB', { type: 'number', min: 10, max: 2000, hint: 'Larger PDFs still become flipbooks. Only the original is not kept.' })}</Section><SaveBar f={f} /></>;
}

function Email({ d }) {
  const f = useSettings(d, ['mail_driver', 'mail_from', 'mail_name', 'smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass', 'smtp_secure']), [busy, run] = useBusy();
  const test = () => run('test', async () => { if (f.dirty && !(await f.save())) return; const r = await api.post('settings/mail-test'); say(`Sent to ${r.to}. If it does not arrive within a few minutes, look in the spam folder.`, { ms: 8000 }); });
  return <><Section title="How email is sent" text="Invitations, enquiry alerts, invoices and password links.">
    <fieldset class="cards" aria-label="How email is sent">{[['php', 'Through your hosting', 'Works on most hosting without any setup.'], ['smtp', 'Through a mailbox', 'More reliable. Uses the SMTP details of an email account, such as one from Hostinger, Zoho or Google.'], ['off', 'Not at all', 'You pass on invitation links yourself.']].map(([v, a, b]) => <label><input type="radio" name="mail" checked={f.v.mail_driver === v} onChange={() => f.set('mail_driver')(v)} /><span><span><b>{a}</b><small>{b}</small></span></span></label>)}</fieldset>
    {f.v.mail_driver === 'smtp' && <><div class="pair">{f.t('smtp_host', 'Server', { placeholder: 'smtp.hostinger.com', spellcheck: false })}{f.t('smtp_port', 'Port', { type: 'number' })}</div><Segment wide label="Security" value={f.v.smtp_secure} onChange={f.set('smtp_secure')} options={[['ssl', 'SSL, port 465'], ['tls', 'STARTTLS, port 587'], ['none', 'None']]} /><div class="pair">{f.t('smtp_user', 'User name', { hint: 'Usually the full email address.', autocomplete: 'off' })}<Secret f={f} d={d} k="smtp_pass" label="Password" /></div></>}
  </Section>
    {f.v.mail_driver !== 'off' && <Section title="Sender" text="An address on your own domain keeps messages out of spam."><div class="pair">{f.t('mail_from', 'From address', { type: 'email' })}{f.t('mail_name', 'From name', { placeholder: boot.value.site.name })}</div><div><Button icon={iPaperPlaneTilt} busy={busy === 'test'} onClick={test}>Send me a test</Button></div></Section>}<SaveBar f={f} /></>;
}

function Payments({ d }) {
  const f = useSettings(d, ['razorpay_on', 'razorpay_key', 'razorpay_secret', 'razorpay_webhook', 'upi_id', 'upi_name', 'bank', 'grace_days', 'lapse']);
  return <><Section title="UPI" text="Customers scan a code with the exact amount and tell you the reference. You confirm it under Payments."><div class="pair">{f.t('upi_id', 'UPI ID', { placeholder: 'yourname@bank', spellcheck: false, autocapitalize: 'off' })}{f.t('upi_name', 'Name shown to the payer', { placeholder: boot.value.site.name })}</div></Section>
    <Section title="Bank transfer" text="Shown as you type it here.">{f.t('bank', 'Bank details', { area: 4, placeholder: 'Account name\nAccount number\nIFSC\nBank and branch' })}</Section>
    <Section title="Online, renewing itself" text="Cards and UPI autopay through Razorpay. You need a Razorpay account with Subscriptions switched on.">
      <Toggle label="Take payments with Razorpay" on={f.v.razorpay_on} onChange={f.set('razorpay_on')} />
      {f.v.razorpay_on && <><div class="pair">{f.t('razorpay_key', 'Key ID', { placeholder: 'rzp_live_…', spellcheck: false, autocomplete: 'off' })}<Secret f={f} d={d} k="razorpay_secret" label="Key secret" /></div><CopyField label="Webhook address" text={d.data.webhook} hint="In Razorpay: Settings, Webhooks, Add. Choose every event that starts with subscription, and payment.failed." /><Secret f={f} d={d} k="razorpay_webhook" label="Webhook secret" hint="The one you type into Razorpay when you add the webhook. Renewals are not recorded without it." /></>}
    </Section>
    <Section title="When a plan runs out" text="Nothing is ever deleted because of a missed payment.">{f.t('grace_days', 'Days before anything changes', { type: 'number', min: 0, max: 90, hint: 'The customer gets reminders, and their flipbooks stay online.' })}
      <fieldset class="cards" aria-label="After that"><legend class="sr">After that</legend>{[['pause', 'Flipbooks go offline', 'Readers see a short notice until the plan is paid.'], ['brand', 'Flipbooks stay online with your credit', 'Plan features stop, and your name appears on them.']].map(([v, a, b]) => <label><input type="radio" name="lapse" checked={f.v.lapse === v} onChange={() => f.set('lapse')(v)} /><span><span><b>{a}</b><small>{b}</small></span></span></label>)}</fieldset></Section><SaveBar f={f} /></>;
}

function Invoices({ d }) {
  const f = useSettings(d, ['seller_name', 'seller_address', 'seller_state', 'seller_gstin', 'gst_rate', 'gst_inclusive', 'sac', 'invoice_prefix']), gst = f.v.seller_gstin.trim() !== '';
  return <><Section title="Your business" text="Printed on every invoice.">{f.t('seller_name', 'Business name', { placeholder: boot.value.site.name })}{f.t('seller_address', 'Address', { area: 3 })}<div class="pair"><Select label="State" value={f.v.seller_state} onChange={f.set('seller_state')} options={[['', 'Choose'], ...STATES.map((s) => [s, s])]} />{f.t('invoice_prefix', 'Invoice numbers start with', { maxlength: 8, hint: 'Numbering restarts each financial year.' })}</div></Section>
    <Section title="GST" text="Without a GSTIN no tax is charged and customers get a receipt instead of a tax invoice.">{f.t('seller_gstin', 'GSTIN', { spellcheck: false, maxlength: 15 })}
      {gst && <><div class="pair">{f.t('gst_rate', 'Rate, in percent', { type: 'number', min: 0, max: 40, step: 0.5 })}{f.t('sac', 'SAC code')}</div><Toggle label="Plan prices include GST" hint="When off, GST is added on top of the price." on={f.v.gst_inclusive} onChange={f.set('gst_inclusive')} /><p class="soft">Customers in your state are charged CGST and SGST, others IGST. Check the rate and code with your accountant.</p></>}</Section><SaveBar f={f} /></>;
}

/** The look new flipbooks start with, shown on a real one. */
function Flipbooks({ d }) {
  const f = useSettings(d, ['viewer']), books = useLoad('books', () => api.get('books')), b = books.data?.books.find((x) => x.pages > 0 && x.status !== 'draft') || books.data?.books.find((x) => x.pages > 0), full = useLoad('book:' + (b?.uid || 'none'), () => (b ? api.get('books/' + b.uid) : Promise.resolve({}))), [tab, setTab] = useState('design'), s = f.v.viewer, brand = boot.value.account.brand;
  const many = (o) => { const n = JSON.parse(JSON.stringify(s)); for (const [k, v] of Object.entries(o)) n[k] = typeof v === 'object' && v ? { ...n[k], ...v } : v; f.set('viewer')(n); }, set = (path, v) => { const n = JSON.parse(JSON.stringify(s)), ks = path.split('.'), last = ks.pop(); let o = n; for (const k of ks) o = o[k]; o[last] = v; f.set('viewer')(n); };
  return <><div class="defaults"><div class="defaults-panel"><p class="soft">Every new flipbook, yours and your customers’, starts like this. Flipbooks that exist already do not change.</p><Segment wide value={tab} onChange={setTab} options={[['design', 'Look'], ['controls', 'Controls']]} />{tab === 'design' ? <Design s={s} set={set} many={many} tint={b?.tint} accent={brand.accent} /> : <><Controls s={s} set={set} /><Group title="Notes on the pages"><Who s={s} set={set} /></Group></>}</div>
    <div class="defaults-view">{full.data?.uid ? <Preview uid={full.data.uid} state={shown({ ...full.data, settings: s })} /> : <p class="soft">Add a flipbook to see a preview here.</p>}</div></div><SaveBar f={f} /></>;
}

function Staff() {
  const d = useLoad('staff', () => api.get('staff')), [open, setOpen] = useState(false), [made, setMade] = useState(null), f = useForm({ email: '', name: '', platform: 'staff' }), [, run] = useBusy();
  const add = () => f.run(async (v) => { const r = await api.post('staff', v); d.set({ people: r.people }); setOpen(false); setMade({ r, name: v.name || v.email }); f.setV({ email: '', name: '', platform: 'staff' }); });
  return <><Section title="Staff" text="They look after customers, plans and payments with you." actions={<Button icon={iUserPlus} onClick={() => setOpen(true)}>Add someone</Button>}><Loaded of={d}>{({ people }) => <ul class="list">{people.map((p) => <li><span class="list-main"><b>{p.name || p.email}{p.you && ' (you)'}</b><small>{p.email}</small></span><span class="soft small hide-small">{p.waiting ? 'Invited' : p.last ? 'Signed in ' + ago(p.last) : 'Not signed in yet'}</span><Status kind={p.platform === 'owner' ? 'good' : 'none'}>{p.platform === 'owner' ? 'Owner' : 'Staff'}</Status>{!p.you && <Button kind="plain" small icon={iTrash} label={`Remove ${p.name || p.email}`} onClick={async () => { if (await ask({ title: `Remove ${p.name || p.email}?`, text: 'They lose access to your studio and to customers’ workspaces.', yes: 'Remove', bad: true })) run('drop', async () => d.set(await api.del('staff/' + p.uid))); }} />}</li>)}</ul>}</Loaded></Section>
    {open && <Dialog title="Add someone" size="small" onClose={() => setOpen(false)} onSubmit={add} foot={<Button kind="main" type="submit" busy={f.busy}>Invite</Button>}><Text label="Email" type="email" {...f.bind('email')} autofocus /><Text label="Name" {...f.bind('name')} /><fieldset class="cards" aria-label="Role">{[['staff', 'Staff', 'Customers, flipbooks and payments'], ['owner', 'Owner', 'Everything, including the website and these settings']].map(([v, a, b]) => <label><input type="radio" name="platform" checked={f.v.platform === v} onChange={() => f.set('platform')(v)} /><span><span><b>{a}</b><small>{b}</small></span></span></label>)}</fieldset></Dialog>}
    {made && <Invited r={made.r} name={made.name} onClose={() => setMade(null)} />}</>;
}

function System() {
  const d = useLoad('system', () => api.get('system')), [busy, run] = useBusy();
  return <Loaded of={d}>{(x) => <>
    <Section title="This server" text={`Version ${x.version}. PHP ${x.php}, ${x.database}.`}>
      <ul class="list">{x.checks.map((c) => <li><Icon i={c.ok ? iCheckCircle : iWarningCircle} class={c.ok ? 'is-good' : 'is-bad'} /><span class="list-main is-wrap"><b>{c.name}</b><small>{c.text}</small></span></li>)}<li><Icon i={x.outside ? iCheckCircle : iWarningCircle} class={x.outside ? 'is-good' : 'is-bad'} /><span class="list-main is-wrap"><b>Data kept outside the website folder</b><small>{x.outside ? 'A new version of the website never touches your flipbooks.' : `Everything is in ${x.data}. Updating the website may replace that folder, so move it out first.`}</small></span></li></ul>
      <dl class="figures"><div><dt>Flipbooks</dt><dd>{num(x.books)}</dd></div><div><dt>Storage used</dt><dd>{size(x.bytes)}</dd></div>{x.free > 0 && <div><dt>Free on the server</dt><dd>{size(x.free)}</dd></div>}<div><dt>Visits recorded</dt><dd>{num(x.visits)}</dd></div></dl>
    </Section>
    <Section title="Backup" text="The database holds everything except page images and PDFs."><p class="soft">Page images and PDFs are in <span style={{ overflowWrap: 'anywhere' }}>{x.data}</span>. Include that folder in your hosting’s own backups.</p><div><Button icon={iDownloadSimple} busy={busy === 'backup'} onClick={() => run('backup', () => download('system/backup'))}>Download the database</Button></div></Section>
    <Section title="Upkeep"><Toggle label="Sample flipbooks" hint="Three finished catalogues with made-up brands, to show visitors and customers what is possible." on={x.samples} disabled={!!busy || (!x.samples && !x.canSample)} onChange={(on) => run('samples', async () => { d.set(await api.post('system/samples', { on })); forget('books'); forget('customers'); forget('home'); loadBoot(); say(on ? 'Samples added' : 'Samples removed'); })} /><div class="row is-wrap"><Button icon={iArrowsClockwise} busy={busy === 'clear'} onClick={() => run('clear', async () => { d.set(await api.post('system/clear')); say('Done. Page images are copied out again as they are opened.'); })}>Clear copied page images</Button></div></Section>
    <Section title="Problems this month" text="Written down by the server.">{x.log.length ? <div class="log">{x.log.join('\n')}</div> : <p class="soft">None.</p>}</Section>
  </>}</Loaded>;
}

export function Settings({ id = 'general' }) {
  const name = TABS.find(([k]) => k === id)?.[1] || 'General'; useTitle(name);
  const d = useLoad('settings', () => api.get('settings')), Body = { general: General, email: Email, payments: Payments, invoices: Invoices, flipbooks: Flipbooks, staff: Staff, system: System }[id] || General, nav = useRef();
  useEffect(() => { nav.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [id]);
  return <Page title="Settings"><nav class="subnav" aria-label="Settings" ref={nav}>{TABS.map(([k, t]) => <a href={k === 'general' ? '/admin/settings' : '/admin/settings/' + k} aria-current={k === id ? 'page' : undefined}>{t}</a>)}</nav><Loaded of={d}>{() => <Body d={d} key={id} />}</Loaded></Page>;
}
