/** The system's own file window. */
import { start } from './upload.js';
import { warm } from './convert.js';
export function pickFiles(o) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.pdf,application/pdf' + (o?.how === 'replace' ? '' : ',image/*'); i.multiple = o?.how !== 'replace';
  i.onchange = () => { if (i.files.length) start(i.files, o); }; warm(); i.click();
}
