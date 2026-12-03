import { launchBrowser } from './pw.mjs';
import { spawn } from 'node:child_process';
import { openRoom, openSettings } from './nav.mjs';

const ROOT = new URL('../', import.meta.url).pathname;
const PORT = 4177;
const SHOTS = new URL('./shots/', import.meta.url).pathname;

function assert(condition, message) {
  if (!condition) throw new Error('ASSERT: ' + message);
}

const server = spawn(process.execPath, [ROOT + 'scripts/serve.mjs', ROOT, String(PORT)], { stdio: 'ignore' });
await new Promise((resolve) => setTimeout(resolve, 500));
const browser = await launchBrowser();

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: 'light',
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await context.addInitScript(() => localStorage.setItem('muse-loom/onboarding/v1', '1'));
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'networkidle' });

  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const bg = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());

  assert((await theme()) === 'light', 'system light by default');
  await openSettings(page);
  await page.getByRole('button', { name: '浅色' }).click();
  assert((await theme()) === 'light', 'explicit light');
  await page.getByRole('button', { name: '深色' }).click();
  assert((await theme()) === 'dark', 'dark applied');
  await page.locator('#editor-font-size').evaluate((input) => {
    input.value = '22';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.locator('#preview-font-size').evaluate((input) => {
    input.value = '20';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert((await bg()) === '#14161a', 'dark tokens');
  const metaColor = await page.locator('meta[name="theme-color"]').getAttribute('content');
  assert(metaColor === '#14161a', 'meta theme-color updated');
  await page.screenshot({ path: SHOTS + '12-theme-dark.png' });

  await page.reload({ waitUntil: 'networkidle' });
  assert((await theme()) === 'dark', 'theme persists across reload');
  await openSettings(page);
  assert((await page.locator('#editor-font-size').inputValue()) === '22', 'editor font size persists');
  assert((await page.locator('#preview-font-size').inputValue()) === '20', 'preview font size persists');
  await page.getByRole('button', { name: '跟随系统' }).click();
  assert((await theme()) === 'light', 'back to system (light)');
  await openRoom(page, '中央书厅');
  await page.getByRole('button', { name: /新文档/ }).click();
  await page.locator('#doc-body').fill('字体大小测试正文');
  assert((await page.locator('#doc-body').evaluate((node) => getComputedStyle(node).fontSize)) === '22px', 'editor uses configured font size');
  await page.getByRole('button', { name: '预览' }).click();
  assert((await page.locator('.preview').evaluate((node) => getComputedStyle(node).fontSize)) === '20px', 'preview uses configured font size');

  // a dark-system context resolves to dark without any click
  const darkContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: 'dark',
    serviceWorkers: 'block',
  });
  const darkPage = await darkContext.newPage();
  await darkPage.addInitScript(() => localStorage.setItem('muse-loom/onboarding/v1', '1'));
  await darkPage.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'networkidle' });
  const darkTheme = await darkPage.evaluate(() => document.documentElement.dataset.theme);
  assert(darkTheme === 'dark', 'system dark honored');
  await darkContext.close();

  assert(errors.length === 0, 'no page errors: ' + errors.join(' | '));
  console.log('THEME OK: system/light/dark cycle, persistence, meta color');
  await context.close();
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
