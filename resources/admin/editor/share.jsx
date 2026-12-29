/** Getting it to readers: the link, the printed code, other websites, offline. */
import { useState } from 'preact/hooks';
import { api, download } from '../lib/api.js';
import { boot, has, say, useBusy } from '../lib/store.js';
import { bare } from '../lib/format.js';
import { Button, Copy, CopyField, Icon, Segment, Text, Toggle, cx } from '../ui/kit.jsx';
import { Locked } from '../ui/bits.jsx';
import { Group } from './design.jsx';
import { qrSvg, saveQr, saveQrSvg } from '../../shared/qr.js';
import { iArrowSquareOut, iDownloadSimple, iWhatsappLogo, iEnvelopeSimple, iCheckCircle, iInfo } from '../../shared/icons.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** The code for a website, in the four ways it can appear there. */
export function embedCode(b, way, o = {}) {
  const from = new URL(b.url).origin, js = `<script async src="${from}/embed.js"></script>`, t = esc(b.title);
  if (way === 'cover') return `<div data-flipbook="${b.url}" data-view="cover" data-title="${t}"></div>\n${js}`;
  if (way === 'button') return `<a href="${b.url}" data-flipbook>${t}</a>\n${js}`;
  if (way === 'frame') return `<iframe src="${b.url}?embed=1" title="${t}" width="100%" height="${o.height || 640}" style="border:0" allow="fullscreen; autoplay; clipboard-write" loading="lazy"></iframe>`;
  return `<div data-flipbook="${b.url}" data-title="${t}"${o.height ? ` data-height="${o.height}"` : ''}></div>\n${js}`;
}
const WAYS = [['page', 'In the page'], ['cover', 'Cover'], ['button', 'Button'], ['frame', 'Frame']];
const ABOUT = { page: 'The flipbook itself, sized to fit your page on every screen.', cover: 'Shows the cover. A click opens the flipbook over your page.', button: 'Any link or button on your page opens the flipbook over it.', frame: 'For website builders that do not allow scripts. Set the height yourself.' };

export function Share({ bk, b, fresh, publish }) {
  const [slug, setSlug] = useState(null), [way, setWay] = useState('page'), [height, setHeight] = useState(''), [busy, run] = useBusy(), { account } = boot.value, base = b.url.slice(0, b.url.lastIndexOf('/') + 1), hello = encodeURIComponent(`${b.title}\n${b.url}`);
  const rename = (v) => { setSlug(null); v = v.trim(); if (v && v !== b.slug) { bk.set({ slug: v }); bk.flush(); } };
  const code = embedCode(b, way, { height: height.replace(/\D/g, '') });
  return <>
    {!b.live ? <div class="notice"><Icon i={iInfo} /><div><b>Still a draft.</b> The link and the codes below start working when you publish.<div class="acts"><Button small kind="main" onClick={publish} disabled={!b.pages}>Publish</Button></div></div></div> : fresh && <div class="notice is-good"><Icon i={iCheckCircle} /><div><b>It is online.</b> Send the link, or place it on your website.</div></div>}
    <Group title="Link">
      <p class="full-link">{bare(b.url)}</p>
      <Text label="Address" before={new URL(base).pathname} value={slug ?? b.slug} onInput={setSlug} onDone={rename} error={bk.bad.value.slug} spellcheck={false} autocapitalize="off" hint="You can change it. The old address keeps leading here." />
      <div class="acts"><Copy text={b.url} label="Copy link" kind="main" /><Button icon={iWhatsappLogo} label="Send by WhatsApp" href={`https://wa.me/?text=${hello}`} target="_blank" rel="noopener" /><Button icon={iEnvelopeSimple} label="Send by email" href={`mailto:?subject=${encodeURIComponent(b.title)}&body=${hello}`} />{b.live && <Button icon={iArrowSquareOut} label="Open" href={b.url} target="_blank" />}</div>
      {account.domain && !account.domain_ok && <p class="hint">Links switch to {account.domain} as soon as that domain is connected.</p>}
    </Group>
    <Group title="QR code">
      <div class="qr"><span dangerouslySetInnerHTML={{ __html: qrSvg(b.short) }} /><div class="stack is-tight"><p class="soft small">For print, packaging and shop windows. It keeps working when you change the address or replace the PDF.</p><div class="acts"><Button small icon={iDownloadSimple} onClick={() => saveQr(b.short, b.slug)}>PNG</Button><Button small icon={iDownloadSimple} onClick={() => saveQrSvg(b.short, b.slug)}>SVG for print</Button></div></div></div>
    </Group>
    <Group title="On a website">
      <Locked feature="embed">Placing flipbooks on other websites is part of a larger plan.</Locked>
      {has('embed') && (b.visibility === 'password' ? <p class="soft">Password-protected flipbooks are not shown on other websites.</p> : <>
        <Segment wide small value={way} onChange={setWay} options={WAYS} /><p class="soft small">{ABOUT[way]}</p>
        {(way === 'page' || way === 'frame') && <Text side label="Height in pixels" type="number" min="200" value={height} onInput={setHeight} placeholder={way === 'frame' ? '640' : 'Fits itself'} />}
        <CopyField label="Code to paste into your website" area={5} text={code} hint={way === 'frame' ? null : 'Paste it into an HTML or custom code block, where the flipbook should appear.'} />
      </>)}
    </Group>
    <Group title="Offline copy" open={false}>
      <Locked feature="export">A copy that opens without internet is part of a larger plan.</Locked>
      {has('export') && <><p class="soft small">One file that opens in any browser without internet, for tablets, fairs and presentations. Products and page turning work; films from YouTube need a connection.</p><div><Button icon={iDownloadSimple} busy={busy === 'export'} disabled={!b.pages} onClick={() => run('export', async () => { await bk.flush(); await download(`books/${b.uid}/export`); })}>Download offline copy</Button></div></>}
    </Group>
    <Group title="Reading report" open={!!b.report}>
      <Locked feature="analytics">Sharing the reading report is part of a larger plan.</Locked>
      {has('analytics') && <><Toggle label="Share the report" hint="Anyone with its link sees the numbers, never names or enquiries." on={!!b.report} disabled={!!busy} onChange={(on) => run('report', async () => bk.take(await api.post(`books/${b.uid}/report`, { on })))} />{b.report && <CopyField text={b.report} label="Report link" />}</>}
    </Group>
  </>;
}
