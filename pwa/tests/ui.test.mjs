import { launchBrowser } from './pw.mjs';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { openMore, openRoom, openSettings, openTrash } from './nav.mjs';

const ROOT = new URL('../', import.meta.url).pathname;
const PORT = 4174;
const PAGE_URL = process.env.PWA_URL || 'http://127.0.0.1:' + PORT + '/';
const SHOTS = new URL('./shots/', import.meta.url).pathname;
const PACKAGE_VERSION = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version;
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
assert((await page.locator('#tabs button').count()) === 4, 'four bottom tabs');
assert(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), 'mobile has no horizontal overflow');

await openMore(page);
assert((await page.locator('#appbar-menu').innerText()).includes('导出 JSON'), 'more menu contains data actions');
await page.screenshot({ path: SHOTS + '18-more-menu.png' });
await page.keyboard.press('Escape');
assert((await page.locator('#appbar-menu').count()) === 0, 'Escape closes more menu');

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

// bottom navigation restored
assert((await page.locator('#tabs button').count()) === 4, 'four bottom tabs');

// empty state
await openRoom(page, '中央书厅');
assert((await page.locator('.empty b').first().textContent()).includes('还没有文档'), 'empty write state');

// create a document
await openRoom(page, '中央书厅');
await page.getByRole('button', { name: /新文档/ }).click();
await page.locator('#doc-title').fill('示例文档');
await page.locator('#doc-body').fill('# 某日\n\n某人物走进某地点，某物品没有响。');
assert((await page.locator('.book').count()) === 1, 'book spread rendered');
assert(await page.locator('.mobile-cover').isVisible(), 'first mobile page keeps cover header');
assert(!(await page.locator('.book-page.left').innerText()).includes('这一页还空着'), 'first page does not show empty left page');
await page.locator('.book-page.right').waitFor();
const mobilePageHeight = await page.locator('.book-page.right').evaluate((node) => node.getBoundingClientRect().height);
assert(mobilePageHeight === 560, 'mobile pages keep a fixed height: ' + mobilePageHeight);
await page.screenshot({ path: SHOTS + '01-editor.png' });

// back and check list
await page.getByRole('button', { name: '返回' }).click();
assert((await page.locator('.card h3').first().textContent()) === '示例文档', 'doc card title');
await page.locator('.card.tap').first().focus();
await page.keyboard.press('Enter');
assert((await page.locator('#doc-title').inputValue()) === '示例文档', 'keyboard opens document card');
await page.getByRole('button', { name: '返回' }).click();
await page.screenshot({ path: SHOTS + '02-write-list.png' });

// codex: create two entities
await openRoom(page, '设定档案馆');
await page.getByRole('button', { name: /新设定/ }).click();
assert((await page.locator('#new-entity-type option[value="character"]').textContent()) === '角色', 'character type is labelled role');
await page.locator('#new-entity-name').fill('某人物');
await page.locator('#new-entity-type').selectOption('character');
await page.getByRole('button', { name: '创建' }).click();
await page.locator('#entity-summary').fill('某地点长大的抄书匠。');
await page.locator('#profile-personality').fill('克制、记仇。');
await page.screenshot({ path: SHOTS + '03-entity-detail.png' });
await page.getByRole('button', { name: '返回' }).click();

await page.getByRole('button', { name: /新设定/ }).click();
await page.locator('#new-entity-name').fill('某地点');
await page.locator('#new-entity-type').selectOption('place');
await page.getByRole('button', { name: '创建' }).click();
await page.getByRole('button', { name: '返回' }).click();
assert((await page.locator('#view').evaluate((node) => node.scrollTop)) === 0, 'detail back resets scroll');
await page.locator('.list-item', { hasText: '某人物' }).first().click();
assert((await page.getByRole('button', { name: '添加关系' }).count()) === 1, 'relation add button uses icon label');
await page.getByRole('button', { name: '返回' }).click();
await page.screenshot({ path: SHOTS + '04-codex-list.png' });

// relations
await openRoom(page, '关系会客厅');
const names = await page.locator('#new-rel-from option').allTextContents();
assert(names.includes('某人物') && names.includes('某地点'), 'relation targets available');
const fromValue = await page.locator('#new-rel-from option', { hasText: '某人物' }).getAttribute('value');
await page.locator('#new-rel-from').selectOption(fromValue);
await page.locator('.target-option', { hasText: '某地点' }).getByRole('checkbox').check();
assert((await page.locator('.relation-parent-pane').innerText()).includes('父实体'), 'parent entity box rendered');
assert((await page.locator('.relation-child-pane').innerText()).includes('子实体'), 'child entity box rendered');
await page.locator('#view').evaluate((node) => { node.scrollTop = 0; });
await page.screenshot({ path: SHOTS + '21-relation-builder.png' });
await page.locator('.relation-confirm-kind').selectOption('居住于');
await page.getByRole('button', { name: '确认建立关系' }).click();
await page.waitForTimeout(150);
assert((await page.locator('.card').first().textContent()).includes('某人物 → 某地点'), 'relation row');
await page.screenshot({ path: SHOTS + '05-relations.png' });
await page.locator('.target-option', { hasText: '某地点' }).getByRole('checkbox').check();
const kindOptions = await page.locator('.relation-confirm-kind option').allTextContents();
assert(kindOptions.includes('居住于'), 'role-place kinds include 居住于');
assert(!kindOptions.includes('师徒'), 'role-place excludes role-only kinds');
page.once('dialog', (dialog) => dialog.accept('契约'));
await page.getByRole('button', { name: '自定义关系类型' }).click();
await page.waitForTimeout(100);
assert((await page.locator('.relation-confirm-kind').inputValue()) === '契约', 'custom kind selected');
await page.getByRole('button', { name: '确认建立关系' }).click();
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
const linNode = fitted.nodes.find((node) => node.name === '某人物');
const box = await page.locator('#rel-graph').boundingBox();
await page.mouse.click(box.x + linNode.sx, box.y + linNode.sy);
await page.waitForTimeout(200);
assert((await page.locator('#entity-name').inputValue()) === '某人物', 'tap node opens entity');
await page.getByRole('button', { name: '返回' }).click();

// drag a node and persist positions
await openRoom(page, '关系会客厅');
if (!(await page.locator('#rel-graph').count())) {
  await page.getByRole('button', { name: '图谱' }).click();
}
await page.waitForTimeout(700);
const before = await page.evaluate(() => window.__ML_GRAPH__.debug());
const target = before.nodes.find((node) => node.name === '某地点');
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
assert((await page.locator('.card').first().textContent()).includes('某人物 → 某地点'), 'list toggle');

// batch organization members + secondary filters
await openRoom(page, '设定档案馆');
for (const [name, type] of [['某组织', 'organization'], ['某同伴', 'character'], ['另一同伴', 'character']]) {
  await page.getByRole('button', { name: /新设定/ }).click();
  await page.locator('#new-entity-name').fill(name);
  await page.locator('#new-entity-type').selectOption(type);
  await page.getByRole('button', { name: '创建' }).click();
  await page.getByRole('button', { name: '返回' }).click();
}

await openRoom(page, '关系会客厅');
const beforeBatch = JSON.parse(await page.evaluate(() => localStorage.getItem('muse-loom/pwa/v1')));
await page.locator('#relation-source-query').fill('某组织');
const organizationId = await page.locator('#new-rel-from option', { hasText: '某组织' }).getAttribute('value');
await page.locator('#new-rel-from').selectOption(organizationId);
await page.locator('#relation-target-type').selectOption('character');
await page.locator('.target-option', { hasText: '某人物' }).getByRole('checkbox').check();
await page.locator('.target-option', { hasText: '某同伴' }).getByRole('checkbox').check();
await page.locator('.target-option', { hasText: '另一同伴' }).getByRole('checkbox').check();
assert((await page.locator('#relation-batch-kind').count()) === 1, 'same-type children expose batch relation control');
assert((await page.locator('#relation-batch-kind option').allTextContents()).includes('隶属'), 'organization-role batch includes 隶属');
await page.locator('#relation-batch-kind').selectOption('隶属');
await page.getByRole('button', { name: '应用到所有子实体' }).click();
assert((await page.locator('.relation-confirm-kind').evaluateAll((nodes) => nodes.every((node) => node.value === '隶属'))), 'batch relation applies to every child');
await page.getByRole('button', { name: '确认建立关系' }).click();
await page.waitForTimeout(200);
const afterBatch = JSON.parse(await page.evaluate(() => localStorage.getItem('muse-loom/pwa/v1')));
const newOrgRelations = afterBatch.relations.filter((relation) => !beforeBatch.relations.some((old) => old.id === relation.id));
assert(newOrgRelations.length >= 3, 'batch adds multiple organization relations');
assert(newOrgRelations.filter((relation) => relation.from === organizationId).every((relation) => relation.kind === '隶属'), 'all batched role relations use 隶属');
assert(afterBatch.relations.some((relation) => relation.id === beforeBatch.relations[0].id && relation.kind === beforeBatch.relations[0].kind), 'batch keeps historical relations unchanged');
assert((await page.locator('#view').innerText()).includes('某组织 → 某同伴'), 'batch relation rows rendered');

await page.locator('#relation-target-type').selectOption('all');
await page.locator('.target-option', { hasText: '某同伴' }).getByRole('checkbox').check();
await page.locator('.target-option', { hasText: '某地点' }).getByRole('checkbox').check();
assert((await page.locator('#relation-batch-kind').count()) === 0, 'different child types do not allow batch relation');
await page.locator('.target-option', { hasText: '某同伴' }).getByRole('checkbox').uncheck();
await page.locator('.target-option', { hasText: '某地点' }).getByRole('checkbox').uncheck();

await page.locator('#relation-target-organization').selectOption(organizationId);
assert((await page.locator('.target-option', { hasText: '某地点' }).count()) === 0, 'organization filter excludes unrelated entity');
assert((await page.locator('.target-option', { hasText: '某同伴' }).count()) === 1, 'organization filter keeps linked entity');
await page.locator('#relation-target-query').fill('另一同伴');
assert((await page.locator('.target-option').count()) === 1, 'second-level search narrows organization candidates');

await openRoom(page, '设定档案馆');
await page.locator('.list-item', { hasText: '某人物' }).first().click();
await page.locator('#entity-relation-organization').selectOption(organizationId);
assert((await page.locator('.target-option', { hasText: '某同伴' }).count()) === 1, 'entity detail supports organization filter');
assert((await page.locator('.target-option', { hasText: '某地点' }).count()) === 0, 'entity detail filter excludes unrelated entity');
await page.getByRole('button', { name: '返回' }).click();

// timeline
await openRoom(page, '编年长廊');
await page.locator('#new-event-title').fill('某事件');
await page.locator('#new-event-time').fill('world:2841-03-12');
await page.getByRole('button', { name: '添加', exact: true }).click();
await page.waitForTimeout(150);
assert((await page.locator('#event-title').inputValue()) === '某事件', 'event detail opened');
await page.getByRole('button', { name: '返回' }).click();
assert((await page.locator('.card h3').first().textContent()) === '某事件', 'event created');
await page.screenshot({ path: SHOTS + '06-timeline.png' });
await page.locator('#timeline-name').fill('某时间线');
await page.locator('#timeline-name').press('Tab');
await page.locator('#timeline-era-name').fill('某纪元');
await page.locator('#timeline-era-start').fill('world:2841-01-01');
await page.getByRole('button', { name: '＋ 纪元' }).click();
await page.waitForTimeout(100);
assert((await page.locator('#view').innerText()).includes('某纪元'), 'era added');
await page.locator('.card', { hasText: '某事件' }).first().click();
await page.locator('#event-title').waitFor();
await page.locator('.list-item input[type=checkbox]').first().check();
assert(await page.locator('.list-item input[type=checkbox]').first().isChecked(), 'participant checked');
await page.getByRole('button', { name: '返回' }).click();
await page.locator('#timeline-entity-search').fill('某人物');
await page.locator('.chip', { hasText: '某人物' }).last().click();
await page.waitForTimeout(100);
assert((await page.locator('.entity-timeline').innerText()).includes('某事件'), 'entity timeline graph');

// entity <-> event timeline (participant already set above)
await openRoom(page, '设定档案馆');
await page.locator('.list-item', { hasText: '某人物' }).first().click();
assert((await page.locator('.card', { hasText: '某事件' }).count()) >= 1, 'entity timeline shows event');
const timelineCard = page.locator('.card', { hasText: '某事件' }).first();
await timelineCard.getByRole('button', { name: '+1 天' }).click();
await page.waitForTimeout(120);
await page.locator('.card', { hasText: '某事件' }).first().getByRole('button', { name: '某事件' }).click();
assert((await page.locator('#event-time').inputValue()) === 'world:2841-03-13', 'time nudged from entity timeline');
await page.getByRole('button', { name: '返回' }).click();
await openRoom(page, '编年长廊');
await page.locator('input.time-range').fill('0');
await page.waitForTimeout(100);
assert((await page.locator('#view').innerText()).includes('截至此刻 1 / 1'), 'time cursor works');
await page.screenshot({ path: SHOTS + '16-timeline.png' });

// writing context panel
await openRoom(page, '中央书厅');
await page.locator('.card', { hasText: '示例文档' }).first().click();
await page.getByRole('button', { name: '上下文' }).click();
assert((await page.locator('#doc-context').innerText()).includes('某人物'), 'context lists mentioned entity');
assert((await page.locator('#doc-context').innerText()).includes('某事件'), 'context lists related event');
await page.getByRole('button', { name: '关闭上下文' }).click();
assert((await page.locator('#doc-context').count()) === 0, 'context closes');

// JSON export + update check
let mockVersion = '9.9.9';
await page.route('**/version.json*', (route) =>
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      version: mockVersion,
      notes: '测试更新',
      android: 'https://example.test/a.apk',
      windows: 'https://example.test/setup.exe',
      linux: 'https://example.test/update.AppImage',
      page: 'https://example.test/',
    }),
  }),
);
await context.route('https://example.test/**', (route) => route.fulfill({ status: 200, body: 'ok' }));
await openSettings(page);
const downloadPromise = page.waitForEvent('download');
await page.getByRole('button', { name: '导出 JSON', exact: true }).click();
const download = await downloadPromise;
assert(download.suggestedFilename().endsWith('.json'), 'JSON export starts a download');
const exportedJson = JSON.parse(await readFile(await download.path(), 'utf8'));
assert(exportedJson.docs.some((doc) => doc.title === '示例文档'), 'downloaded JSON contains documents');
assert(exportedJson.relations.some((relation) => relation.id === beforeBatch.relations[0].id), 'downloaded JSON contains historical relations');

const storageBeforeUpdate = await page.evaluate(() => localStorage.getItem('muse-loom/pwa/v1'));
await page.getByRole('button', { name: '检查更新' }).click();
await page.waitForTimeout(300);
assert((await page.locator('.update-box').innerText()).includes('9.9.9'), 'update check finds newer version');
const popupPromise = context.waitForEvent('page');
await page.getByRole('button', { name: '下载更新' }).click();
const popup = await popupPromise;
await popup.waitForLoadState('domcontentloaded');
assert(popup.url() === 'https://example.test/update.AppImage', 'update button opens platform download URL');
assert((await page.evaluate(() => localStorage.getItem('muse-loom/pwa/v1'))) === storageBeforeUpdate, 'update check does not alter local data');
mockVersion = PACKAGE_VERSION;
await page.getByRole('button', { name: '检查更新' }).click();
await page.waitForTimeout(300);
assert((await page.locator('.update-box').count()) === 0, 'latest version clears stale update prompt');
await popup.close();

// persistence across reload
await page.reload({ waitUntil: 'networkidle' });
await openRoom(page, '中央书厅');
assert((await page.locator('.card h3').first().textContent()) === '示例文档', 'doc persisted');
const raw = await page.evaluate(() => localStorage.getItem('muse-loom/pwa/v1'));
assert(raw.includes('某事件'), 'localStorage contains event');

// folders
await openRoom(page, '中央书厅');
await page.getByRole('button', { name: '新建文件夹' }).click();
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
await openTrash(page);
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
await openTrash(page);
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

// desktop workbench
const desktopContext = await browser.newContext({
  viewport: { width: 1100, height: 760 },
  deviceScaleFactor: 1,
  serviceWorkers: 'block',
  locale: 'zh-CN',
});
const desktopPage = await desktopContext.newPage();
await desktopPage.addInitScript(() => localStorage.setItem('muse-loom/onboarding/v1', '1'));
const desktopErrors = [];
desktopPage.on('pageerror', (error) => desktopErrors.push(String(error)));
await desktopPage.goto(PAGE_URL, { waitUntil: 'networkidle' });
assert(await desktopPage.locator('#side-nav').isVisible(), 'desktop side navigation visible');
assert(!(await desktopPage.locator('#tabs').isVisible()), 'bottom tabs hidden on desktop');
assert(!(await desktopPage.locator('#more-menu-button').isVisible()), 'mobile menu hidden on desktop');
await desktopPage.locator('#side-nav').getByRole('button', { name: '设置', exact: true }).click();
assert((await desktopPage.locator('#side-nav').getByRole('button', { name: '设置', exact: true }).getAttribute('aria-current')) === 'page', 'desktop settings nav is active');
assert((await desktopPage.locator('#view').innerText()).includes('展开账户与云端'), 'settings advanced section collapsed by default');
const desktopOverflow = await desktopPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
assert(!desktopOverflow, 'desktop has no horizontal overflow');
await desktopPage.screenshot({ path: SHOTS + '17-desktop-settings.png' });
await desktopPage.locator('#side-nav').getByRole('button', { name: '写作', exact: true }).click();
await desktopPage.getByRole('button', { name: /新文档/ }).click();
assert(await desktopPage.locator('.book-page.left').isVisible(), 'desktop book left page visible');
assert(await desktopPage.locator('.book-page.right').isVisible(), 'desktop book right page visible');
assert(await desktopPage.locator('.book-page.left .page-cover').isVisible(), 'desktop first page shows document cover');
assert(await desktopPage.locator('.book-controls').isVisible(), 'desktop book pagination visible');
assert((await desktopPage.locator('.book-controls').innerText()).includes('第 1 / 1 页'), 'desktop book pagination has real page counts: ' + (await desktopPage.locator('.book-controls').innerText()));
await desktopPage.locator('#doc-title').fill('桌面双页');
await desktopPage.locator('#doc-body').fill('左侧预览，右侧编辑。');
assert((await desktopPage.locator('#doc-stats').innerText()).includes('10 字'), 'desktop editor saves character count: ' + (await desktopPage.locator('#doc-stats').innerText()));
await desktopPage.screenshot({ path: SHOTS + '24-cover-first-page.png' });
const desktopPageBox = await desktopPage.locator('.book-page.right').boundingBox();
assert(desktopPageBox.height === 620, 'desktop pages keep a fixed height');
await desktopPage.locator('#doc-body').fill('长文分页'.repeat(220));
assert(/第 1 \/ ([2-9]|[1-9][0-9]) 页/.test(await desktopPage.locator('#book-page-total').innerText()), 'long page content updates page count');
assert(!(await desktopPage.locator('#book-next').isDisabled()), 'next page enables after overflow pagination');
await desktopPage.locator('#book-next').click();
assert((await desktopPage.locator('.book-page-label').last().innerText()) === '第 2 页', 'next page opens second editable page');
await desktopPage.locator('#book-prev').click();
await desktopPage.waitForTimeout(100);
assert((await desktopPage.locator('#book-page-total').innerText()).startsWith('第 1 /'), 'previous page returns to cover spread');
await desktopPage.screenshot({ path: SHOTS + '19-desktop-editor.png' });
assert(desktopErrors.length === 0, 'no desktop page errors: ' + desktopErrors.join(' | '));
await desktopContext.close();

// tablet breakpoint retains the mobile navigation
const tabletContext = await browser.newContext({
  viewport: { width: 768, height: 900 },
  deviceScaleFactor: 1,
  serviceWorkers: 'block',
  locale: 'zh-CN',
});
const tabletPage = await tabletContext.newPage();
await tabletPage.addInitScript(() => localStorage.setItem('muse-loom/onboarding/v1', '1'));
await tabletPage.goto(PAGE_URL, { waitUntil: 'networkidle' });
assert(!(await tabletPage.locator('#side-nav').isVisible()), 'tablet side navigation hidden');
assert(await tabletPage.locator('#tabs').isVisible(), 'tablet bottom navigation visible');
assert(!(await tabletPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), 'tablet has no horizontal overflow');
await tabletPage.screenshot({ path: SHOTS + '20-tablet.png' });
await tabletContext.close();

// text import asks for naming, folder and indentation before creating a document
const importContext = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  serviceWorkers: 'block',
  locale: 'zh-CN',
});
const importPage = await importContext.newPage();
await importContext.addInitScript(() => localStorage.setItem('muse-loom/onboarding/v1', '1'));
await importPage.goto(PAGE_URL, { waitUntil: 'networkidle' });
await openRoom(importPage, '中央书厅');
assert(await importPage.getByText('导入文档').isVisible(), 'import document action sits beside new document');
await importPage.locator('#doc-import-file').setInputFiles({
  name: '导入样例.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('# 标题\n\n第一段正文\n\n第二段正文', 'utf8'),
});
await importPage.locator('.import-sheet').waitFor();
const importHeading = await importPage.locator('.import-sheet h2').evaluate((node) => ({
  text: node.textContent,
  whiteSpace: getComputedStyle(node).whiteSpace,
  width: node.getBoundingClientRect().width,
  height: node.getBoundingClientRect().height,
}));
assert(importHeading.text === '导入文本文档' && importHeading.whiteSpace === 'nowrap', 'import sheet heading stays horizontal');
assert(importHeading.width > 100 && importHeading.height < 32, 'import sheet heading is one line: ' + JSON.stringify(importHeading));
assert((await importPage.locator('.import-sheet .icon-btn').evaluate((node) => node.getBoundingClientRect().width)) <= 40, 'import close button stays compact');
await importPage.screenshot({ path: SHOTS + '25-import-sheet.png' });
assert((await importPage.locator('#import-doc-title').inputValue()) === '导入样例', 'import uses filename as default document name');
const importStorageBeforeCreate = await importPage.evaluate(() => localStorage.getItem('muse-loom/pwa/v1'));
assert(importStorageBeforeCreate === null || JSON.parse(importStorageBeforeCreate).docs.length === 0, 'import does not create before confirmation');
assert((await importPage.locator('.import-preview').innerText()).includes('第一段正文'), 'import preview shows parsed text');
await importPage.locator('#import-auto-indent').check();
await importPage.getByRole('button', { name: '创建文档' }).click();
await importPage.waitForTimeout(150);
assert((await importPage.locator('#doc-title').inputValue()) === '导入样例', 'imported document opens with chosen name');
assert((await importPage.locator('#doc-body').inputValue()).startsWith('# 标题\n\n\u3000\u3000第一段正文'), 'auto indent affects ordinary paragraphs only');
assert(await importPage.locator('.mobile-cover').isVisible(), 'mobile first page keeps cover header');
assert(!(await importPage.locator('.book-page.left').isVisible()), 'mobile hides desktop cover page');
await importPage.screenshot({ path: SHOTS + '23-import-document.png' });
await importContext.close();

// document recognition proposes editable entities before writing data
const recognitionContext = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  serviceWorkers: 'block',
  locale: 'zh-CN',
});
const recognitionPage = await recognitionContext.newPage();
await recognitionContext.addInitScript(() => {
  localStorage.setItem('muse-loom/onboarding/v1', '1');
  localStorage.setItem('muse-loom/pwa/v1', JSON.stringify({
    schemaVersion: 1,
    project: { name: '识别测试世界' },
    timelines: [{ id: 'tl_main', name: '主线', isMain: true, eras: [] }],
    folders: [],
    docs: [],
    entities: [{ id: 'ent_existing_tingyan', type: 'character', name: '庭砚', aliases: ['庭大哥'], summary: '', profile: {}, attributes: {}, scope: { level: 'world' } }],
    relations: [],
    relationKinds: {},
    events: [],
    snippets: [],
  }));
});
await recognitionPage.goto(PAGE_URL, { waitUntil: 'networkidle' });
await openRoom(recognitionPage, '中央书厅');
await recognitionPage.getByRole('button', { name: /新文档/ }).click();
await recognitionPage.locator('#doc-title').fill('识别测试');
await recognitionPage.locator('#doc-body').fill([
  '彩华医院 重症监护室',
  '临山镇区',
  '庭砚走进彩华医院，手里握着名叫咎因的剑。',
  '庭砚看见林星灿，林星灿说：“先别动。”',
  '班主任刘枫然赶到临山镇区。',
].join('\n'));
await recognitionPage.getByRole('button', { name: '识别实体' }).click();
await recognitionPage.locator('.recognition-sheet').waitFor();
const recognitionHeading = await recognitionPage.locator('.recognition-sheet h2').evaluate((node) => ({
  whiteSpace: getComputedStyle(node).whiteSpace,
  width: node.getBoundingClientRect().width,
  height: node.getBoundingClientRect().height,
}));
assert(recognitionHeading.whiteSpace === 'nowrap', 'recognition sheet heading stays horizontal');
assert(recognitionHeading.width > 70 && recognitionHeading.height < 32, 'recognition sheet heading is one line: ' + JSON.stringify(recognitionHeading));
assert((await recognitionPage.locator('.recognition-sheet .icon-btn').evaluate((node) => node.getBoundingClientRect().width)) <= 40, 'recognition close button stays compact');
await recognitionPage.screenshot({ path: SHOTS + '22-recognition.png' });
assert((await recognitionPage.locator('.recognition-row').count()) >= 3, 'recognition lists editable candidates');
const beforeRecognitionEntities = await recognitionPage.evaluate(() => JSON.parse(localStorage.getItem('muse-loom/pwa/v1')).entities.length);
assert(beforeRecognitionEntities === 1, 'recognition does not write before confirmation');
const existingBadge = recognitionPage.locator('.recognition-existing');
assert((await existingBadge.count()) === 1, 'existing entity badge is rendered');
const existingProposal = existingBadge.locator('..');
assert((await existingProposal.count()) === 1, 'existing entity candidate remains visible for confirmation');
assert(await existingProposal.locator('.recognition-existing').isVisible(), 'existing candidate is marked as already present');
assert(await existingProposal.locator('.recognition-name').getAttribute('readonly') !== null, 'existing candidate name is fixed to existing entity');
assert(await existingProposal.locator('.recognition-type').isDisabled(), 'existing candidate type is fixed to existing entity');
const firstProposal = recognitionPage.locator('.recognition-row').first();
const recognitionRowBox = await firstProposal.boundingBox();
const recognitionNameBox = await firstProposal.locator('.recognition-name').boundingBox();
const recognitionTypeBox = await firstProposal.locator('.recognition-type').boundingBox();
assert(recognitionRowBox.height < 60, 'recognition rows are one-line and compact on mobile: ' + recognitionRowBox.height);
assert(Math.abs(recognitionNameBox.y - recognitionTypeBox.y) < 5, 'recognition name and type share a horizontal row');
await firstProposal.locator('.recognition-name').fill('咎因之刃');
await firstProposal.locator('.recognition-type').selectOption('place');
await recognitionPage.getByRole('button', { name: '确认并添加' }).click();
await recognitionPage.waitForTimeout(150);
assert(await recognitionPage.getByText('咎因之刃').isVisible(), 'edited recognition candidate is saved');
const recognizedData = JSON.parse(await recognitionPage.evaluate(() => localStorage.getItem('muse-loom/pwa/v1')));
assert(recognizedData.entities.some((entity) => entity.name === '咎因之刃' && entity.type === 'place'), 'edited name and type persist');
assert(recognizedData.entities.filter((entity) => entity.name === '庭砚').length === 1, 'confirming an existing entity does not create a duplicate');
await recognitionContext.close();

// Android native file bridge uses system file pickers instead of blob downloads.
const nativeContext = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  serviceWorkers: 'block',
  locale: 'zh-CN',
  userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
});
await nativeContext.addInitScript(() => {
  localStorage.setItem('muse-loom/onboarding/v1', '1');
  window.MuseLoomNative = {
    supportsFileTransfer: () => true,
    exportText: (text, filename) => { window.__NATIVE_EXPORT__ = { text, filename }; },
    importText: () => { window.__NATIVE_IMPORT_CALLED__ = true; },
    openExternal: (url) => { window.__NATIVE_OPEN_EXTERNAL__ = url; },
    installUpdate: (url, sha256) => { window.__NATIVE_INSTALL_UPDATE__ = { url, sha256 }; },
  };
});
const nativePage = await nativeContext.newPage();
await nativePage.goto(PAGE_URL, { waitUntil: 'networkidle' });
await openSettings(nativePage);
assert(await nativePage.getByRole('button', { name: '从文件恢复' }).isVisible(), 'native import action visible');
await nativePage.getByRole('button', { name: '导出 JSON', exact: true }).click();
const nativeExport = await nativePage.evaluate(() => window.__NATIVE_EXPORT__);
assert(nativeExport && nativeExport.filename.endsWith('.json'), 'native export opens file saver');
await nativePage.getByRole('button', { name: '从文件恢复' }).click();
assert(await nativePage.evaluate(() => window.__NATIVE_IMPORT_CALLED__ === true), 'native import opens file picker');
const nativePayload = {
  schemaVersion: 1,
  project: { name: '恢复项目' },
  timelines: [{ id: 'tl_main', name: '主线', isMain: true, eras: [] }],
  folders: [],
  docs: [{ id: 'doc_native', title: '系统文件恢复文档', body: '未丢失', status: 'draft' }],
  entities: [],
  relations: [],
  relationKinds: {},
  events: [],
  snippets: [],
};
assert(await nativePage.evaluate((text) => window.__MUSE_LOOM_IMPORT__(text), JSON.stringify(nativePayload)), 'native import callback accepts backup');
await openRoom(nativePage, '中央书厅');
assert((await nativePage.getByText('系统文件恢复文档').count()) === 1, 'native backup restores project data');
await nativeContext.route('**/version.json*', (route) => route.fulfill({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({ version: '9.9.9', notes: 'Android update', android: 'https://example.test/museloom.apk', androidSha256: 'a'.repeat(64), page: 'https://example.test/' }),
}));
await openSettings(nativePage);
await nativePage.getByRole('button', { name: '检查更新' }).click();
await nativePage.locator('.update-box').waitFor();
await nativePage.getByRole('button', { name: '下载更新' }).click();
const nativeInstall = await nativePage.evaluate(() => window.__NATIVE_INSTALL_UPDATE__);
assert(nativeInstall && nativeInstall.url === 'https://example.test/museloom.apk', 'Android update delegates APK download to native bridge');
assert(nativeInstall.sha256 === 'a'.repeat(64), 'Android update passes expected SHA-256');
await nativeContext.close();

// Desktop updater downloads through the Electron bridge and only gets a hashed request.
const desktopUpdateContext = await browser.newContext({
  viewport: { width: 1100, height: 760 },
  serviceWorkers: 'block',
  locale: 'zh-CN',
});
await desktopUpdateContext.addInitScript(() => {
  localStorage.setItem('muse-loom/onboarding/v1', '1');
  window.MuseLoomDesktop = {
    getUpdateContext: async () => ({ platform: 'linux', installKind: 'deb', appImagePath: '' }),
    installUpdate: async (request) => { window.__DESKTOP_INSTALL_UPDATE__ = request; return { ok: true }; },
  };
});
const desktopUpdatePage = await desktopUpdateContext.newPage();
await desktopUpdatePage.route('**/version.json*', (route) => route.fulfill({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify({
    version: '9.9.9',
    notes: 'Desktop update',
    linuxDeb: 'https://example.test/muse-loom.deb',
    linuxDebSha256: 'b'.repeat(64),
    page: 'https://example.test/',
  }),
}));
await desktopUpdatePage.goto(PAGE_URL, { waitUntil: 'networkidle' });
await openSettings(desktopUpdatePage);
await desktopUpdatePage.getByRole('button', { name: '检查更新' }).click();
await desktopUpdatePage.locator('.update-box').waitFor();
assert(await desktopUpdatePage.getByRole('button', { name: '下载并安装更新' }).isVisible(), 'desktop shows auto-install label');
await desktopUpdatePage.getByRole('button', { name: '下载并安装更新' }).click();
await desktopUpdatePage.waitForTimeout(100);
const desktopRequest = await desktopUpdatePage.evaluate(() => window.__DESKTOP_INSTALL_UPDATE__);
assert(desktopRequest && desktopRequest.kind === 'deb', 'desktop selects deb installer for package install');
assert(desktopRequest.sha256 === 'b'.repeat(64), 'desktop passes expected SHA-256');
await desktopUpdateContext.close();

assert(errors.length === 0, 'no page errors, got: ' + errors.join(' | '));
const external = requests.filter((url) => !url.startsWith(PAGE_URL) && !url.startsWith('data:') && !url.startsWith('blob:'));
assert(external.length === 0, 'no external requests, got: ' + external.join(', '));
console.log('UI OK: 4 tabs, doc, 2 entities, relation, event, reload persistence');
await browser.close();
if (server) server.kill('SIGTERM');
