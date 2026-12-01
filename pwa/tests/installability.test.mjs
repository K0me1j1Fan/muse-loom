import { launchBrowser } from './pw.mjs';
import { spawn } from 'node:child_process';

const ROOT = new URL('../', import.meta.url).pathname;
const PORT = 4178;

function assert(condition, message) {
  if (!condition) throw new Error('ASSERT: ' + message);
}

const server = spawn(process.execPath, [ROOT + 'scripts/serve.mjs', ROOT, String(PORT)], { stdio: 'ignore' });
await new Promise((resolve) => setTimeout(resolve, 500));
const browser = await launchBrowser();

try {
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    serviceWorkers: 'allow',
  });
  const page = await context.newPage();
  await context.addInitScript(() => localStorage.setItem('muse-loom/onboarding/v1', '1'));
  await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);

  const client = await context.newCDPSession(page);
  await client.send('Page.enable');
  const result = await client.send('Page.getInstallabilityErrors');
  const blocking = (result.installabilityErrors || []).filter((error) => error.errorId !== 'in-incognito');
  assert(blocking.length === 0, 'no installability errors: ' + JSON.stringify(blocking));

  const state = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return {
      scope: registration.scope,
      active: registration.active && registration.active.state,
      controller: Boolean(navigator.serviceWorker.controller),
      manifest: document.querySelector('link[rel=manifest]')?.href,
    };
  });
  assert(state.active === 'activated', 'service worker activated');
  assert(state.controller, 'service worker controls the page');
  assert(state.manifest.includes('manifest.webmanifest'), 'manifest linked');
  console.log('INSTALLABILITY OK: manifest + SW criteria pass');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
