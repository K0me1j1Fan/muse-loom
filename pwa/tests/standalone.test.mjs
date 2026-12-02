import { launchBrowser } from './pw.mjs';
import { openRoom } from './nav.mjs';

const ROOT = new URL('../', import.meta.url).pathname;
const FILE_URL = 'file://' + ROOT + 'dist/MuseLoom.html';
const SHOTS = new URL('./shots/', import.meta.url).pathname;

function assert(condition, message) {
  if (!condition) throw new Error('ASSERT: ' + message);
}

const browser = await launchBrowser();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  colorScheme: 'light',
});
const page = await context.newPage();
await context.addInitScript(() => localStorage.setItem('muse-loom/onboarding/v1', '1'));
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));

try {
  await page.goto(FILE_URL, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  assert((await page.locator('#brand').textContent()) === '织灵', 'single file boots');
  assert((await page.locator('#tabs button').count()) === 4, 'four bottom tabs offline');

  await openRoom(page, '中央书厅');
  await page.getByRole('button', { name: /新文档/ }).click();
  await page.locator('#doc-title').fill('离线单文件');
  await page.locator('#doc-body').fill('不需要服务器，双击打开就能写。');
  await page.getByRole('button', { name: '返回' }).click();
  assert((await page.getByText('离线单文件').count()) === 1, 'doc created offline');

  await page.getByRole('button', { name: '设置' }).click();
  await page.getByRole('button', { name: '深色' }).click();
  assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'theme toggle works offline');
  await page.screenshot({ path: SHOTS + '13-standalone.png' });

  await page.reload({ waitUntil: 'load' });
  assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'theme persists on file://');
  await openRoom(page, '中央书厅');
  assert((await page.getByText('离线单文件').count()) === 1, 'document persists on file://');
  assert(errors.length === 0, 'no page errors: ' + errors.join(' | '));
  console.log('STANDALONE OK: one HTML file, no server, doc + theme persist');
} finally {
  await browser.close();
}
