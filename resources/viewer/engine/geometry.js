/**
 * Page geometry.
 *
 * A turning page is modelled as a sheet whose cross-section is an arc: the
 * tangent angle phi runs linearly from the spine to the outer edge, so the sheet
 * bends without stretching. phi = 0 lies flat on the right, phi = PI flat on the
 * left. The corner the reader pulls leads the rest of the page.
 *
 * Coordinates: origin at the spine centre, x outward, y down, z toward the reader.
 */

export const NX = 34;          // columns along the page width
export const NY = 10;          // rows along the page height
const PI = Math.PI;

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);

/** Page materials. bend: arc amplitude in radians. lead: how far the pulled corner runs ahead. */
export const STOCK = {
  soft:  { bend: 0.98, lead: 0.17, focus: 2.2, thickness: 0 },
  cover: { bend: 0.62, lead: 0.10, focus: 1.8, thickness: 0 },
  board: { bend: 0, lead: 0, focus: 1, thickness: 0.0075 },
  album: { bend: 0, lead: 0, focus: 1, thickness: 0.0095 },
  wire:  { bend: 0.6, lead: 0.12, focus: 1.9, thickness: 0 }
};

/** Row progress for row v (0..1) when corner c (0 top, 1 bottom) leads. */
export function rowProgress(t, v, corner, lead) {
  if (!lead) return clamp(t);
  const d = Math.abs(v - corner);
  return clamp(t * (1 + lead) - lead * d);
}

/** Tangent angle at distance s (0 spine .. 1 edge) for row progress tau. */
export function angleAt(s, tau, stock) {
  if (!stock.bend) return PI * tau;
  const a = stock.bend * Math.sin(PI * tau);
  // Early in the turn the bend gathers at the outer edge, late it relaxes toward the spine.
  const q = lerp(stock.focus, 1, smooth(clamp(tau * 2)));
  return PI * tau + a * (2 * Math.pow(s, q) - 1) * (tau < 0.5 ? lerp(0.86, 1, tau * 2) : 1);
}

/** Outer-edge style lookup: x position of the point at distance s0 on a row (page width = 1). */
export function reach(s0, tau, stock) {
  const n = 14;
  let x = 0;
  for (let i = 0; i < n; i++) x += Math.cos(Math.max(0, angleAt(((i + 0.5) / n) * s0, tau, stock)));
  return (x * s0) / n;
}

/** Progress that puts the grabbed point s0 under the pointer at x (page width = 1). */
export function solveProgress(x, s0, stock) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (reach(s0, mid, stock) > x) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Fill vertex data for one sheet.
 * verts: Float32Array [x,y,z, nx,ny,nz, u,v] * (NX+1)*(NY+1)
 * profiles: two rows of [x,z] pairs (top, bottom) used to work out soft shadows.
 */
export function buildSheet(verts, profiles, { w, h, inset = 0, t, corner, stock, lift = 0, y0 = 0 }) {
  const cols = NX + 1;
  const ds = 1 / NX;
  const g = inset / w;
  const px = buildSheet._x || (buildSheet._x = new Float32Array(cols * (NY + 1)));
  const pz = buildSheet._z || (buildSheet._z = new Float32Array(cols * (NY + 1)));
  const pa = buildSheet._a || (buildSheet._a = new Float32Array(cols * (NY + 1)));

  for (let j = 0; j <= NY; j++) {
    const v = j / NY;
    const tau = rowProgress(t, v, corner, stock.lead);
    let a0 = Math.max(0, angleAt(0, tau, stock));
    let x = Math.cos(a0) * g, z = Math.sin(a0) * g;
    for (let i = 0; i <= NX; i++) {
      const s = i / NX;
      const a = Math.max(0, angleAt(s, tau, stock));
      if (i) {
        const m = Math.max(0, angleAt(s - ds / 2, tau, stock));
        x += Math.cos(m) * ds * (1 - g);
        z += Math.sin(m) * ds * (1 - g);
      }
      const k = j * cols + i;
      px[k] = x * w; pz[k] = z * w; pa[k] = a;
    }
  }

  const rowH = h / NY;
  for (let j = 0; j <= NY; j++) {
    const jm = Math.max(0, j - 1), jp = Math.min(NY, j + 1);
    const dy = (jp - jm) * rowH;
    for (let i = 0; i <= NX; i++) {
      const k = j * cols + i, o = k * 8;
      const a = pa[k], sa = Math.sin(a), ca = Math.cos(a);
      const xv = (px[jp * cols + i] - px[jm * cols + i]) / dy;
      const zv = (pz[jp * cols + i] - pz[jm * cols + i]) / dy;
      let ny = sa * xv - ca * zv;
      const l = Math.hypot(1, ny) || 1;
      verts[o] = px[k];
      verts[o + 1] = y0 + (j / NY - 0.5) * h;
      verts[o + 2] = pz[k] + lift;
      verts[o + 3] = -sa / l; verts[o + 4] = ny / l; verts[o + 5] = ca / l;
      verts[o + 6] = i / NX; verts[o + 7] = j / NY;
    }
  }

  if (profiles) {
    for (let r = 0; r < 2; r++) {
      const row = r * NY * cols;
      for (let i = 0; i <= NX; i++) {
        profiles[r][i * 2] = px[row + i];
        profiles[r][i * 2 + 1] = pz[row + i];
      }
    }
  }
}

/** Triangle indices for the sheet grid. */
export function sheetIndices() {
  const idx = new Uint16Array(NX * NY * 6);
  const c = NX + 1;
  let n = 0;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const a = j * c + i, b = a + 1, d = a + c, e = d + 1;
    idx[n++] = a; idx[n++] = d; idx[n++] = b;
    idx[n++] = b; idx[n++] = d; idx[n++] = e;
  }
  return idx;
}

export const AO_W = 96;

/**
 * Soft light reaching the flat page under a turning sheet.
 * For each x across the spread, the sheet's cross-section blocks part of the sky;
 * what stays open is the cosine-weighted visibility. out: Uint8Array(AO_W).
 */
export function skyVisibility(out, offset, profile, w) {
  for (let k = 0; k < AO_W; k++) {
    const X = ((k + 0.5) / AO_W * 2 - 1) * w * 1.04;
    let cosEdge = X >= 0 ? -1 : 1;
    for (let i = 0; i <= NX; i += 2) {
      const dx = profile[i * 2] - X, z = profile[i * 2 + 1];
      const r = Math.hypot(dx, z) || 1e-4;
      const c = dx / r;
      // right page: the sheet blocks from the left horizon up; left page: from the right horizon.
      if (X >= 0) { if (c > cosEdge) cosEdge = c; } else if (c < cosEdge) cosEdge = c;
    }
    const open = X >= 0 ? (1 - cosEdge) / 2 : (1 + cosEdge) / 2;
    out[offset + k] = 255 * clamp(open);
  }
}
