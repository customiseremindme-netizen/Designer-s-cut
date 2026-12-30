/** The public website: words, pictures, who may sign up. */
import { useEffect } from 'preact/hooks';
import { api } from '../lib/api.js';
import { boot, loadBoot, useLoad, useTitle, say, setGuard } from '../lib/store.js';
import { Button, Color, Loaded, Page, Section, Text, Toggle, useForm } from '../ui/kit.jsx';
import { Picture } from '../ui/picture.jsx';
import { inkOn } from '../../shared/color.js';
import { iArrowSquareOut } from '../../shared/icons.js';

const KEYS = ['name', 'tagline', 'logo', 'accent', 'contact_email', 'contact_phone', 'contact_whatsapp', 'signup', 'show_pricing', 'show_library', 'index_site', 'credit_text', 'home_books', 'home_parts', 'terms', 'privacy', 'ga4', 'pixel'];
const PARTS = [['zoom', 'Zoom', 'A page under a magnifier.'], ['shop', 'Products', 'A product with its price. Needs a flipbook with products among those shown.'], ['report', 'Reports', 'Reading time per page, as an example.'], ['notes', 'Notes', 'A correction drawn on a page.'], ['name', 'Links and domains', 'The three kinds of address.']];
const SIGNUP = [['open', 'Anyone, straight away', 'New customers start their trial as soon as they sign up.'], ['approval', 'Anyone, after you say yes', 'You see each new account first and let it in with one click.'], ['closed', 'Nobody', 'You add customers yourself.']];

/** The panel wears the website's colour. */
export const wear = (accent) => { const s = document.documentElement.style; s.setProperty('--accent', accent); s.setProperty('--accent-ink', inkOn(accent)); };

function Form({ d, onSaved }) {
  const from = (x) => ({ ...Object.fromEntries(KEYS.map((k) => [k, x.settings[k]])), content: { ...x.settings.content } }), f = useForm(from(d)), v = f.v, first = d.defaults.content, dirty = JSON.stringify(v) !== JSON.stringify(from(d));
  useEffect(() => { setGuard(dirty ? () => confirm('Leave without saving your changes?') : null); return () => setGuard(null); }, [dirty]);
  const save = () => f.run(async (x) => {
    // Words left as they came keep following the defaults.
    const content = Object.fromEntries(Object.entries(x.content).map(([k, t]) => [k, t === first[k] ? '' : t])), r = await api.patch('settings', { ...x, content });
    onSaved(r); f.setV(from(r)); wear(r.settings.accent); loadBoot(); say('Saved. The website is up to date.');
  });
  const words = (k, label, p = {}) => <Text label={label} value={v.content[k]} onInput={(t) => f.set('content')({ ...v.content, [k]: t })} placeholder={first[k]} {...p} />, t = (k, label, p = {}) => <Text label={label} {...f.bind(k)} {...p} />;
  const part = (k) => f.set('home_parts')(PARTS.map(([x]) => x).filter((x) => (x === k) !== v.home_parts.includes(x)));
  const pick = (u) => f.set('home_books')(v.home_books.includes(u) ? v.home_books.filter((x) => x !== u) : v.home_books.length < 4 ? [...v.home_books, u] : (say('Four fit on the home page. Take one off first.'), v.home_books));
  return <>
    <Section title="Name and look" text="Also used in emails, invoices and this panel.">
      {t('name', 'Name of the website')}{t('tagline', 'One line about it', { hint: 'Shown in search results and browser tabs.' })}
      <Picture label="Logo" value={v.logo} onChange={f.set('logo')} long={900} hint="Leave empty to show the name with the built-in mark." />
      <Color label="Colour" value={v.accent} onChange={f.set('accent')} near={['#0f4d3f', '#1f3b73', '#7a1f3d', '#a4471c', '#2b2b2b']} />
    </Section>
    <Section title="Home page" text="Emptying a field brings the original words back.">
      {words('hero_title', 'Headline', { area: 2 })}{words('hero_text', 'Text below it', { area: 3 })}
      <div class="pair">{words('hero_cta', 'Main button')}{words('hero_second', 'Link to the library')}</div>
      <div class="field"><label>Flipbooks to show</label>{d.demos.length ? <div class="demo-pick">{d.demos.map((b) => <button type="button" aria-pressed={v.home_books.includes(b.uid)} onClick={() => pick(b.uid)} title={`${b.title}, ${b.by}`}><img src={b.thumb} alt="" loading="lazy" /><span class="cut" style={{ maxWidth: '100%' }}>{b.title}</span></button>)}</div> : <p class="soft">Public flipbooks from you, and from customers who allow it, can be shown here.</p>}<p class="hint">Up to four, in the order you pick them. With none picked, the newest are shown.</p></div>
      <div class="pair">{words('send_title', 'Done-for-you headline', { area: 2 })}{words('send_text', 'Done-for-you text', { area: 3 })}</div>
    </Section>
    <Section title="What it can do" text="Parts of the home page, below the flipbook. Switch off what you don’t need.">
      {v.home_parts.length > 0 && words('parts_title', 'Headline above them', { area: 2 })}
      {PARTS.map(([k, label, about]) => <><Toggle label={label} hint={about} on={v.home_parts.includes(k)} onChange={() => part(k)} />{v.home_parts.includes(k) && <div class="pair">{words(k + '_title', 'Headline', { area: 2 })}{words(k + '_text', 'Text', { area: 3 })}</div>}</>)}
    </Section>
    <Section title="New customers" text="Who can open an account on the website.">
      <fieldset class="cards" aria-label="Who can sign up">{SIGNUP.map(([k, a, b]) => <label><input type="radio" name="signup" checked={v.signup === k} onChange={() => f.set('signup')(k)} /><span><span><b>{a}</b><small>{b}</small></span></span></label>)}</fieldset>
      {v.signup !== 'closed' && <>{words('signup_title', 'Headline of the sign-up page')}{words('signup_text', 'Text below it')}</>}
      {v.signup === 'approval' && words('pending_text', 'Shown after signing up', { area: 2 })}
    </Section>
    <Section title="Pages" text="Which pages visitors can open.">
      <Toggle label="Pricing" hint="Your plans with their prices." on={v.show_pricing} onChange={f.set('show_pricing')} />{v.show_pricing && <div class="pair">{words('pricing_title', 'Headline')}{words('pricing_text', 'Text below it', { area: 2 })}</div>}
      <Toggle label="Library" hint="Public flipbooks from you and from customers who allow it." on={v.show_library} onChange={f.set('show_library')} />{v.show_library && <div class="pair">{words('library_title', 'Headline')}{words('library_text', 'Text below it', { area: 2 })}</div>}
      <Toggle label="Let search engines list the website" on={v.index_site} onChange={f.set('index_site')} />
    </Section>
    <Section title="Contact" text="Shown at the bottom of every page and where visitors ask for help. Leave out what you don’t want public.">
      <div class="pair">{t('contact_whatsapp', 'WhatsApp number', { type: 'tel', placeholder: '+91 98765 43210' })}{t('contact_phone', 'Phone', { type: 'tel' })}</div>
      {t('contact_email', 'Email', { type: 'email' })}{words('footer_text', 'Line in the footer', { placeholder: 'For example your address' })}
    </Section>
    <Section title="Small print" text="The credit appears on flipbooks of plans that include your brand.">
      {t('credit_text', 'Credit', { placeholder: `Made with ${v.name}` })}
      {t('terms', 'Terms', { area: 8, hint: 'Start a line with # for a heading. The page is only linked when this has text.' })}{t('privacy', 'Privacy', { area: 8 })}
    </Section>
    <Section title="Measuring" text="For this website only. Customers use their own under Brand."><div class="pair">{t('ga4', 'Google Analytics ID', { placeholder: 'G-XXXXXXX' })}{t('pixel', 'Meta Pixel ID')}</div></Section>
    {dirty && <div class="savebar"><span>Changes not saved</span><div class="row"><Button onClick={() => f.setV(from(d))}>Undo</Button><Button kind="main" busy={f.busy} onClick={save}>Save</Button></div></div>}
  </>;
}

export function Website() {
  useTitle('Website');
  const d = useLoad('settings', () => api.get('settings'));
  return <Page title="Website" sub={`What visitors see at ${boot.value.site.url.replace(/^https?:\/\//, '')}.`} actions={<Button icon={iArrowSquareOut} href="/" target="_blank">Open the website</Button>}><Loaded of={d}>{(x) => <Form d={x} onSaved={d.set} />}</Loaded></Page>;
}
