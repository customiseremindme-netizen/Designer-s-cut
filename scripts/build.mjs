/**
 * Builds public/assets/build. Run `npm run build` after changing anything in resources/.
 * The output is committed so the web server never needs Node.
 */
import { build, context, transform } from 'esbuild';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'public/assets/build');
const watch = process.argv.includes('--watch');
const r = (...p) => path.join(root, ...p);

const entries = {
  viewer: r('resources/viewer/main.js'),
  admin: r('resources/admin/main.jsx'),
  site: r('resources/site/main.js'),
  hero: r('resources/site/hero.js'),
  report: r('resources/site/report.js'),
  embed: r('resources/site/embed.js')
};
const existing = Object.fromEntries(Object.entries(entries).filter(([, f]) => fs.existsSync(f)));

const options = {
  entryPoints: existing, bundle: true, minify: !watch, sourcemap: watch ? 'inline' : false,
  target: ['es2020', 'chrome90', 'safari15', 'firefox100'], outdir: out, legalComments: 'none', logLevel: 'info',
  jsx: 'automatic', jsxImportSource: 'preact', format: 'iife',
  loader: { '.svg': 'text' }, external: ['/assets/*'], define: { __DEV__: String(watch), __PDFJS__: JSON.stringify(JSON.parse(fs.readFileSync(r('node_modules/pdfjs-dist/package.json'), 'utf8')).version) }
};

/** pdf.js, copied beside the bundles and loaded only when a PDF is converted. */
async function vendorPdf() {
  const src = r('node_modules/pdfjs-dist');
  const dst = r('public/assets/pdf');
  if (!fs.existsSync(src)) return;
  fs.rmSync(dst, { recursive: true, force: true });
  fs.mkdirSync(dst, { recursive: true });
  // The worker reads each page's TrimBox but does not report it. Printers' PDFs need it, so pass it along.
  let worker = fs.readFileSync(path.join(src, 'legacy/build/pdf.worker.mjs'), 'utf8');
  const find = 'const [rotate, ref, userUnit, view] = await Promise.all([pdfManager.ensure(page, "rotate"), pdfManager.ensure(page, "ref"), pdfManager.ensure(page, "userUnit"), pdfManager.ensure(page, "view")]);\n      return {';
  if (!worker.includes(find)) throw new Error('pdf.js worker changed: the TrimBox patch no longer applies');
  worker = worker.replace(find, find.replace('const [rotate, ref, userUnit, view]', 'const [rotate, ref, userUnit, view, trim]').replace('pdfManager.ensure(page, "view")]', 'pdfManager.ensure(page, "view"), pdfManager.ensure(page, "getBoundingBox", ["TrimBox"])]') + '\n        trim,');
  const min = await transform(worker, { minify: true, format: 'esm', target: 'es2022', legalComments: 'inline' });
  fs.writeFileSync(path.join(dst, 'pdf.worker.min.mjs'), '/* pdf.js worker (Apache-2.0), modified: reports the TrimBox of each page. */\n' + min.code);
  fs.copyFileSync(path.join(src, 'legacy/build/pdf.min.mjs'), path.join(dst, 'pdf.min.mjs'));
  fs.copyFileSync(path.join(src, 'legacy/build/pdf.renderer.min.mjs'), path.join(dst, 'pdf.renderer.min.mjs'));
  fs.copyFileSync(path.join(src, 'LICENSE'), path.join(dst, 'LICENSE'));
  for (const d of ['cmaps', 'standard_fonts', 'iccs']) fs.cpSync(path.join(src, d), path.join(dst, d), { recursive: true });
  fs.mkdirSync(path.join(dst, 'wasm'));
  for (const f of fs.readdirSync(path.join(src, 'wasm'))) if (!/quickjs|QUICKJS/i.test(f)) fs.copyFileSync(path.join(src, 'wasm', f), path.join(dst, 'wasm', f));
}

/** Licence texts of everything that ends up in the browser. */
function licences() {
  const parts = [['Mona Sans (font)', '@fontsource-variable/mona-sans'], ['Phosphor Icons', '@phosphor-icons/core'], ['Preact', 'preact'], ['Preact Signals', '@preact/signals'], ['pdf.js, see also /assets/pdf', 'pdfjs-dist']];
  const text = parts.map(([name, dir]) => `${name}\n${'='.repeat(name.length)}\n\n${fs.readFileSync(r('node_modules', dir, 'LICENSE'), 'utf8').trim()}\n`);
  const qr = 'qrcode-generator'; text.push(`${qr}\n${'='.repeat(qr.length)}\n\nQR Code Generator for JavaScript, Copyright (c) 2009 Kazuhiko Arase, http://www.d-project.com/\nLicensed under the MIT license: http://www.opensource.org/licenses/mit-license.php\nThe word "QR Code" is registered trademark of DENSO WAVE INCORPORATED.\n`);
  fs.writeFileSync(r('public/assets/LICENSES.txt'), 'Open-source parts used on this website and their licences.\n\n' + text.join('\n\n'));
}

function manifest() {
  const m = {};
  for (const f of fs.readdirSync(out)) if (/\.(js|css)$/.test(f)) m[f] = createHash('sha1').update(fs.readFileSync(path.join(out, f))).digest('hex').slice(0, 10);
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(m, null, 2) + '\n');
}

fs.mkdirSync(out, { recursive: true });
if ((!watch && !process.argv.includes('--quick')) || !fs.existsSync(r('public/assets/pdf/pdf.min.mjs'))) await vendorPdf();
if (watch) {
  const ctx = await context({ ...options, plugins: [{ name: 'manifest', setup: (b) => b.onEnd(manifest) }] });
  await ctx.watch();
} else {
  await build(options);
  manifest();
  licences();
}
