/** Choosing a picture: from the workspace's own pictures, or a new one from the computer. */
import { useState, useRef } from 'preact/hooks';
import { api } from '../lib/api.js';
import { useLoad, say, can } from '../lib/store.js';
import { Button, Dialog, Field, Icon, Wait, Empty, ask, cx } from './kit.jsx';
import { iImage, iUploadSimple, iTrash, iX, iCheck } from '../../shared/icons.js';

/** Photos straight from a camera are far larger than any page needs, so they are made smaller first. */
async function shrink(file, long) {
  if (!/^image\/(jpeg|png|webp|avif|bmp|gif)$/.test(file.type)) throw new Error(`“${file.name}” is not a picture. Use JPG, PNG or WebP.`);
  const bmp = await createImageBitmap(file).catch(() => { throw new Error(`“${file.name}” could not be opened. Save it as JPG or PNG and try again.`); });
  const k = Math.min(1, long / Math.max(bmp.width, bmp.height)), fine = k === 1 && file.size < 900e3 && /jpeg|png|webp/.test(file.type);
  if (fine) return bmp.close(), file;
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k)); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  let clear = false; if (file.type !== 'image/jpeg') { const d = x.getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 160) if (d[i] < 250) { clear = true; break; } }
  const get = (t, q) => new Promise((r) => c.toBlob(r, t, q));
  let b = await get('image/webp', 0.88); if (b?.type !== 'image/webp') b = await get(clear ? 'image/png' : 'image/jpeg', 0.88);
  return new File([b], file.name.replace(/\.\w+$/, '') + (b.type === 'image/webp' ? '.webp' : b.type === 'image/png' ? '.png' : '.jpg'), { type: b.type });
}
export async function sendPicture(file, long = 2400) { const f = new FormData(); f.append('file', await shrink(file, long)); return api.form('assets', f); }

export function PictureDialog({ onPick, onClose, many, long }) {
  const all = useLoad('assets', () => api.get('assets')), input = useRef(), [busy, setBusy] = useState(0), [picked, setPicked] = useState([]), [over, setOver] = useState(false);
  const add = async (files) => {
    files = [...files]; setBusy(files.length); const got = [];
    for (const f of files) { try { got.push(await sendPicture(f, long)); } catch (e) { say(e); } setBusy((n) => n - 1); }
    if (!got.length) return;
    all.set((d) => ({ assets: [...got.slice().reverse(), ...(d?.assets || [])] }));
    if (many) setPicked((p) => [...p, ...got.map((g) => g.url)]); else onPick(got[0].url);
  };
  const drop = async (a) => { if (!(await ask({ title: 'Delete this picture?', text: 'Flipbooks that use it will show an empty space there.', yes: 'Delete', bad: true }))) return; try { await api.del('assets/' + a.uid); all.set((d) => ({ assets: d.assets.filter((x) => x.uid !== a.uid) })); setPicked((p) => p.filter((u) => u !== a.url)); } catch (e) { say(e); } };
  return <Dialog title={many ? 'Choose pictures' : 'Choose a picture'} size="wide" onClose={onClose} foot={many && <Button kind="main" disabled={!picked.length} onClick={() => onPick(picked)}>{picked.length ? `Add ${picked.length}` : 'Add'}</Button>}>
    <div class={cx('pics', over && 'is-over')} onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); add(e.dataTransfer.files); }}>
      <button type="button" class="pic-new" onClick={() => input.current.click()} disabled={!!busy}><Icon i={iUploadSimple} /><span>{busy ? 'Uploading…' : 'Upload'}</span></button>
      <input ref={input} type="file" accept="image/*" multiple={many} hidden onChange={(e) => { add(e.currentTarget.files); e.currentTarget.value = ''; }} />
      {all.data?.assets.map((a) => <div class={cx('pic', picked.includes(a.url) && 'is-on')} key={a.uid}><button type="button" onClick={() => (many ? setPicked((p) => (p.includes(a.url) ? p.filter((u) => u !== a.url) : [...p, a.url])) : onPick(a.url))} title={a.name}><img src={a.url} alt={a.name} loading="lazy" />{picked.includes(a.url) && <Icon i={iCheck} />}</button><Button kind="plain" small icon={iTrash} label={`Delete ${a.name}`} onClick={() => drop(a)} /></div>)}
    </div>
    {!all.data && <Wait rows={2} />}
  </Dialog>;
}

export function Picture({ label, value, onChange, hint, long, tone, error }) {
  const [open, set] = useState(false), off = !can('editor');
  return <Field {...{ label, hint, error }}>{(a) => <div class="picture"><button type="button" class={cx('picture-box', tone && 'is-' + tone, value && 'has-pic')} onClick={() => set(true)} disabled={off} {...a}>{value ? <img src={value} alt="" /> : <Icon i={iImage} />}<span class="sr">{value ? 'Change picture' : 'Choose picture'}</span></button><div class="picture-acts"><Button small onClick={() => set(true)} disabled={off}>{value ? 'Change' : 'Choose picture'}</Button>{value && <Button small kind="plain" icon={iX} onClick={() => onChange('')} disabled={off}>Remove</Button>}</div>{open && <PictureDialog long={long} onClose={() => set(false)} onPick={(u) => { set(false); onChange(u); }} />}</div>}</Field>;
}
