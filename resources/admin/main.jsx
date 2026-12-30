import { render } from 'preact';
import { useState, useEffect, useRef } from 'preact/hooks';
import './admin.css';
import '../shared/report.css';
import { boot, path, loadBoot, staff, owner, atHome, can, openWorkspace, useMedia, useTitle } from './lib/store.js';
import { api, ApiError } from './lib/api.js';
import { start } from './lib/upload.js';
import { warm } from './lib/convert.js';
import { pickFiles } from './lib/pick.js';
import { aim } from './lib/aim.js';
import { Button, Icon, Logo, Menu, Dialog, Notes, Asker, Empty, cx } from './ui/kit.jsx';
import { Tray, Password } from './ui/tray.jsx';
import { iHouse, iBookOpenText, iBooks, iTray, iChartLineUp, iPaintBrush, iUsersThree, iCreditCard, iBuildings, iStack, iReceipt, iBrowser, iGear, iPlus, iCaretUpDown, iSignOut, iUserCircle, iDotsThreeVertical, iArrowLeft, iList, iArrowSquareOut, iMagnifyingGlass, iFilePdf } from '../shared/icons.js';
import { Home } from './pages/home.jsx';
import { Books } from './pages/books.jsx';
import { Shelves } from './pages/shelves.jsx';
import { Leads } from './pages/leads.jsx';
import { Reports, BookReport } from './pages/reports.jsx';
import { Brand } from './pages/brand.jsx';
import { Team } from './pages/team.jsx';
import { Billing } from './pages/billing.jsx';
import { Customers, Customer } from './pages/customers.jsx';
import { Plans } from './pages/plans.jsx';
import { Payments } from './pages/payments.jsx';
import { Website } from './pages/website.jsx';
import { Settings } from './pages/settings.jsx';
import { Me } from './pages/me.jsx';
import { Editor } from './editor/editor.jsx';

const ROUTES = [
  ['', Home], ['books', Books], ['books/:id', Editor, 'full'], ['books/:id/report', BookReport], ['shelves', Shelves], ['leads', Leads], ['reports', Reports], ['brand', Brand], ['team', Team, 'admin'], ['billing', Billing, 'admin'],
  ['customers', Customers, 'staff'], ['customers/:id', Customer, 'staff'], ['plans', Plans, 'staff'], ['payments', Payments, 'staff'], ['website', Website, 'owner'], ['settings', Settings, 'owner'], ['settings/:id', Settings, 'owner'], ['me', Me]
].map(([p, page, need]) => ({ re: new RegExp('^/admin' + (p ? '/' + p.replace(':id', '([a-z0-9-]+)') : '') + '$'), page, need }));

const allowed = (need) => (need === 'staff' ? staff.value : need === 'owner' ? owner.value : need === 'admin' ? can('admin') : true);

function Nav({ close }) {
  const { counts, account } = boot.value, here = path.value;
  const link = (to, icon, text, n) => { const on = to === '/admin' ? here === to : here === to || here.startsWith(to + '/'); return <a href={to} class={cx('nav-link', on && 'is-on')} aria-current={on ? 'page' : undefined} onClick={close}><Icon i={icon} /><span>{text}</span>{n > 0 && <b>{n > 99 ? '99+' : n}</b>}</a>; };
  return <nav class="nav">
    <div>{link('/admin', iHouse, 'Home')}{link('/admin/books', iBookOpenText, 'Flipbooks')}{link('/admin/shelves', iBooks, 'Shelves')}{link('/admin/leads', iTray, 'Enquiries', counts.leads)}{link('/admin/reports', iChartLineUp, 'Reports')}</div>
    <div>{link('/admin/brand', iPaintBrush, 'Brand')}{can('admin') && link('/admin/team', iUsersThree, 'Team')}{can('admin') && account.kind !== 'owner' && link('/admin/billing', iCreditCard, 'Plan and payments')}</div>
    {staff.value && atHome.value && <div><h2>Studio</h2>{link('/admin/customers', iBuildings, 'Customers', counts.pending)}{link('/admin/payments', iReceipt, 'Payments', counts.claims)}{link('/admin/plans', iStack, 'Plans')}{owner.value && link('/admin/website', iBrowser, 'Website')}{owner.value && link('/admin/settings', iGear, 'Settings')}</div>}
  </nav>;
}

function Switcher({ onClose }) {
  const [q, set] = useState(''), list = boot.value.workspaces, hits = list.filter((w) => (w.name + ' ' + w.handle).toLowerCase().includes(q.trim().toLowerCase()));
  const pick = (w) => { onClose(); if (w && w.uid !== boot.value.account.uid) openWorkspace(w.uid); };
  return <Dialog title="Switch workspace" size="small" onClose={onClose} onSubmit={() => pick(hits[0])}>
    {list.length > 6 && <span class="find"><Icon i={iMagnifyingGlass} /><input type="search" placeholder="Find a customer" aria-label="Find a customer" value={q} onInput={(e) => set(e.currentTarget.value)} autofocus /></span>}
    <ul class="switch-list">{hits.map((w) => <li><button type="button" aria-current={w.uid === boot.value.account.uid ? 'true' : undefined} onClick={() => pick(w)}><Logo of={w} /><span><b>{w.name}</b><small>{w.kind === 'owner' ? 'Your studio' : w.handle}</small></span></button></li>)}</ul>
    {!hits.length && <p class="soft">No customer matches “{q}”.</p>}
  </Dialog>;
}

const logout = async () => { await api.post('logout').catch(() => {}); location.href = '/login'; };

function Side({ close }) {
  const { account, workspaces, user, site } = boot.value, [switching, setSwitching] = useState(false), many = workspaces.length > 1, home = workspaces.find((w) => w.kind === 'owner');
  return <>
    {staff.value && !atHome.value && home && <button type="button" class="back-home" onClick={() => { close?.(); openWorkspace(home.uid, '/admin/customers/' + account.uid); }}><Icon i={iArrowLeft} /><span>Back to {home.name}</span></button>}
    <button type="button" class="place" onClick={() => setSwitching(true)} disabled={!many} aria-label={many ? `${account.name}. Switch workspace` : account.name}><Logo of={{ name: account.name, logo: account.brand.logo, accent: account.brand.accent }} /><span><b>{account.name}</b><small>{account.kind === 'owner' ? 'Your studio' : account.billing.plan?.name || 'No plan'}</small></span>{many && <Icon i={iCaretUpDown} />}</button>
    {can('editor') && <Button kind="main" icon={iPlus} class="new-book" onClick={() => { close?.(); pickFiles(); }}>New flipbook</Button>}
    <Nav close={close} />
    <div class="who"><a href="/admin/me" onClick={close} class="who-me"><Icon i={iUserCircle} /><span>{user.name || user.email}</span></a><Menu up icon={iDotsThreeVertical} label="Account" items={[{ text: 'Your details', icon: iUserCircle, href: '/admin/me' }, { text: 'Open the website', icon: iArrowSquareOut, href: site.url, target: '_blank' }, '-', { text: 'Sign out', icon: iSignOut, run: logout }]} /></div>
    {switching && <Switcher onClose={() => { setSwitching(false); close?.(); }} />}
  </>;
}

/** Drop a file anywhere to begin. */
function DropAnywhere() {
  const [on, set] = useState(false), depth = useRef(0);
  useEffect(() => {
    if (!can('editor')) return undefined;
    const files = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    const enter = (e) => { if (!files(e)) return; e.preventDefault(); if (++depth.current === 1) { set(true); warm(); } }, over = (e) => { if (files(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }, leave = (e) => { if (files(e) && --depth.current <= 0) { depth.current = 0; set(false); } };
    const drop = (e) => { depth.current = 0; set(false); if (!files(e) || e.defaultPrevented) return; e.preventDefault(); const files = [...e.dataTransfer.files]; if (aim.value) aim.value.run(files); else start(files); };
    const l = { dragenter: enter, dragover: over, dragleave: leave, drop }; for (const k in l) addEventListener(k, l[k]);
    return () => { for (const k in l) removeEventListener(k, l[k]); };
  }, []);
  return on && !document.querySelector('dialog[open]') ? <div class="dropping mat"><div><Icon i={iFilePdf} /><p>{aim.value?.text || 'Drop to make a flipbook'}</p><small>{aim.value?.small || 'Each PDF becomes its own. Pictures dropped together become one.'}</small></div></div> : null;
}

function Shell() {
  const here = path.value, hit = ROUTES.map((r) => [r, here.match(r.re)]).find(([, m]) => m), small = useMedia('(max-width: 900px)'), [open, setOpen] = useState(false), ws = boot.value.account.uid;
  const [r, m] = hit || [], ok = r && allowed(r.need), Page = r?.page;
  useEffect(() => setOpen(false), [here]);
  // The studio's own pages, reached from an email while a customer's workspace is open: step back to the studio first.
  const away = ok && ['staff', 'owner'].includes(r.need) && !atHome.value, home = away && boot.value.workspaces.find((w) => w.kind === 'owner');
  useEffect(() => { if (home) openWorkspace(home.uid, here + location.search + location.hash); }, [home?.uid, here]);
  const body = ok ? <Page key={ws + (m[1] || '')} id={m[1]} /> : <NotHere />;
  const tray = <><Tray /><Password /><Notes /><Asker /><DropAnywhere /></>;
  if (ok && r.need === 'full') return <>{body}{tray}</>;
  return <div class="shell">
    {!small && <aside class="side"><Side /></aside>}
    <main class="main">{body}</main>
    {small && <div class="tabs"><a href="/admin" aria-current={here === '/admin' ? 'page' : undefined}><Icon i={iHouse} /><span>Home</span></a><a href="/admin/books" aria-current={here.startsWith('/admin/books') ? 'page' : undefined}><Icon i={iBookOpenText} /><span>Flipbooks</span></a>{can('editor') && <button type="button" class="tabs-new" aria-label="New flipbook" onClick={() => pickFiles()}><Icon i={iPlus} /></button>}<a href="/admin/leads" aria-current={here === '/admin/leads' ? 'page' : undefined}><Icon i={iTray} /><span>Enquiries</span>{boot.value.counts.leads > 0 && <b>{boot.value.counts.leads}</b>}</a><button type="button" onClick={() => setOpen(true)}><Icon i={iList} /><span>More</span></button></div>}
    {small && open && <Drawer onClose={() => setOpen(false)} />}
    {tray}
  </div>;
}
function Drawer({ onClose }) { const ref = useRef(); useEffect(() => { ref.current.showModal(); }, []); return <dialog class="drawer" ref={ref} aria-label="Menu" onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose(); } }} onClick={(e) => { if (e.target === ref.current) onClose(); }}><div class="side"><Side close={onClose} /></div></dialog>; }
function NotHere() { useTitle('Not found'); return <div class="page"><Empty title="There is nothing here" action={<Button kind="main" href="/admin">Go to Home</Button>}>The page may have moved, or your role does not include it.</Empty></div>; }

function App() {
  const [bad, set] = useState(null);
  const load = () => { set(null); loadBoot().catch((e) => set(e instanceof ApiError ? e : new Error('The panel did not start. Reload the page.'))); };
  useEffect(load, []);
  if (bad) return <div class="fail"><Empty title="The panel did not load" action={<Button kind="main" onClick={load}>Try again</Button>}>{bad.message}</Empty></div>;
  return boot.value ? <Shell /> : null;
}
render(<App />, document.getElementById('app'));
