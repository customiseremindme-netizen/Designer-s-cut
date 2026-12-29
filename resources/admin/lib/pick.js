/** The system's own file window. It must open within the click, so what still has to be loaded can be given as a function that runs afterwards. */
import { start } from './upload.js';
import { warm } from './convert.js';
export function pickFiles(o, one = o?.how === 'replace') {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.pdf,application/pdf' + (one ? '' : ',image/*'); i.multiple = !one;
  i.onchange = async () => { if (!i.files.length) return; const x = typeof o === 'function' ? await o() : o; if (x !== null) start(i.files, x); }; warm(); i.click();
}
