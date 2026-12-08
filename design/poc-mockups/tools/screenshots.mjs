// Opens every built screen in Chromium, fails on console/page errors or
// unrendered {{ holes }}, and saves screenshots/<Name>.png (1440 wide, full page, 2x).
//
//   node tools/screenshots.mjs
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SCREENS } from './screens.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
let failures = 0;

for (const name of SCREENS) {
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(join(root, 'screens', `${name}.html`)).href, { waitUntil: 'load' });
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))]));
  const holes = await page.evaluate(() => (document.body.innerText.match(/\{\{\s*[A-Za-z_$][\w.$]*\s*\}\}/g) || []).filter((h) => !/baseUrl|payment\.id/.test(h)));
  const empty = await page.evaluate(() => document.querySelector('main') === null);
  if (holes.length) errors.push(`unrendered holes: ${holes.join(', ')}`);
  if (empty) errors.push('no <main> rendered');
  await page.evaluate(() => document.querySelector('.tg-mockup-back')?.remove());
  await page.screenshot({ path: join(root, 'screenshots', `${name}.png`), fullPage: true });
  console.log(`${errors.length ? 'FAIL' : 'ok  '} ${name}${errors.length ? '\n     ' + errors.join('\n     ') : ''}`);
  failures += errors.length ? 1 : 0;
  await page.close();
}

await browser.close();
if (failures) { console.error(`${failures} screen(s) failed`); process.exit(1); }
