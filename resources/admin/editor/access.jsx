/** Who may read, when, and what is asked of them. */
import { useState, useEffect, useRef } from 'preact/hooks';
import { boot, has, say, useBusy, go } from '../lib/store.js';
import { bare, fromField, plural, toField, dayTime } from '../lib/format.js';
import { Button, Field, Icon, Menu, Segment, Text, Toggle, cx } from '../ui/kit.jsx';
import { Locked, Words } from '../ui/bits.jsx';
import { Sortable } from '../ui/sortable.jsx';
import { Group } from './design.jsx';
import { iEnvelopeSimple, iGlobeHemisphereWest, iLinkSimple, iLockSimple, iPlus, iX, iDotsSixVertical } from '../../shared/icons.js';

const SEE = [['public', iGlobeHemisphereWest, 'Everyone', 'On your bookshelf, and open to search engines.'], ['unlisted', iLinkSimple, 'Anyone with the link', 'Not on your bookshelf and not in search engines.'], ['password', iLockSimple, 'People with the password', 'One password for everybody you give it to.'], ['invited', iEnvelopeSimple, 'People you choose', 'They open it with a code sent to their email.']];
const KNOWN = { name: ['Name', 'text'], email: ['Email', 'email'], phone: ['Phone', 'tel'], company: ['Company', 'text'], city: ['City', 'text'], message: ['Message', 'textarea'] };
const TYPES = [['text', 'Short answer'], ['textarea', 'Long answer'], ['select', 'Choice'], ['number', 'Number'], ['email', 'Email'], ['tel', 'Phone']];

/** Addresses out of whatever was pasted: a column from a sheet, or names with addresses from an email. */
export function addresses(text) {
  const good = [...new Set((text.match(/[^\s,;<>"'()]*@[^\s,;<>"'()]+/g) || []).map((x) => x.replace(/^mailto:/i, '').replace(/\.+$/, '').toLowerCase()))], fine = (x) => /^([^@\s]+)?@([a-z0-9-]+\.)+[a-z]{2,24}$/.test(x);
  return { people: good.filter(fine), odd: good.filter((x) => !fine(x)) };
}
function People({ b, first, busy, save, cancel }) {
  const was = b.access.people.join('\n'), [text, set] = useState(was), { people, odd } = addresses(text), all = people.filter((x) => x[0] === '@').length, one = people.length - all;
  const box = useRef();
  // The answer to a save tidies the list, but never while somebody is typing in it.
  useEffect(() => { if (document.activeElement?.tagName !== 'TEXTAREA' || !box.current?.contains(document.activeElement)) set(was); }, [was]);
  const count = [one && plural(one, 'person', 'people'), all && `everybody at ${all === 1 ? people.find((x) => x[0] === '@').slice(1) : plural(all, 'company', 'companies')}`].filter(Boolean).join(' and ');
  const done = () => { if (people.length && people.join('\n') !== was) save(people); else if (!odd.length) set(was); };
  return <form class="stack is-tight" ref={box} onSubmit={(e) => { e.preventDefault(); if (people.length) save(people); }}>
    <Text label="Email addresses" area={Math.min(12, Math.max(4, text.split('\n').length + 1))} value={text} onInput={set} onDone={first ? null : done} placeholder={'meera@brand.com\n@brand.com'} spellcheck={false} autocapitalize="off" autocomplete="off" readOnly={busy}
      error={odd.length ? `Not an email address: ${odd.slice(0, 3).join(', ')}` : null} hint={count ? `${count[0].toUpperCase() + count.slice(1)} can open it.` : 'One on each line, or paste a list. @brand.com lets in everybody with an address there.'} />
    {first && <div class="row"><Button small kind="main" type="submit" disabled={!people.length} busy={busy}>Let only them in</Button><Button small kind="plain" onClick={cancel}>Cancel</Button></div>}
  </form>;
}

function See({ bk, b }) {
  const [want, setWant] = useState(null), [pass, setPass] = useState(''), [busy, run] = useBusy(), [bad, setBad] = useState(null), is = b.visibility === 'password' && b.access.by === 'email' ? 'invited' : b.visibility, now = want === 'change' ? 'password' : want || is, open = now === 'password' && (!b.has_password || want);
  const lock = (by, more) => ({ visibility: 'password', access: { ...b.access, by }, ...more });
  const pick = (v) => {
    if (v === is && !want) return undefined;
    if (['password', 'invited'].includes(v)) {
      if (!has('password')) return say('Protected flipbooks are part of a larger plan.', { action: { text: 'See plans', run: () => go('/admin/billing') } });
      if (v === 'password' ? !b.has_password : !b.access.people.length) return setWant(v);
    }
    setWant(null); return run('see', () => bk.now(v === 'invited' ? lock('email') : v === 'password' ? lock('password') : { visibility: v }));
  };
  const store = () => run('pass', async () => { try { await bk.now(lock('password', { password: pass })); setWant(null); setPass(''); say('Password set. Links to page images from before no longer work.'); } catch (e) { if (e.field === 'password') setBad(e.message); else throw e; } });
  const invite = (people) => run('people', async () => { await bk.now({ visibility: 'password', access: { ...b.access, by: 'email', people } }); setWant(null); say(is === 'invited' ? 'List saved' : 'Only the people on your list can open it now.'); });
  return <>
    <fieldset class="cards" aria-label="Who can read it">{SEE.map(([v, i, t, s]) => <label><input type="radio" name="see" checked={now === v} onChange={() => pick(v)} disabled={!!busy} /><span><Icon i={i} /><span><b>{t}{['password', 'invited'].includes(v) && !has('password') && <Icon i={iLockSimple} />}</b><small>{s}</small></span></span></label>)}</fieldset>
    {now === 'password' && (open ? <form class="stack is-tight" onSubmit={(e) => { e.preventDefault(); if (pass) store(); }}><Text label={b.has_password ? 'New password' : 'Password for readers'} value={pass} onInput={(v) => { setPass(v); setBad(null); }} error={bad} autocomplete="off" spellcheck={false} hint="Shown here only while you type it, so note it down." /><div class="row"><Button small kind="main" type="submit" disabled={!pass} busy={busy === 'pass'}>Set password</Button><Button small kind="plain" onClick={() => { setWant(null); setPass(''); }}>Cancel</Button></div></form> : <div class="row"><span>A password is set.</span><Button small onClick={() => setWant('change')}>Change it</Button></div>)}
    {now === 'invited' && <People b={b} first={is !== 'invited'} busy={busy === 'people'} save={invite} cancel={() => setWant(null)} />}
    {['password', 'invited'].includes(now) && now === is && <Text label="Hint for readers" value={b.hint} onInput={(v) => bk.set({ hint: v })} placeholder={now === 'invited' ? 'Not on the list? Write to your sales contact' : 'Ask your sales contact for the password'} />}
    {now === 'public' && <Toggle label="Show on your bookshelf" hint={`At ${bare(boot.value.account.url)}`} on={b.listed} onChange={(v) => bk.set({ listed: v })} />}
  </>;
}

function Dates({ bk, b }) {
  const at = (k) => (v) => bk.set({ [k]: fromField(v) }), late = b.publish_at && b.expires_at && b.expires_at <= b.publish_at;
  return <>
    <div class="when"><Text label="Goes online" type="datetime-local" value={toField(b.publish_at)} onInput={at('publish_at')} />{b.publish_at && <Button small kind="plain" icon={iX} label="No start date" onClick={() => bk.set({ publish_at: null })} />}</div>
    <div class="when"><Text label="Goes offline" type="datetime-local" value={toField(b.expires_at)} onInput={at('expires_at')} error={late ? 'This is before it goes online.' : null} />{b.expires_at && <Button small kind="plain" icon={iX} label="No end date" onClick={() => bk.set({ expires_at: null })} />}</div>
    <p class="hint">{b.publish_at || b.expires_at ? (b.live ? `${b.publish_at ? `Online from ${dayTime(b.publish_at)}` : 'Online now'}${b.expires_at ? `, until ${dayTime(b.expires_at)}` : ''}.` : 'It also has to be published for these dates to count.') : 'Leave empty to have it online as long as it is published. Useful for offers and seasonal price lists.'}</p>
  </>;
}

function Ask({ bk, b }) {
  const g = b.gate, set = (o) => bk.set({ gate: { ...g, ...o } }), f = (i, o) => set({ fields: g.fields.map((x, k) => (k === i ? { ...x, ...o } : x)) }), left = Object.entries(KNOWN).filter(([k]) => !g.fields.some((x) => x.key === k));
  const add = (k, type, label = '') => set({ fields: [...g.fields, { key: k, type, label, required: false, ...(type === 'select' ? { options: ['', ''] } : {}) }] }), own = () => { let n = 1; while (g.fields.some((x) => x.key === 'q' + n)) n++; return 'q' + n; };
  return <>
    <Locked feature="leads">Asking readers for their details is part of a larger plan.</Locked>
    <Toggle label="Ask readers for their details" hint="Answers arrive under Enquiries and by email." on={g.enabled} disabled={!has('leads')} onChange={(v) => set({ enabled: v })} />
    {g.enabled && <>
      <Segment wide label="When" value={g.when} onChange={(v) => set({ when: v })} options={[['start', 'At the start'], ['page', 'After some pages'], ['download', 'To download']]} />
      {g.when === 'page' && <Text label="Before page" type="number" min="2" max={Math.max(2, b.pages)} value={g.page} onInput={(v) => v !== '' && set({ page: Math.max(2, +v) })} hint="Readers see the pages before it freely. That works better than asking at the door." />}
      <div class="field"><label>What you ask</label><Sortable class="list is-tight" items={g.fields} id={(x) => x.key} grip onChange={(l) => set({ fields: l })}>{(x, i) => <><span class="grip" data-grip><Icon i={iDotsSixVertical} /></span><span class="ask"><input type="text" class="bare" aria-label={`Question ${i + 1}`} placeholder={KNOWN[x.key]?.[0] || 'Your question'} value={x.label} onInput={(e) => f(i, { label: e.currentTarget.value })} />{x.type === 'select' && <textarea class="bare" rows={Math.max(2, (x.options || []).length)} aria-label="Choices, one on each line" placeholder={'One choice on each line'} value={(x.options || []).join('\n')} onInput={(e) => f(i, { options: e.currentTarget.value.split('\n') })} />}</span><label class="must"><input type="checkbox" checked={x.required} onChange={(e) => f(i, { required: e.currentTarget.checked })} />Required</label><Button small kind="plain" icon={iX} label="Remove" disabled={g.fields.length < 2} onClick={() => set({ fields: g.fields.filter((_, k) => k !== i) })} /></>}</Sortable>
        {g.fields.length < 8 && <div><Menu small kind="quiet" icon={iPlus} label="Add a question" items={[...left.map(([k, [t, type]]) => ({ text: t, icon: iPlus, run: () => add(k, type) })), '-', { text: 'Own question', icon: iPlus, run: () => add(own(), 'text') }, { text: 'A choice', icon: iPlus, run: () => add(own(), 'select') }]}>Add</Menu></div>}</div>
      <Text label="Headline" value={g.title} onInput={(v) => set({ title: v })} placeholder="Read on" /><Text label="Text" area={2} value={g.text} onInput={(v) => set({ text: v })} />
      <div class="pair"><Text label="Button" value={g.button} onInput={(v) => set({ button: v })} placeholder="Continue" /></div>
      <Text label="Consent line" area={2} value={g.consent} onInput={(v) => set({ consent: v })} placeholder="I agree to be contacted about this catalogue." hint="Readers tick this before they send. Leave empty for none." />
      {g.when !== 'download' && <Toggle label="Readers can skip it" on={g.skippable} onChange={(v) => set({ skippable: v })} />}
    </>}
  </>;
}

export function Access({ bk, b }) {
  return <><Group title="Who can read it"><See bk={bk} b={b} /></Group><Group title="Reader form" open={b.gate.enabled}><Ask bk={bk} b={b} /></Group><Group title="Dates" open={!!(b.publish_at || b.expires_at)}><Dates bk={bk} b={b} /></Group>
    <Group title="Websites that may embed it" open={b.access.domains.length > 0}>{has('embed') ? <Field label="Only on these" hint="Leave empty to allow every website.">{(a) => <Words {...a} value={b.access.domains} placeholder="yourbrand.com" onChange={(l) => bk.set({ access: { ...b.access, domains: l.map(bare).map((x) => x.split('/')[0]) } })} />}</Field> : <Locked feature="embed" />}</Group></>;
}
