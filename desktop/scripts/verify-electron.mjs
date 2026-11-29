/**
 * Launch the packaged Linux app under a private Xvfb, then verify the real UI
 * through Electron's DevTools protocol (Playwright connectOverCDP).
 */
import { spawn } from 'node:child_process';
import { mkdir, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = new URL('../../', import.meta.url).pathname;
const APP = join(ROOT, 'dist-electron', 'MuseLoom-linux-x64', 'MuseLoom');
const XVFB = join(ROOT, '.x11', 'root', 'usr', 'bin', 'Xvfb');
const PORT = 9231;
const USER_DATA = join(ROOT, '.electron-userdata-verify');
const SHOTS = join(ROOT, 'pwa', 'tests', 'shots');
const LOG = join(ROOT, 'dist-electron', 'verify-app.log');

function assert(condition, message) {
  if (!condition) throw new Error('ASSERT: ' + message);
}

await mkdir('/tmp/.X11-unix', { recursive: true });
await mkdir(SHOTS, { recursive: true });
await rm(USER_DATA, { recursive: true, force: true });

const xvfb = spawn(XVFB, [':99', '-screen', '0', '1280x900x24'], { stdio: 'ignore' });
await sleep(1200);

const app = spawn(APP, ['--no-sandbox', '--disable-gpu', '--remote-debugging-port=' + PORT, '--user-data-dir=' + USER_DATA], {
  env: { ...process.env, DISPLAY: ':99' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let appLog = '';
app.stdout.on('data', (chunk) => (appLog += chunk));
app.stderr.on('data', (chunk) => (appLog += chunk));

async function endpointReady() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const response = await fetch('http://127.0.0.1:' + PORT + '/json/version');
      if (response.ok) return true;
    } catch (error) {
      // not ready yet
    }
    await sleep(500);
  }
  return false;
}

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '/home/k0me1j1fan/.npm-global/lib/node_modules/@playwright/cli/node_modules/playwright/index.mjs');

try {
  assert(await endpointReady(), 'electron devtools endpoint did not start\n' + appLog.slice(0, 2000));
  const browser = await chromium.connectOverCDP('http://127.0.0.1:' + PORT);
  const contexts = browser.contexts();
  const pages = contexts.flatMap((context) => context.pages());
  const page = pages.find((item) => item.url().includes('app.html')) || pages[0];
  assert(page, 'no Electron page');
  await page.waitForLoadState('load');
  await sleep(500);
  assert((await page.locator('#brand').textContent()) === '织灵', 'brand rendered in Electron');
  assert((await page.locator('#tabs button').count()) === 4, 'four tabs in Electron');

  await page.getByRole('button', { name: /新文档/ }).click();
  await page.locator('#doc-title').fill('Electron 单机应用');
  await page.locator('#doc-body').fill('双击 MuseLoom.exe / MuseLoom 就能写，不需要服务器。');
  await page.getByRole('button', { name: '返回' }).click();
  assert((await page.getByText('Electron 单机应用').count()) === 1, 'document created in Electron');

  await page.getByRole('button', { name: '主题：跟随系统' }).click();
  await page.getByRole('button', { name: '主题：浅色' }).click();
  assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'theme toggle in Electron');
  await page.screenshot({ path: join(SHOTS, '14-electron.png') });

  await page.reload();
  await sleep(400);
  assert((await page.getByText('Electron 单机应用').count()) === 1, 'data persists in Electron profile');
  console.log('ELECTRON OK: packaged app boots, creates a doc, toggles theme, persists');
  await browser.close();
} finally {
  app.kill('SIGTERM');
  xvfb.kill('SIGTERM');
  await rm(USER_DATA, { recursive: true, force: true });
}
