import { launchBrowser } from './pw.mjs';
import { mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { openRoom } from './nav.mjs';

const ROOT = new URL('../', import.meta.url).pathname;
const PORT = 4174;
const PAGE_URL = process.env.PWA_URL || 'http://127.0.0.1:' + PORT + '/';
const SHOTS = new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

function assert(condition, message) {
  if (!condition) throw new Error('ASSERT: ' + message);
}

let server = null;
if (!process.env.PWA_URL) {
  server = spawn(process.execPath, [ROOT + 'scripts/serve.mjs', ROOT, String(PORT)], { stdio: 'ignore' });
  await new Promise((resolve) => setTimeout(resolve, 500));
}

const browser = await launchBrowser();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  serviceWorkers: 'block',
  locale: 'zh-CN',
});
const page = await context.newPage();
await context.addInitScript(() => localStorage.setItem('muse-loom/onboarding/v1', '1'));
const errors = [];
const requests = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('request', (request) => requests.push(request.url()));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push('console: ' + message.text());
});

await page.goto(PAGE_URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(200);
assert((await page.locator('#brand').textContent()) === '织灵', 'brand rendered');
assert((await page.locator('#tabs').count()) === 0, 'no bottom tabs');

// install prompt surface
await page.evaluate(() => {
  const event = new Event('beforeinstallprompt');
  event.prompt = () => {
    window.__PROMPTED__ = true;
  };
  event.userChoice = Promise.resolve({ outcome: 'accepted' });
  window.dispatchEvent(event);
});
await page.waitForTimeout(100);
await page.getByRole('button', { name: '安装应用' }).click();
assert(await page.evaluate(() => window.__PROMPTED__ === true), 'install prompt invoked');

// lobby
assert((await page.locator('.room-hit').count()) >= 9, 'illustrated rooms rendered');
assert((await page.locator('.floor-scene').count()) === 2, 'two floors stacked');
assert((await page.locator('#view').innerText()).includes('星尘阁'), 'second floor room label');
await page.screenshot({ path: SHOTS + '00-lobby.png' });
await page.getByRole('button', { name: '国风' }).click();
assert((await page.locator('.house-scene').getAttribute('data-style')) === 'chinese', 'chinese lobby style');
await page.getByRole('button', { name: '欧式' }).click();

// empty state
await openRoom(page, '中央书厅');
assert((await page.locator('.empty b').first().textContent()).includes('还没有文档'), 'empty write state');

// create a document
await openRoom(page, '中央书厅');
await page.getByRole('button', { name: /新文档/ }).click();
await page.locator('#doc-title').fill('第一章 雨夜');
await page.locator('#doc-body').fill('# 雨夜\n\n林砚走进青瓦巷，铜铃没有响。');
assert((await page.locator('.book').count()) === 1, 'book spread rendered');
await page.screenshot({ path: SHOTS + '01-editor.png' });

// back and check list
await page.getByRole('button', { name: '返回' }).click();
assert((await page.locator('.card h3').first().textContent()) === '第一章 雨夜', 'doc card title');
await page.screenshot({ path: SHOTS + '02-write-list.png' });

// codex: create two entities
await openRoom(page, '设定档案馆');
await page.locator('#new-entity-name').fill('林砚');
await page.locator('#new-entity-type').selectOption('character');
await page.getByRole('button', { name: '创建' }).click();
await page.locator('#entity-summary').fill('青瓦巷长大的抄书匠。');
await page.locator('#profile-personality').fill('克制、记仇。');
await page.screenshot({ path: SHOTS + '03-entity-detail.png' });
await page.getByRole('button', { name: '返回' }).click();

await page.locator('#new-entity-name').fill('青瓦巷');
await page.locator('#new-entity-type').selectOption('place');
await page.getByRole('button', { name: '创建' }).click();
await page.getByRole('button', { name: '返回' }).click();
await page.locator('.list-item', { hasText: '林砚' }).first().click();
assert((await page.getByRole('button', { name: '添加关系' }).count()) === 1, 'relation add button uses icon label');
await page.getByRole('button', { name: '返回' }).click();
await page.screenshot({ path: SHOTS + '04-codex-list.png' });

// relations
await openRoom(page, '关系会客厅');
const names = await page.locator('#new-rel-from option').allTextContents();
assert(names.includes('林砚') && names.includes('青瓦巷'), 'relation targets available');
const fromValue = await page.locator('#new-rel-from option', { hasText: '林砚' }).getAttribute('value');
const toValue = await page.locator('#new-rel-to option', { hasText: '青瓦巷' }).getAttribute('value');
await page.locator('#new-rel-from').selectOption(fromValue);
await page.locator('#new-rel-to').selectOption(toValue);
await page.locator('#new-rel-kind').selectOption('居住于');
await page.getByRole('button', { name: '添加', exact: true }).click();
await page.waitForTimeout(150);
assert((await page.locator('.card').first().textContent()).includes('林砚 → 青瓦巷'), 'relation row');
await page.screenshot({ path: SHOTS + '05-relations.png' });
const kindOptions = await page.locator('#new-rel-kind option').allTextContents();
assert(kindOptions.includes('居住于'), 'character-place kinds include 居住于');
assert(!kindOptions.includes('师徒'), 'character-place excludes character-only kinds');
page.once('dialog', (dialog) => dialog.accept('契约'));
await page.getByRole('button', { name: '自定义关系类型' }).click();
await page.waitForTimeout(100);
assert((await page.locator('#new-rel-kind').inputValue()) === '契约', 'custom kind selected');
await page.getByRole('button', { name: '添加', exact: true }).click();
await page.waitForTimeout(150);
assert((await page.locator('#view').innerText()).includes('契约'), 'custom relation created');

// graph view
await page.getByRole('button', { name: '图谱' }).click();
await page.waitForTimeout(900);
const graphInfo = await page.evaluate(() => (window.__ML_GRAPH__ ? window.__ML_GRAPH__.debug() : null));
assert(graphInfo && graphInfo.nodes.length === 2, 'graph rendered two nodes');
const beforeZoom = graphInfo.view.k;
await page.getByRole('button', { name: '放大' }).click();
const afterZoom = (await page.evaluate(() => window.__ML_GRAPH__.debug())).view.k;
assert(afterZoom > beforeZoom, 'zoom button works');
await page.getByRole('button', { name: '适应' }).click();
await page.waitForTimeout(250);
await page.screenshot({ path: SHOTS + '10-graph.png' });
const fitted = await page.evaluate(() => window.__ML_GRAPH__.debug());
const linNode = fitted.nodes.find((node) => node.name === '林砚');
const box = await page.locator('#rel-graph').boundingBox();
await page.mouse.click(box.x + linNode.sx, box.y + linNode.sy);
await page.waitForTimeout(200);
assert((await page.locator('#entity-name').inputValue()) === '林砚', 'tap node opens entity');
await page.getByRole('button', { name: '返回' }).click();

// drag a node and persist positions
await openRoom(page, '关系会客厅');
if (!(await page.locator('#rel-graph').count())) {
  await page.getByRole('button', { name: '图谱' }).click();
}
await page.waitForTimeout(700);
const before = await page.evaluate(() => window.__ML_GRAPH__.debug());
const target = before.nodes.find((node) => node.name === '青瓦巷');
const canvasBox = await page.locator('#rel-graph').boundingBox();
await page.mouse.move(canvasBox.x + target.sx, canvasBox.y + target.sy);
await page.mouse.down();
await page.mouse.move(canvasBox.x + target.sx + 46, canvasBox.y + target.sy + 32, { steps: 6 });
await page.mouse.up();
await page.waitForTimeout(300);
const after = await page.evaluate(() => window.__ML_GRAPH__.debug());
const movedNode = after.nodes.find((node) => node.id === target.id);
assert(Math.abs(movedNode.x - target.x) > 10 || Math.abs(movedNode.y - target.y) > 10, 'node dragged');
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('muse-loom/pwa/positions') || '{}'));
assert(Boolean(stored[target.id]), 'positions persisted');

// list toggle still works
await page.getByRole('button', { name: '列表' }).click();
assert((await page.locator('.card').first().textContent()).includes('林砚 → 青瓦巷'), 'list toggle');

// timeline
await openRoom(page, '编年长廊');
await page.locator('#new-event-title').fill('铜铃易主');
await page.locator('#new-event-time').fill('world:2841-03-12');
await page.getByRole('button', { name: '添加', exact: true }).click();
await page.waitForTimeout(150);
assert((await page.locator('#event-title').inputValue()) === '铜铃易主', 'event detail opened');
await page.getByRole('button', { name: '返回' }).click();
assert((await page.locator('.card h3').first().textContent()) === '铜铃易主', 'event created');
await page.screenshot({ path: SHOTS + '06-timeline.png' });
await page.locator('#timeline-name').fill('铜历主线');
await page.locator('#timeline-name').press('Tab');
await page.locator('#timeline-era-name').fill('铜历');
await page.locator('#timeline-era-start').fill('world:2841-01-01');
await page.getByRole('button', { name: '＋ 纪元' }).click();
await page.waitForTimeout(100);
assert((await page.locator('#view').innerText()).includes('铜历'), 'era added');
await page.locator('.card', { hasText: '铜铃易主' }).first().click();
await page.locator('#event-title').waitFor();
await page.locator('.list-item input[type=checkbox]').first().check();
assert(await page.locator('.list-item input[type=checkbox]').first().isChecked(), 'participant checked');
await page.getByRole('button', { name: '返回' }).click();
await page.locator('#timeline-entity-search').fill('林砚');
await page.locator('.chip', { hasText: '林砚' }).last().click();
await page.waitForTimeout(100);
assert((await page.locator('.entity-timeline').innerText()).includes('铜铃易主'), 'entity timeline graph');

// entity <-> event timeline (participant already set above)
await openRoom(page, '设定档案馆');
await page.locator('.list-item', { hasText: '林砚' }).first().click();
assert((await page.locator('.card', { hasText: '铜铃易主' }).count()) >= 1, 'entity timeline shows event');
const timelineCard = page.locator('.card', { hasText: '铜铃易主' }).first();
await timelineCard.getByRole('button', { name: '+1 天' }).click();
await page.waitForTimeout(120);
await page.locator('.card', { hasText: '铜铃易主' }).first().getByRole('button', { name: '铜铃易主' }).click();
assert((await page.locator('#event-time').inputValue()) === 'world:2841-03-13', 'time nudged from entity timeline');
await page.getByRole('button', { name: '返回' }).click();
await openRoom(page, '编年长廊');
await page.locator('input.time-range').fill('0');
await page.waitForTimeout(100);
assert((await page.locator('#view').innerText()).includes('截至此刻 1 / 1'), 'time cursor works');
await page.screenshot({ path: SHOTS + '16-timeline.png' });

// writing context panel
await openRoom(page, '中央书厅');
await page.locator('.card', { hasText: '第一章 雨夜' }).first().click();
await page.getByRole('button', { name: '上下文' }).click();
assert((await page.locator('#doc-context').innerText()).includes('林砚'), 'context lists mentioned entity');
assert((await page.locator('#doc-context').innerText()).includes('铜铃易主'), 'context lists related event');
await page.getByRole('button', { name: '关闭上下文' }).click();
assert((await page.locator('#doc-context').count()) === 0, 'context closes');

// update check
await page.route('**/version.json*', (route) =>
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ version: '9.9.9', notes: '测试更新', android: 'https://example.test/a.apk', page: 'https://example.test/' }),
  }),
);
await page.getByRole('button', { name: '设置' }).click();
await page.getByRole('button', { name: '检查更新' }).click();
await page.waitForTimeout(300);
assert((await page.locator('.update-box').innerText()).includes('9.9.9'), 'update check finds newer version');

// persistence across reload
await page.reload({ waitUntil: 'networkidle' });
await openRoom(page, '中央书厅');
assert((await page.locator('.card h3').first().textContent()) === '第一章 雨夜', 'doc persisted');
const raw = await page.evaluate(() => localStorage.getItem('muse-loom/pwa/v1'));
assert(raw.includes('铜铃易主'), 'localStorage contains event');

// folders
await openRoom(page, '中央书厅');
await page.getByRole('button', { name: '＋', exact: true }).click();
await page.locator('#new-folder-name').fill('世界观');
await page.getByRole('button', { name: '创建' }).first().click();
await page.waitForTimeout(150);
assert((await page.locator('.chip', { hasText: '世界观' }).count()) === 1, 'folder chip created');
await page.screenshot({ path: SHOTS + '08-folders.png' });

// doc inside folder
await page.getByRole('button', { name: /新文档/ }).click();
await page.locator('#doc-title').fill('设定草稿');
const folderValue = await page.locator('#doc-folder').inputValue();
assert(folderValue !== '', 'editor folder preselected');
await page.getByRole('button', { name: '返回' }).click();
assert((await page.getByText('设定草稿').count()) === 1, 'doc in folder');

// filter by folder
await page.locator('.chip', { hasText: '未分类' }).click();
assert((await page.getByText('设定草稿').count()) === 0, 'doc hidden under 未分类');
await page.locator('.chip', { hasText: '世界观' }).click();
assert((await page.getByText('设定草稿').count()) === 1, 'doc visible under folder');

// delete doc -> trash -> restore
await page.locator('.card', { hasText: '设定草稿' }).click();
await page.getByRole('button', { name: '删除' }).click();
await page.waitForTimeout(120);
await page.locator('button[title="回收站"]').click();
assert((await page.locator('.card').first().textContent()).includes('设定草稿'), 'doc in trash');
await page.screenshot({ path: SHOTS + '09-trash.png' });
await page.getByRole('button', { name: '恢复' }).click();
await page.waitForTimeout(120);
await page.getByRole('button', { name: '返回' }).click();
await page.locator('.chip', { hasText: '世界观' }).click();
assert((await page.getByText('设定草稿').count()) === 1, 'doc restored');

// delete folder -> doc falls back to 未分类
await page.locator('.chip', { hasText: '世界观' }).locator('.chip-x').click();
await page.waitForTimeout(150);
assert((await page.locator('.chip', { hasText: '世界观' }).count()) === 0, 'folder removed');
await page.locator('.chip', { hasText: '未分类' }).click();
assert((await page.getByText('设定草稿').count()) === 1, 'doc falls back to 未分类');

// clear trash
await page.locator('button[title="回收站"]').click();
await page.getByRole('button', { name: '清空回收站' }).click();
await page.waitForTimeout(300);
await page.getByRole('button', { name: '再点一次确认清空' }).click();
await page.waitForTimeout(300);
await page.waitForTimeout(150);
const trashView = await page.locator('#view').innerText();
assert(trashView.includes('回收站是空的'), 'trash cleared, view=' + JSON.stringify(trashView));
await page.getByRole('button', { name: '返回' }).click();

// dark mode pass
const darkContext = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  colorScheme: 'dark',
  serviceWorkers: 'block',
});
const darkPage = await darkContext.newPage();
await darkPage.addInitScript(() => localStorage.setItem('muse-loom/onboarding/v1', '1'));
await darkPage.goto(PAGE_URL, { waitUntil: 'networkidle' });
await openRoom(darkPage, '中央书厅');
await darkPage.getByRole('button', { name: /新文档/ }).click();
await darkPage.locator('#doc-title').fill('暗色下的第一段');
await darkPage.locator('#doc-body').fill('夜色像墨，慢慢渗进纸里。');
await darkPage.screenshot({ path: SHOTS + '07-dark.png' });
const bg = await darkPage.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
assert(bg === '#14161a', 'dark tokens applied');
await darkContext.close();

assert(errors.length === 0, 'no page errors, got: ' + errors.join(' | '));
const external = requests.filter((url) => !url.startsWith(PAGE_URL) && !url.startsWith('data:') && !url.startsWith('blob:'));
assert(external.length === 0, 'no external requests, got: ' + external.join(', '));
console.log('UI OK: 4 tabs, doc, 2 entities, relation, event, reload persistence');
await browser.close();
if (server) server.kill('SIGTERM');
