/** QR codes as SVG, and as PNG files for print. */
import qrcode from 'qrcode-generator';

export function qrSvg(text, dark = '#000', margin = 0) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + margin} ${y + margin}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + margin * 2} ${n + margin * 2}" shape-rendering="crispEdges" role="img" aria-label="QR"><path fill="${dark}" d="${d}"/></svg>`;
}
const fileName = (name) => (name || 'catalogue').replace(/[^\w\u00C0-\uFFFF]+/g, '-').slice(0, 60) + '-qr';
export function saveBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
export function saveQr(text, name, side = 1200) {
  const img = new Image(), svg = qrSvg(text, '#000', 4);
  img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = side; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, side, side); x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, side, side); c.toBlob((b) => saveBlob(b, fileName(name) + '.png')); };
  img.src = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', `<svg width="${side}" height="${side}" `));
}
export const saveQrSvg = (text, name) => saveBlob(new Blob([qrSvg(text, '#000', 4)], { type: 'image/svg+xml' }), fileName(name) + '.svg');
