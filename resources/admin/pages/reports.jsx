import { useState, useEffect, useRef } from 'preact/hooks';
import { api, download } from '../lib/api.js';
import { boot, useLoad, useTitle, can, has, say, useBusy, atHome, staff } from '../lib/store.js';
import { Button, Dialog, Loaded, Page, Segment, Toggle, CopyField } from '../ui/kit.jsx';
import { Back, Locked } from '../ui/bits.jsx';
import { renderReport } from '../../shared/report.js';
import { iDownloadSimple, iShareFat, iPencilSimple } from '../../shared/icons.js';

const DAYS = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['365', 'A year']];
function Report({ data, pages, empty }) { const ref = useRef(); useEffect(() => { renderReport(ref.current, data, { pages, empty }); }, [data, pages]); return <div ref={ref} />; }
const Range = ({ days, set }) => <Segment value={days} onChange={set} options={DAYS} />;

export function Reports() {
  useTitle('Reports');
  const [days, set] = useState('30'), d = useLoad('stats:' + days, () => api.get('stats', { days }));
  return <Page title="Reports" sub={staff.value && atHome.value ? 'Reading across your studio’s own flipbooks. Open a customer’s workspace for theirs.' : 'Reading across all your flipbooks. Open one for a page by page report.'}>
    <div class="bar"><Range days={days} set={set} /></div>
    <Loaded of={d}>{(x) => <><Report data={x} empty="No visits in this period yet. Share a flipbook and its first readers show up here within a minute." />{x.basic && <Locked feature="analytics">See where readers come from, which pages hold them and what they tap with a larger plan.</Locked>}</>}</Loaded>
  </Page>;
}

export function BookReport({ id }) {
  const [days, set] = useState('30'), b = useLoad('book:' + id, () => api.get('books/' + id)), d = useLoad(`book:${id}:stats:${days}`, () => api.get(`books/${id}/stats`, { days })), [open, setOpen] = useState(false), [busy, run] = useBusy();
  useTitle(b.data ? 'Report: ' + b.data.title : 'Report');
  const share = (on) => run('share', async () => b.set(await api.post(`books/${id}/report`, { on })));
  return <Page title={b.data?.title || 'Report'} back={<Back to="/admin/books">Flipbooks</Back>} actions={<>{has('analytics') && <Button icon={iDownloadSimple} onClick={() => download(`books/${id}/stats.csv`, { days }).catch(say)}>CSV</Button>}{can('editor') && has('analytics') && <Button icon={iShareFat} onClick={() => setOpen(true)}>Share report</Button>}{can('editor') && <Button icon={iPencilSimple} href={'/admin/books/' + id}>Edit</Button>}</>}>
    <div class="bar"><Range days={days} set={set} /></div>
    <Loaded of={d}>{(x) => <><Report data={x} pages={b.data?.sheets} />{x.basic && <Locked feature="analytics">The page by page report is part of a larger plan.</Locked>}</>}</Loaded>
    {open && b.data && <Dialog title="Share this report" onClose={() => setOpen(false)}><Toggle label="Anyone with the link can see the report" hint="They see the numbers, never the names of readers or enquiries." on={!!b.data.report} disabled={!!busy} onChange={share} />{b.data.report && <CopyField label="Report link" text={b.data.report} hint="Switch it off and on again to get a new link." />}</Dialog>}
  </Page>;
}
