import { api } from '../lib/api.js';
import { boot, useTitle, say, loadBoot } from '../lib/store.js';
import { Button, Page, Section, Text, useForm } from '../ui/kit.jsx';

export function Me() {
  useTitle('Your details');
  const { user } = boot.value, a = useForm({ name: user.name, email: user.email, current: '' }), p = useForm({ password: '', current: '' }), moved = a.v.email.trim() !== user.email;
  const save = () => a.run(async (v) => { await api.patch('me', v); await loadBoot(); a.setV((o) => ({ ...o, current: '' })); say('Saved'); });
  const pass = () => p.run(async (v) => { if (v.password.length < 10) return p.setBad({ password: 'Use at least 10 characters.' }); await api.patch('me', v); p.setV({ password: '', current: '' }); say('Password changed'); return null; });
  return <Page title="Your details">
    <Section title="Name and email" text="Your email is also how you sign in."><Text label="Name" {...a.bind('name')} autocomplete="name" /><Text label="Email" type="email" {...a.bind('email')} autocomplete="email" />{moved && <Text label="Current password" type="password" {...a.bind('current')} hint="Needed to change your email." autocomplete="current-password" />}<div><Button kind="main" busy={a.busy} onClick={save}>Save</Button></div></Section>
    <Section title="Password" text="Changing it signs you out on other devices."><Text label="Current password" type="password" {...p.bind('current')} autocomplete="current-password" /><Text label="New password" type="password" {...p.bind('password')} hint="At least 10 characters. A few unrelated words work well." autocomplete="new-password" /><div><Button kind="main" busy={p.busy} disabled={!p.v.password || !p.v.current} onClick={pass}>Change password</Button></div></Section>
  </Page>;
}
