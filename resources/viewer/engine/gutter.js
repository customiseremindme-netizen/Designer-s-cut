/**
 * Shading where the page curves into the spine: [distance from spine 0..1, amount].
 * Positive darkens, negative lightens. Shared by the WebGL shader and the CSS
 * overlay so a page looks the same moving and at rest.
 */
export const GUTTER = [
  [0, 0.42], [0.012, 0.26], [0.035, 0.13], [0.075, 0.045], [0.12, 0], [0.17, -0.05], [0.27, 0], [1, 0.02]
];

export function gutterCss(side, strength = 1) {
  const stops = GUTTER.map(([x, a]) => {
    const c = a >= 0 ? `rgba(0,0,0,${(a * strength).toFixed(4)})` : `rgba(255,255,255,${(-a * strength).toFixed(4)})`;
    return `${c} ${(x * 100).toFixed(2)}%`;
  });
  return `linear-gradient(to ${side === 'left' ? 'left' : 'right'}, ${stops.join(', ')})`;
}
