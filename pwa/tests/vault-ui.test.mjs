import { launchBrowser } from './pw.mjs';
import { spawn } from 'node:child_process';
import { openRoom } from './nav.mjs';

const ROOT = new URL('../', import.meta.url).pathname;
const PORT = 4176;
const SHOTS = new URL('./shots/', import.meta.url).pathname;

function assert(condition, message) {
  if (!condition) throw new Error('ASSERT: ' + message);
}

const server = spawn(process.execPath, [ROOT + 'scripts/serve.mjs', ROOT, String(PORT)], { stdio: 'ignore' });
await new Promise((resolve) => setTimeout(resolve, 500));

const browser = await launchBrowser();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  serviceWorkers: 'block',
  locale: 'zh-CN',
});
await context.addInitScript(() => {
  const files = {};
  window.__VAULT_FS__ = files;
  function dir(path) {
    return {
      async getDirectoryHandle(name) {
        return dir(path ? path + '/' + name : name);
      },
      async getFileHandle(name, options = {}) {
        const key = path ? path + '/' + name : name;
        if (!(key in files) && !options.create) {
          throw new DOMException('not found', 'NotFoundError');
        }
        return {
          async getFile() {
            return new File([files[key] ?? ''], name);
          },
          async createWritable() {
            return {
              async write(value) {
                files[key] = String(value);
              },
              async close() {},
            };
          },
        };
      },
    };
  }
  window.showDirectoryPicker = async () => dir('');
});

const page = await context.newPage();
await context.addInitScript(() => localStorage.setItem('muse-loom/onboarding/v1', '1'));
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));

try {
  await page.goto('http://127.0.0.1:' + PORT + '/', { waitUntil: 'networkidle' });

  await openRoom(page, '中央书厅');
  await page.getByRole('button', { name: /新文档/ }).click();
  await page.locator('#doc-title').fill('库测试');
  await page.locator('#doc-body').fill('写进文件夹的一段。');
  await page.getByRole('button', { name: '返回' }).click();

  await page.getByRole('button', { name: '设置' }).click();
  await page.getByRole('button', { name: '导出到文件夹' }).click();
  await page.waitForTimeout(400);

  const keys = await page.evaluate(() => Object.keys(window.__VAULT_FS__));
  assert(keys.includes('project.json'), 'project.json written, got ' + keys.join(','));
  assert(keys.some((key) => key.startsWith('文档/') && key.endsWith('.md')), 'markdown written');
  assert(keys.some((key) => key.startsWith('设定/')), 'metadata written');
  const exported = await page.evaluate(() => JSON.parse(window.__VAULT_FS__['project.json']));
  assert(exported.docs[0].title === '库测试', 'project.json carries the doc');
  await page.screenshot({ path: SHOTS + '11-vault.png' });

  // import a different vault
  const payload = {
    schemaVersion: 1,
    project: { name: '导入的世界' },
    timelines: [{ id: 'tl_main', name: '主线', isMain: true }],
    folders: [],
    docs: [{ id: 'doc_imported', title: '导入的文档', body: '来自文件夹', status: 'draft' }],
    entities: [],
    relations: [],
    events: [],
    snippets: [],
  };
  await page.evaluate((data) => {
    window.__VAULT_FS__['project.json'] = JSON.stringify(data);
  }, payload);
  await page.getByRole('button', { name: '设置' }).click();
  await page.getByRole('button', { name: '从文件夹导入' }).click();
  await page.waitForTimeout(400);
  assert((await page.locator('.card h3').first().textContent()) === '导入的文档', 'vault imported');
  assert(errors.length === 0, 'no page errors: ' + errors.join(' | '));
  console.log('VAULT OK: export files + import project.json');
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
