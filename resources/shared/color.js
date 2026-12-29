/** Relative luminance of a colour, 0 to 1. */
export function luminance(hex) {
  const m = String(hex || '').match(/^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i);
  if (!m) return 0.5;
  const [r, g, b] = m.slice(1).map((x) => { const v = parseInt(x, 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Dark or white text, whichever reads better on a colour. */
export const inkOn = (hex) => (luminance(hex) > 0.2 ? '#10201b' : '#ffffff');
