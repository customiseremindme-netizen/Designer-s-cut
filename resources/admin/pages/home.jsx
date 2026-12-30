import { useEffect, useRef } from 'preact/hooks';
import { api } from '../lib/api.js';
import { boot, useLoad, useTitle, can, atHome, staff, go } from '../lib/store.js';
import { ago, day, money, num, plural, when } from '../lib/format.js';
import { Button, Icon, Loaded, cx } from '../ui/kit.jsx';
import { Cover, planLine } from '../ui/bits.jsx';
import { pickFiles } from '../lib/pick.js';
import { visitsChart, clock } from '../../shared/report.js';
import { iUploadSimple, iCheckCircle, iCaretRight, iWarningCircle } from '../../shared/icons.js';

export function VisitsChart({ series }) { const ref = useRef(); useEffect(() => { ref.current.replaceChildren(visitsChart(series)); }, [series]); return <div class="rp" ref={ref} />; }

function Steps({ start }) {
  const list = [
    [start.book, 'Add your first flipbook', '/admin/books'], [start.brand, 'Upload your logo', '/admin/brand'],
    [start.contact, 'Add the contact details readers can use', '/admin/brand#contact'], [start.live, 'Publish a flipbook and share the link', '/admin/books'],
    'email' in start && [start.email, 'Confirm your email address', '/admin/me'],
    'site' in start && [start.site, 'Put your contact details on the website', '/admin/website']
  ].filter(Boolean);
  if (list.every(([d]) => d)) return null;
  return <section class="block"><header><h2>Getting started</h2></header><ul class="steps">{list.map(([done, text, to]) => <li class={done ? 'is-done' : ''}><a href={to}>{done ? <Icon i={iCheckCircle} /> : <i class="todo" />}<b>{text}</b>{done ? <span class="sr">Done</span> : <Icon i={iCaretRight} />}</a></li>)}</ul></section>;
}

/** What is waiting for the studio's owner. */
function Studio({ p }) {
  const jobs = [
    ...p.pending.map((x) => [`Let ${x.name} in`, `Signed up ${ago(x.created_at)}`, '/admin/customers/' + x.uid]),
    ...(p.claims ? [[p.claims === 1 ? 'Check a payment' : `Check ${p.claims} payments`, 'Reported by customers', '/admin/payments']] : []),
    ...p.ending.map((x) => [`${x.name}: ${x.trial ? 'trial' : 'plan'} ${x.until < Date.now() / 1000 ? 'ended' : 'ends'} ${when(x.until)}`, day(x.until), '/admin/customers/' + x.uid])
  ];
  return <>
    <section class="block"><header><h2>Your customers</h2><a class="link" href="/admin/customers">All customers</a></header><div class="figures"><a href="/admin/customers"><small>Active customers</small><b>{num(p.customers)}</b></a><a href="/admin/payments"><small>Received this month</small><b>{money(p.month)}</b></a><a href="/admin/customers"><small>Flipbooks online</small><b>{num(p.books)}</b></a></div>
      {jobs.length > 0 && <ul class="steps">{jobs.map(([t, s, to]) => <li><a href={to}><Icon i={iWarningCircle} /><b>{t}</b><span class="soft small">{s}</span><Icon i={iCaretRight} /></a></li>)}</ul>}</section>
  </>;
}
const Activity = ({ list }) => (list.length ? <section class="block"><header><h2>Latest</h2></header><ul class="feed">{list.map((a) => <li>{a.link ? <a href={a.link}>{a.text}</a> : <span>{a.text}</span>}<small>{ago(a.at)}</small></li>)}</ul></section> : null);

/** An open spread with its crop marks, waiting on the mat. */
const Blank = () => <svg class="start-blank" viewBox="0 0 372 240" aria-hidden="true"><path class="is-sheet" d="M36 14h300v212H36z" /><path class="is-edge" d="M36 14h300v212H36zM186 14v212" /><path class="is-crop" d="M36 0v8M336 0v8M36 232v8M336 232v8M22 14h8M22 226h8M342 14h8M342 226h8M186 0v8M186 232v8" /></svg>;

export function Home() {
  useTitle('Home');
  const d = useLoad('home', () => api.get('home')), { account, user } = boot.value, late = ['due', 'lapsed', 'none'].includes(account.billing.state) && account.kind !== 'owner';
  const first = new URLSearchParams(location.search).has('welcome');
  return <div class="page">
    <Loaded of={d}>{(x) => <>
      {late && can('admin') && <div class="notice is-bad"><Icon i={iWarningCircle} /><div><b>{account.billing.state === 'due' ? `Your plan ended on ${day(account.billing.until)}.` : account.billing.state === 'none' ? 'Choose a plan to put flipbooks online.' : 'Your plan has ended, so your flipbooks are paused.'}</b>{account.billing.state === 'due' && <p>Everything keeps working until {day(account.billing.grace)}. Pay before then to avoid a gap.</p>}<div class="acts"><Button small kind="main" href="/admin/billing">Plan and payments</Button></div></div></div>}
      <section class="start-mat mat">
        <div class="start-text"><h1>{can('editor') ? (first || !x.books.length ? 'Drop in your first PDF' : 'Drop in a PDF') : account.name}</h1><p>{can('editor') ? (first ? `Everything is set up${user.name ? ', ' + user.name.split(' ')[0] : ''}. Drop a catalogue anywhere on this page and it opens as a flipbook, ready to style and share.` : 'Drop it anywhere on this page. It opens as a flipbook while the pages are still being prepared.') : 'You can see the flipbooks, enquiries and reports of this workspace.'}</p>{can('editor') && <Button kind="main" icon={iUploadSimple} onClick={() => pickFiles()}>Choose a PDF</Button>}</div>
        {x.books.some((b) => b.thumb) && <div class="start-covers">{x.books.filter((b) => b.thumb).slice(0, 4).map((b) => <a href={'/admin/books/' + b.uid} aria-label={b.title} title={b.title}><Cover book={b} /></a>)}</div>}
        {!x.books.length && <Blank />}
      </section>
      <div class="two">
        <div class="stack" style={{ gap: '44px' }}>
          {x.platform && <Studio p={x.platform} />}
          <section class="block"><header><h2>{staff.value && atHome.value ? 'Your own flipbooks, last 30 days' : 'Last 30 days'}</h2><a class="link" href="/admin/reports">Full report</a></header>
            {x.stats.total.visits || x.stats.before.visits ? <><dl class="figures"><div><dt>Visits</dt><dd>{num(x.stats.total.visits)}</dd></div><div><dt>Readers</dt><dd>{num(x.stats.total.readers)}</dd></div><div><dt>Average visit</dt><dd>{clock(x.stats.total.seconds)}</dd></div></dl><VisitsChart series={x.stats.series} /></> : <p class="soft">No visits yet. When you share a flipbook, its readers show up here within a minute.</p>}
          </section>
        </div>
        <div class="stack" style={{ gap: '44px' }}>
          <Steps start={x.start} />
          <section class="block"><header><h2>Enquiries</h2>{x.leads.length > 0 && <a class="link" href="/admin/leads">See all</a>}</header>
            {x.leads.length ? <ul class="feed">{x.leads.map((l) => <li><a href="/admin/leads"><b style={{ fontWeight: l.status === 'new' ? 640 : 440 }}>{l.name || l.email || l.phone || 'A reader'}</b><br /><span class="soft">{l.items.length ? `asked about ${l.items.length === 1 ? l.items[0].name : plural(l.items.length, 'product')}` : `opened ${l.book || 'a flipbook'}`}</span></a><small>{ago(l.created_at)}</small></li>)}</ul> : <p class="soft">When readers ask about a product or fill in your form, they appear here and by email.</p>}
          </section>
          {x.notes?.length > 0 && can('editor') && <section class="block"><header><h2>Notes on your pages</h2></header><ul class="feed">{x.notes.map((n) => <li><a href={`/admin/books/${n.uid}#notes`}><b>{n.title}</b><br /><span class="soft">{plural(n.notes, 'note')} to look at</span></a><small>{ago(n.at)}</small></li>)}</ul></section>}
          {account.kind !== 'owner' && can('admin') && <section class="block"><header><h2>Your plan</h2><a class="link" href="/admin/billing">Details</a></header><p>{planLine(account.billing)}</p></section>}
          {x.platform && <Activity list={x.platform.activity} />}
        </div>
      </div>
    </>}</Loaded>
  </div>;
}
