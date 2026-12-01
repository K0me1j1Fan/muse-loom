import { launchBrowser } from './pw.mjs';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const SOURCE = new URL('../', import.meta.url).pathname;
const PORT = 4180;
const DIR = await mkdtemp(join(SOURCE, '..', '.pwa-update-'));
const APP = join(DIR, 'app');

function assert(condition, message) {
  if (!condition) throw new Error('ASSERT: ' + message);
}

await cp(SOURCE, APP, {
  recursive: true,
  filter: (path) => !path.includes('/tests/shots') && !path.includes('/node_modules'),
});

const server = spawn(process.execPath, [join(APP, 'scripts/serve.mjs'), APP, String(PORT)], {
  stdio: 'inherit',
});
await new Promise((resolve) => setTimeout(resolve, 500));

try {
  const browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await context.addInitScript(() => localStorage.setItem('muse-loom/onboarding/v1', '1'));
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));

  await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload({ waitUntil: 'networkidle' });
  const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
  assert(controlled, 'page is controlled by the service worker');
  assert((await page.locator('#brand').textContent()) === '织灵', 'first version loaded');

  // publish a new generation
  const swPath = join(APP, 'sw.js');
  const sw = await readFile(swPath, 'utf8');
  await writeFile(swPath, sw.replace(/const CACHE = 'muse-loom-v\d+';/, "const CACHE = 'muse-loom-v999';") + '\n// rev 2\n', 'utf8');
  const indexPath = join(APP, 'index.html');
  const html = await readFile(indexPath, 'utf8');
  await writeFile(indexPath, html.replace('</head>', '    <meta name="test-rev" content="2" />\n  </head>'), 'utf8');

  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('#update-banner:not([hidden])').waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: '刷新' }).click();
  await page.waitForTimeout(1500);
  await page.reload({ waitUntil: 'networkidle' });
  const rev = await page.locator('meta[name="test-rev"]').getAttribute('content');
  assert(rev === '2', 'new generation active after refresh');

  const dirty = await page.evaluate(async () => {
    const registrations = await navigator.serviceWorker.getRegistrations();
    return registrations.length;
  });
  assert(dirty === 1, 'single service worker registration');
  assert(errors.length === 0, 'no page errors: ' + errors.join(' | '));
  console.log('UPDATE OK: banner -> refresh -> new generation active');
  await browser.close();
} finally {
  server.kill('SIGTERM');
  await rm(DIR, { recursive: true, force: true });
}
