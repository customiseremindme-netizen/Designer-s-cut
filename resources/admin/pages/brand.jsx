import { useState, useEffect } from 'preact/hooks';
import { api } from '../lib/api.js';
import { boot, useTitle, can, has, say, setAccount, setGuard, useBusy, atHome } from '../lib/store.js';
import { bare } from '../lib/format.js';
import { Button, Color, Copy, Icon, Page, Section, Text, Toggle, useForm, ask, cx } from '../ui/kit.jsx';
import { Picture } from '../ui/picture.jsx';
import { Locked } from '../ui/bits.jsx';
import { iArrowSquareOut, iCheckCircle, iArrowsClockwise, iWarningCircle, iGlobeHemisphereWest } from '../../shared/icons.js';

/** Which record to add, in the words domain companies use. */
function Domain({ account }) {
  const [v, set] = useState(account.domain || ''), [bad, setBad] = useState(null), [busy, run] = useBusy(), [state, setState] = useState(null);
  const host = account.domain, name = host ? host.split('.').slice(0, -2).join('.') || '@' : '';
  const save = (to) => run('save', async () => { setBad(null); try { setAccount(await api.patch('account', { domain: to })); set(to); setState(null); if (to) check(); } catch (e) { if (e.field) setBad(e.message); else throw e; } });
  const check = async () => { try { const r = await api.post('account/domain'); setState(r); if (r.connected && !boot.value.account.domain_ok) setAccount(await api.get('account')); } catch (e) { say(e); } };
  useEffect(() => { if (host) check(); }, []);
  if (!has('domain')) return <Locked feature="domain">Your own domain, such as catalogue.yourbrand.com, is part of a larger plan.</Locked>;
  return <div class="stack is-tight">
    <Text label="Your own domain" placeholder="catalogue.yourbrand.com" value={v} onInput={(x) => { set(x); setBad(null); }} error={bad} spellcheck={false} autocapitalize="off" hint={host ? null : 'A subdomain works best. Your website stays where it is.'} />
    <div class="row"><Button small kind="main" busy={busy === 'save'} disabled={v.trim() === (host || '')} onClick={() => save(v.trim())}>{host ? 'Change domain' : 'Use this domain'}</Button>{host && <Button small kind="plain" onClick={async () => { if (await ask({ title: `Stop using ${host}?`, text: 'Links with that domain stop working. Your other link keeps working.', yes: 'Stop using it', bad: true })) save(''); }}>Remove</Button>}</div>
    {host && (account.domain_ok || state?.connected ? <div class="notice is-good"><Icon i={iCheckCircle} /><div><b>{host} is connected.</b> Your bookshelf and every flipbook now open there.</div></div> : <div class="notice"><Icon i={iGlobeHemisphereWest} /><div><b>{state?.points ? 'The domain points here. One step is left.' : 'Add this record where you manage your domain'}</b>
      {!state?.points && <dl class="facts" style={{ margin: '10px 0' }}><dt>Type</dt><dd>CNAME</dd><dt>Name</dt><dd>{name}</dd><dt>Value</dt><dd>{state?.target || bare(boot.value.site.url)} <Copy small kind="plain" text={state?.target || bare(boot.value.site.url)} /></dd>{state?.ip && name === '@' && <><dt>Or type A</dt><dd>{state.ip}</dd></>}</dl>}
      <p>{state?.points ? `The hosting has to accept ${host} with a security certificate. ${atHome.value ? 'Add it as a parked domain in your hosting panel, then open the address once.' : 'We do that on our side, usually within a working day.'}` : 'It can take a few hours to spread. Then we add the security certificate and it goes live.'}</p><div class="acts"><Button small icon={iArrowsClockwise} onClick={() => run('check', check)} busy={busy === 'check'}>Check again</Button></div></div></div>)}
  </div>;
}

export function Brand() {
  useTitle('Brand');
  const { account } = boot.value, start = () => ({ name: account.name, handle: account.handle, ...account.brand }), f = useForm(start()), b = f.v, off = !can('admin'), dirty = JSON.stringify(f.v) !== JSON.stringify(start());
  useEffect(() => { setGuard(dirty ? () => confirm('Leave without saving your changes?') : null); return () => setGuard(null); }, [dirty]);
  useEffect(() => { const el = location.hash && document.getElementById(location.hash.slice(1)); if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth' }), 60); }, []);
  const save = () => f.run(async ({ name, handle, ...brand }) => { const a = await api.patch('account', { name, handle, brand }); setAccount(a); f.setV({ name: a.name, handle: a.handle, ...a.brand }); say('Saved'); });
  const site = bare(boot.value.site.url), t = (k, label, p = {}) => <Text label={label} disabled={off} {...f.bind(k)} {...p} />;
  return <Page title="Brand" sub="What readers see on your flipbooks, your bookshelf and your embeds." actions={<Button icon={iArrowSquareOut} href={account.url} target="_blank">Your bookshelf</Button>}>
    <Section title="Name and logo" text="The logo appears in the corner of every flipbook and at the top of your bookshelf.">
      {t('name', 'Brand name')}
      <Picture label="Logo" value={b.logo} onChange={f.set('logo')} hint="PNG with a clear background works best." long={900} />
      <div class="pair"><Color label="Brand colour" value={b.accent} onChange={f.set('accent')} /><Color label="Bookshelf background" value={b.tint} onChange={f.set('tint')} near={['#e4e7e3', '#f6f7f5', '#efe9df', '#dfe6ee', '#10201b', b.accent]} /></div>
      {t('about', 'About', { area: 3, hint: 'A line or two under your name on the bookshelf page.' })}
    </Section>
    <Section title="Your link" text="Where your bookshelf and flipbooks live. Old links keep working after a change.">
      {t('handle', 'Link name', { before: `${site}/`, spellcheck: false, autocapitalize: 'off' })}
      {can('admin') && <Domain account={account} />}
    </Section>
    <Section id="contact" title="Contact details" text="Readers use these from inside a flipbook. Leave out what you don’t use.">
      <div class="pair">{t('whatsapp', 'WhatsApp number', { type: 'tel', placeholder: '+91 98765 43210', hint: 'Product enquiries open a chat with this number.' })}{t('phone', 'Phone', { type: 'tel' })}</div>
      <div class="pair">{t('email', 'Email', { type: 'email' })}{t('website', 'Website', { type: 'url', placeholder: 'https://' })}</div>
      {t('address', 'Address')}
      <div class="pair">{t('instagram', 'Instagram', { placeholder: 'https://instagram.com/…' })}{t('facebook', 'Facebook', { placeholder: 'https://facebook.com/…' })}</div>
      <div class="pair">{t('linkedin', 'LinkedIn', { placeholder: 'https://linkedin.com/…' })}{t('youtube', 'YouTube', { placeholder: 'https://youtube.com/…' })}</div>
    </Section>
    <Section title="Where enquiries go" text="Every enquiry is kept here. You can also have it sent on.">
      <Locked feature="leads">Reader forms and enquiry emails are part of a larger plan.</Locked>
      {t('notify', 'Send enquiries to', { type: 'email', hint: boot.value.site.mail ? 'An email for each enquiry. Leave empty to only see them here.' : 'Email is not set up on this site yet, so enquiries are only shown here for now.' })}
      {t('hook', 'Webhook address', { placeholder: 'https://hook.example.com/…', hint: 'For Make, Zapier or your CRM. Each enquiry is posted there as JSON.' })}
    </Section>
    <Section title="Measuring and showing" text="Your own tracking, and whether your flipbooks can be found from our website.">
      <Locked feature="seo">Google Analytics and Meta Pixel are part of a larger plan.</Locked>
      <div class="pair">{t('ga4', 'Google Analytics ID', { placeholder: 'G-XXXXXXX', disabled: off || !has('seo') })}{t('pixel', 'Meta Pixel ID', { disabled: off || !has('seo') })}</div>
      <Toggle label="Show in the public library" hint={`Your public flipbooks may appear on ${boot.value.site.name}’s library page.`} on={b.listed} disabled={off} onChange={f.set('listed')} />
    </Section>
    {dirty && !off && <div class="savebar"><span>Changes not saved</span><div class="row"><Button onClick={() => f.setV(start())}>Undo</Button><Button kind="main" busy={f.busy} onClick={save}>Save</Button></div></div>}
  </Page>;
}
