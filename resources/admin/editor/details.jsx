/** Words about it, for search engines and for the reader's language. */
import { boot, has, go, say, forget, loadBoot } from '../lib/store.js';
import { api } from '../lib/api.js';
import { bare, dayTime, num, size } from '../lib/format.js';
import { Button, Select, Text, Toggle, ask } from '../ui/kit.jsx';
import { Locked } from '../ui/bits.jsx';
import { Group } from './design.jsx';
import { iTrash } from '../../shared/icons.js';

export function Details({ bk, b }) {
  const s = b.seo, set = (k) => (v) => bk.set({ seo: { ...s, [k]: v } }), bad = bk.bad.value, locked = !has('seo'), title = s.title || b.title, about = s.description || b.intro || `${b.title} from ${boot.value.account.name}, ${b.pages} pages.`;
  const drop = async () => { if (!(await ask({ title: `Delete “${b.title}”?`, text: 'Its pages, link, products and reports are removed for good. Links and embeds on other websites stop working.', yes: 'Delete', bad: true }))) return; try { bk.todo = {}; await api.del('books/' + b.uid); forget('books'); forget('home'); loadBoot(); say('Deleted'); go('/admin/books'); } catch (e) { say(e); } };
  return <>
    <Group title="About"><Text label="Introduction" area={4} value={b.intro} onInput={(v) => bk.set({ intro: v })} hint="Read by search engines and screen readers, and shown when the link is shared." />
      <Select label="Language of the controls" value={b.lang} onChange={(v) => bk.set({ lang: v })} options={boot.value.languages.map((l) => [l.id, l.name])} hint="Buttons and messages around the pages. The pages themselves stay as they are." /></Group>
    <Group title="In search results"><Locked feature="seo">Your own title and description for search engines are part of a larger plan.</Locked>
      <div class="found" aria-hidden="true"><small>{bare(b.url).split('/').join(' › ')}</small><b>{title}</b><p>{about.slice(0, 160)}</p></div>
      <Text label="Title" value={s.title} maxlength={120} onInput={set('title')} placeholder={b.title} disabled={locked} hint={`${(s.title || b.title).length} characters. Around 60 are shown.`} />
      <Text label="Description" area={3} value={s.description} maxlength={300} onInput={set('description')} disabled={locked} hint={`${(s.description || '').length} characters. Around 155 are shown.`} />
      <Toggle label="Let search engines list it" on={s.index && b.visibility === 'public'} disabled={b.visibility !== 'public'} hint={b.visibility !== 'public' ? 'Only for flipbooks that everyone can read.' : null} onChange={set('index')} /></Group>
    <Group title="Measuring" open={!!(s.ga4 || s.pixel)}><p class="soft small">Only if this flipbook needs its own. Otherwise the ones under Brand are used.</p><div class="pair"><Text label="Google Analytics ID" value={s.ga4} onInput={set('ga4')} placeholder="G-XXXXXXX" disabled={locked} error={bad.ga4} /><Text label="Meta Pixel ID" value={s.pixel} onInput={set('pixel')} disabled={locked} error={bad.pixel} /></div></Group>
    <Group title="File"><dl class="facts"><dt>Pages</dt><dd>{num(b.pages)}</dd>{b.trim && <><dt>Page size</dt><dd>{b.trim[0]} × {b.trim[1]} mm</dd></>}<dt>Storage</dt><dd>{size(b.bytes)}</dd><dt>Added</dt><dd>{dayTime(b.created_at)}</dd><dt>Changed</dt><dd>{dayTime(b.updated_at)}</dd></dl><div><Button icon={iTrash} onClick={drop}>Delete flipbook</Button></div></Group>
  </>;
}
