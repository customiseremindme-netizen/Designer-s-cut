import { useState } from 'preact/hooks';
import { api } from '../lib/api.js';
import { boot, useLoad, useTitle, say, useBusy } from '../lib/store.js';
import { ago, plural } from '../lib/format.js';
import { Button, CopyField, Dialog, Empty, Icon, Loaded, Menu, Page, Status, Text, useForm, ask } from '../ui/kit.jsx';
import { iUserPlus, iLinkSimple, iTrash, iCaretDown } from '../../shared/icons.js';

export const ROLES = [['admin', 'Admin', 'Everything, including the brand, team and plan'], ['editor', 'Editor', 'Adds and edits flipbooks, answers enquiries'], ['viewer', 'Viewer', 'Sees flipbooks, enquiries and reports']];
export const Roles = ({ value, onChange, list = ROLES }) => <fieldset class="cards" aria-label="Role">{list.map(([v, t, s]) => <label><input type="radio" name="role" checked={value === v} onChange={() => onChange(v)} /><span><span><b>{t}</b><small>{s}</small></span></span></label>)}</fieldset>;

/** After an invitation: the link, in case the email does not arrive. */
export function Invited({ r, name, onClose }) {
  return <Dialog title={r.link ? 'Send them this link' : 'Added'} size="small" onClose={onClose} foot={<Button kind="main" onClick={onClose}>Done</Button>}>{r.link ? <><p>{r.sent ? `We also emailed it to ${name}.` : `Email is not set up yet, so send it to ${name} yourself, for example on WhatsApp.`} They choose a password and are in.</p><CopyField label="Invitation link" text={r.link} hint="Works for 7 days." /></> : <p>{r.waiting ? r.sent ? `${name} was invited before and has not chosen a password yet. We emailed them a new link.` : `${name} was invited before and has not chosen a password yet. They can do that with “Forgot password” on the sign-in page.` : `${name} already has an account here and can open this workspace with their usual password.`}</p>}</Dialog>;
}

export function Team() {
  useTitle('Team');
  const d = useLoad('team', () => api.get('team')), [open, setOpen] = useState(false), [link, setLink] = useState(null), f = useForm({ email: '', name: '', role: 'editor' }), [, run] = useBusy(), { limits, usage } = boot.value.account, full = limits.members !== null && usage.members >= limits.members;
  const add = () => f.run(async (v) => { const r = await api.post('team', v); d.set({ people: r.people }); setOpen(false); setLink({ r, name: v.name || v.email }); f.setV({ email: '', name: '', role: 'editor' }); });
  const role = (p, to) => run('role', async () => { d.set(await api.patch('team/' + p.uid, { role: to })); say('Role changed'); });
  const drop = async (p) => { if (await ask({ title: `Remove ${p.name || p.email}?`, text: 'They can no longer open this workspace. Their flipbooks stay.', yes: 'Remove', bad: true })) run('drop', async () => d.set(await api.del('team/' + p.uid))); };
  return <Page title="Team" sub={limits.members === null ? 'People who can work in this workspace.' : `${usage.members} of ${plural(limits.members, 'person', 'people')} on this plan.`} actions={<Button kind="main" icon={iUserPlus} disabled={full} onClick={() => setOpen(true)}>Invite someone</Button>}>
    {full && <div class="locked"><p>All seats of this plan are taken.</p><Button small href="/admin/billing">See plans</Button></div>}
    <Loaded of={d}>{(x) => (!x.people.length ? <Empty title="Nobody here yet" action={!full && <Button kind="main" icon={iUserPlus} onClick={() => setOpen(true)}>Invite someone</Button>}>You can open this workspace because you run the website. Invite the customer’s own people, and they sign in here with their own email.</Empty> : <ul class="list">{x.people.map((p) => <li><span class="list-main"><b>{p.name || p.email}{p.you && ' (you)'}</b><small>{p.email}</small></span><span class="hide-small">{p.waiting ? <Status kind="warn">Invited</Status> : <span class="soft small">{p.last ? 'Signed in ' + ago(p.last) : 'Not signed in yet'}</span>}</span><span class="select is-slim"><select aria-label={`Role of ${p.name || p.email}`} value={p.role} disabled={p.you} onChange={(e) => role(p, e.currentTarget.value)}>{ROLES.map(([v, t]) => <option value={v}>{t}</option>)}</select><Icon i={iCaretDown} /></span><Menu small label={`More for ${p.name || p.email}`} items={[p.waiting && { text: 'Get the invitation link', icon: iLinkSimple, run: () => run('link', async () => { const r = await api.post(`team/${p.uid}/link`); setLink({ r: { ...r, sent: false }, name: p.name || p.email, again: true }); }) }, !p.you && { text: 'Remove', icon: iTrash, bad: true, run: () => drop(p) }]} /></li>)}</ul>)}</Loaded>
    {open && <Dialog title="Invite someone" onClose={() => setOpen(false)} onSubmit={add} foot={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button kind="main" type="submit" busy={f.busy}>Invite</Button></>}><Text label="Email" type="email" {...f.bind('email')} autofocus /><Text label="Name" {...f.bind('name')} /><Roles value={f.v.role} onChange={f.set('role')} /></Dialog>}
    {link && <Invited r={link.r} name={link.name} onClose={() => setLink(null)} />}
  </Page>;
}
