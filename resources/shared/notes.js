/** How notes on a page are drawn and found. Shared by the reader and the editor. */
export const UNIT = 1000; // the page width in drawing units, so strokes grow with the page
export const WIDTH = { pen: 4, marker: 24, arrow: 4.5, circle: 4.5 };
export const INKS = ['#d3342b', '#f2b705', '#1f8f55', '#2563c9', '#17211d'];

const f = (v) => +v.toFixed(1);
const points = (pts, H) => { const o = []; for (let i = 0; i + 1 < pts.length; i += 2) o.push([pts[i] * UNIT, pts[i + 1] * H]); return o; };

/** The outline of a note as an SVG path, on a sheet 1000 wide and 1000 / ratio high. */
export function shape({ kind, pts }, ratio) {
  const P = points(pts, UNIT / ratio), a = P[0], b = P[P.length - 1];
  if (!a) return '';
  if (kind === 'circle') { const rx = f(Math.max(5, Math.abs(a[0] - b[0]) / 2)), ry = f(Math.max(5, Math.abs(a[1] - b[1]) / 2)); return `M${f((a[0] + b[0]) / 2 - rx)} ${f((a[1] + b[1]) / 2)}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0`; }
  if (kind === 'arrow') { const at = Math.atan2(b[1] - a[1], b[0] - a[0]), k = Math.min(36, Math.max(13, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.3)), wing = (s) => `${f(b[0] - k * Math.cos(at + s))} ${f(b[1] - k * Math.sin(at + s))}`; return `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}M${wing(0.5)}L${f(b[0])} ${f(b[1])}L${wing(-0.5)}`; }
  if (P.length === 1) return `M${f(a[0])} ${f(a[1])}h.1`;
  let d = `M${f(a[0])} ${f(a[1])}`;
  for (let i = 1; i < P.length - 1; i++) d += `Q${f(P[i][0])} ${f(P[i][1])} ${f((P[i][0] + P[i + 1][0]) / 2)} ${f((P[i][1] + P[i + 1][1]) / 2)}`;
  return d + `L${f(b[0])} ${f(b[1])}`;
}

/** The space a note takes, as fractions of the page. */
export function box(list) {
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  for (const n of list) for (let i = 0; i + 1 < n.pts.length; i += 2) { x0 = Math.min(x0, n.pts[i]); x1 = Math.max(x1, n.pts[i]); y0 = Math.min(y0, n.pts[i + 1]); y1 = Math.max(y1, n.pts[i + 1]); }
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/** How far a point is from a note, in drawing units. */
export function reach(n, x, y, ratio) {
  const H = UNIT / ratio, P = points(n.pts, H), X = x * UNIT, Y = y * H;
  if (n.kind === 'circle' && P.length > 1) {
    const [a, b] = P, rx = Math.max(5, Math.abs(a[0] - b[0]) / 2), ry = Math.max(5, Math.abs(a[1] - b[1]) / 2), dx = X - (a[0] + b[0]) / 2, dy = Y - (a[1] + b[1]) / 2, k = Math.hypot(dx / rx, dy / ry);
    return k ? Math.abs(1 - 1 / k) * Math.hypot(dx, dy) : Math.min(rx, ry);
  }
  let best = Infinity;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[i + 1] || a, vx = b[0] - a[0], vy = b[1] - a[1], q = vx * vx + vy * vy, t = q ? Math.max(0, Math.min(1, ((X - a[0]) * vx + (Y - a[1]) * vy) / q)) : 0;
    best = Math.min(best, Math.hypot(X - a[0] - vx * t, Y - a[1] - vy * t));
  }
  return Math.max(0, best - (WIDTH[n.kind] || 0) / 2);
}

/** Strokes made in one go belong together: a word in handwriting, a sketch. */
export function groups(list) {
  const out = [];
  for (const n of [...list].sort((a, b) => a.page - b.page || a.at - b.at)) {
    const last = out[out.length - 1], who = n.mine ? '' : n.reader || n.name || '-';
    if (last && (n.kind === 'pen' || n.kind === 'marker') && last.kind === n.kind && last.page === n.page && last.who === who && last.done === !!n.done && n.at - last.at < 90) { last.items.push(n); last.at = n.at; } else out.push({ id: n.id, page: n.page, kind: n.kind, who, name: n.name || '', done: !!n.done, mine: !!n.mine, at: n.at, items: [n] });
  }
  return out;
}

/** Fewer points for the same line. */
export function thin(pts, ratio, most = 1600) {
  const P = points(pts, UNIT / ratio);
  const run = (e) => {
    const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const todo = [[0, P.length - 1]];
    while (todo.length) {
      const [i, j] = todo.pop(), a = P[i], b = P[j], vx = b[0] - a[0], vy = b[1] - a[1], l = Math.hypot(vx, vy) || 1; let far = 0, at = 0;
      for (let k = i + 1; k < j; k++) { const d = Math.abs((P[k][0] - a[0]) * vy - (P[k][1] - a[1]) * vx) / l; if (d > far) { far = d; at = k; } }
      if (far > e) { keep[at] = 1; todo.push([i, at], [at, j]); }
    }
    const o = []; for (let k = 0; k < P.length; k++) if (keep[k]) o.push(pts[k * 2], pts[k * 2 + 1]); return o;
  };
  let e = 0.5, o = run(e); while (o.length > most) o = run(e *= 1.8);
  return o.map((v) => Math.round(v * 1e4) / 1e4);
}
