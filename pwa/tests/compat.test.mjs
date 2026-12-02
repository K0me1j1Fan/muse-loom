import { launchBrowser } from './pw.mjs';
import { spawn } from 'node:child_process';
import { openRoom } from './nav.mjs';

const ROOT = new URL('../', import.meta.url).pathname;
const PORT = 4179;

function assert(condition, message) {
  if (!condition) throw new Error('ASSERT: ' + message);
}

const server = spawn(process.execPath, [ROOT + 'scripts/serve.mjs', ROOT, String(PORT)], { stdio: 'ignore' });
await new Promise((resolve) => setTimeout(resolve, 500));
const browser = await launchBrowser();

try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await context.addInitScript(() => {
    try {
      delete Element.prototype.replaceChildren;
      delete Document.prototype.replaceChildren;
      delete DocumentFragment.prototype.replaceChildren;
      delete Array.prototype.flat;
    } catch (error) {
      // some engines make these non-configurable
    }
  });
  const page = await context.newPage();
  await context.addInitScript(() => localStorage.setItem('muse-loom/onboarding/v1', '1'));
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'networkidle' });
  assert((await page.locator('#brand').textContent()) === '织灵', 'app boots without replaceChildren/flat');
  assert((await page.locator('#tabs button').count()) === 4, 'four bottom tabs');
  await openRoom(page, '中央书厅');
  await page.getByRole('button', { name: /新文档/ }).click();
  await page.locator('#doc-title').fill('老 WebView');
  await page.getByRole('button', { name: '返回' }).click();
  assert((await page.getByText('老 WebView').count()) === 1, 'editing works on the shim');
  assert(errors.length === 0, 'no page errors: ' + errors.join(' | '));
  console.log('COMPAT OK: works without replaceChildren / Array.flat');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
