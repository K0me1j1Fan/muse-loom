import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PLAYWRIGHT = process.env.PLAYWRIGHT_MODULE || '/home/k0me1j1fan/.npm-global/lib/node_modules/@playwright/cli/node_modules/playwright/index.mjs';
const OLD_BIN = process.env.OLD_MUSE_LOOM_BIN || '/opt/muse-loom/MuseLoom';
const NEW_BIN = process.env.NEW_MUSE_LOOM_BIN || new URL('../../releases/0.4.5/MuseLoom-linux-x64/MuseLoom', import.meta.url).pathname;
const VERSION = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version;

async function waitForCdp(port) {
  const endpoint = 'http://127.0.0.1:' + port;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(endpoint + '/json/version');
      if (response.ok) return endpoint;
    } catch (error) {
      // App is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Electron CDP endpoint did not start');
}

async function launch(binary, profile, port) {
  const child = spawn(binary, [
    '--no-sandbox',
    '--user-data-dir=' + profile,
    '--remote-debugging-port=' + port,
  ], { env: { ...process.env, DISPLAY: process.env.DISPLAY || ':0' }, stdio: 'ignore' });
  const endpoint = await waitForCdp(port);
  return { child, endpoint };
}

async function stop(process, browser) {
  if (browser) await browser.close().catch(() => {});
  if (!process || process.exitCode !== null) return;
  process.kill('SIGTERM');
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (process.exitCode === null) process.kill('SIGKILL');
      resolve();
    }, 3000);
    process.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

const legacy = {
  schemaVersion: 1,
  project: { name: '历史升级世界' },
  timelines: [{ id: 'tl_main', name: '主线', isMain: true, eras: [{ id: 'era_old', name: '旧纪元', start: 'world:0001-01-01' }] }],
  folders: [{ id: 'fld_old', name: '历史文件夹' }],
  docs: [{ id: 'doc_old', title: '历史文档', body: '某历史人物走进旧城。', folderId: 'fld_old', status: 'draft', updatedAt: '2026-01-01T00:00:00.000Z' }],
  entities: [
    { id: 'ent_old', type: 'character', name: '某历史人物', aliases: ['旧名'], summary: '旧数据', profile: {}, attributes: {}, scope: { level: 'world' } },
    { id: 'org_old', type: 'organization', name: '旧组织', aliases: [], summary: '', profile: {}, attributes: {}, scope: { level: 'world' } },
  ],
  relations: [{ id: 'rel_old', from: 'ent_old', to: 'org_old', kind: '成员', legacyField: '保留', createdAt: '2026-01-01T00:00:00.000Z' }],
  relationKinds: {},
  events: [{ id: 'evt_old', title: '旧事件', at: { kind: 'point', start: 'world:0002-01-01' }, participants: ['ent_old'], effects: [], timelineId: 'tl_main' }],
  snippets: [{ id: 'snippet_old', text: '旧灵感' }],
};

const profile = await mkdtemp(join(tmpdir(), 'museloom-history-'));
const { chromium } = await import(PLAYWRIGHT);
let oldProcess = null;
let newProcess = null;
let oldBrowser = null;
let newBrowser = null;

try {
  const oldApp = await launch(OLD_BIN, profile, 9441);
  oldProcess = oldApp.child;
  oldBrowser = await chromium.connectOverCDP(oldApp.endpoint);
  const oldPage = oldBrowser.contexts()[0].pages()[0];
  await oldPage.waitForLoadState('domcontentloaded');
  await oldPage.evaluate((data) => {
    localStorage.setItem('muse-loom/pwa/v1', JSON.stringify(data));
    localStorage.setItem('muse-loom/onboarding/v1', '1');
  }, legacy);
  await oldPage.reload({ waitUntil: 'domcontentloaded' });
  assert.match(await oldPage.locator('#version').textContent(), /v0\.4\.3-pwa/, 'installed baseline is 0.4.3');
  assert.equal(await oldPage.getByText('历史文档').count(), 1, 'baseline reads seeded history');
  await stop(oldProcess, oldBrowser);

  const newApp = await launch(NEW_BIN, profile, 9442);
  newProcess = newApp.child;
  newBrowser = await chromium.connectOverCDP(newApp.endpoint);
  const newPage = newBrowser.contexts()[0].pages()[0];
  await newPage.waitForLoadState('domcontentloaded');
  assert.equal(await newPage.locator('#version').textContent(), 'v' + VERSION + '-pwa', 'new package reports current version');
  assert.equal(await newPage.getByText('历史文档').count(), 1, 'new package inherits historical document');
  const inherited = JSON.parse(await newPage.evaluate(() => localStorage.getItem('muse-loom/pwa/v1')));
  assert.deepEqual(inherited.docs, legacy.docs, 'historical documents remain byte-equivalent');
  assert.deepEqual(inherited.entities, legacy.entities, 'historical entities remain byte-equivalent');
  assert.deepEqual(inherited.relations, legacy.relations, 'historical relations and legacy fields remain byte-equivalent');
  assert.deepEqual(inherited.events, legacy.events, 'historical events remain byte-equivalent');
  console.log('ELECTRON HISTORY OK: installed 0.4.3 -> packaged ' + VERSION + ' kept historical project data');
} finally {
  await stop(oldProcess, oldBrowser);
  await stop(newProcess, newBrowser);
  await rm(profile, { recursive: true, force: true });
}
