import { launchBrowser } from './pw.mjs';
import { spawn } from 'node:child_process';
import { openSettings } from './nav.mjs';

const ROOT = new URL('../', import.meta.url).pathname;
const PORT = 4181;

function assert(condition, message) {
  if (!condition) throw new Error('ASSERT: ' + message);
}

const server = spawn(process.execPath, [ROOT + 'scripts/serve.mjs', ROOT, String(PORT)], { stdio: 'ignore' });
await new Promise((resolve) => setTimeout(resolve, 500));
const browser = await launchBrowser();

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    permissions: ['clipboard-read', 'clipboard-write'],
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'networkidle' });
  assert((await page.locator('.onboarding').count()) === 1, 'first launch shows onboarding');
  await page.getByRole('button', { name: '下一步' }).click();
  await page.getByRole('button', { name: '下一步' }).click();
  await page.getByRole('button', { name: '开始写作' }).click();
  await page.waitForTimeout(150);
  assert((await page.locator('#doc-title').count()) === 1, 'onboarding starts a document');
  assert((await page.locator('.onboarding').count()) === 0, 'onboarding dismissed');

  await page.reload({ waitUntil: 'networkidle' });
  assert((await page.locator('.onboarding').count()) === 0, 'onboarding does not repeat');

  await openSettings(page);
  await page.getByRole('button', { name: '展开账户与云端' }).click();
  await page.getByRole('button', { name: '登录 / 注册' }).click();
  assert((await page.locator('.sheet').innerText()).includes('服务器地址'), 'account sheet explains server setup');
  await page.getByRole('button', { name: '关闭' }).click();
  await page.getByRole('button', { name: '复制分享文案' }).click();
  await page.waitForTimeout(150);
  assert((await page.locator('#toast').innerText()).includes('分享文案已复制'), 'share text copied');

  await page.getByRole('button', { name: '重新查看使用引导' }).click();
  assert((await page.locator('.onboarding').count()) === 1, 'guide can be replayed');
  await page.getByRole('button', { name: '跳过' }).click();
  assert((await page.locator('.onboarding').count()) === 0, 'guide skip works');
  console.log('ONBOARDING OK: guide, replay, account placeholder, share copy');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
