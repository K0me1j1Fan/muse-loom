import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

const DESKTOP = join(import.meta.dirname, '..', 'desktop');
const TAURI = join(DESKTOP, 'src-tauri');

async function json(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

test('tauri config points at the PWA and the updater', async () => {
  const config = await json(join(TAURI, 'tauri.conf.json'));
  assert.equal(config.productName, 'MuseLoom');
  assert.match(config.identifier, /^[a-z0-9.]+$/);
  assert.equal(config.build.devUrl, 'http://127.0.0.1:4173');
  assert.equal(config.build.frontendDist, '../pwa');
  assert.equal(config.bundle.createUpdaterArtifacts, true);
  assert.ok(Array.isArray(config.plugins.updater.endpoints));
  assert.match(config.plugins.updater.pubkey, /^REPLACE_WITH_|^[A-Za-z0-9+/=]+$/);
  assert.equal(config.app.windows[0].label, 'main');
});

test('capabilities include the updater permission', async () => {
  const capability = await json(join(TAURI, 'capabilities', 'default.json'));
  assert.deepEqual(capability.windows, ['main']);
  assert.ok(capability.permissions.includes('core:default'));
  assert.ok(capability.permissions.includes('updater:default'));
});

test('Cargo manifest and entry point reference tauri 2 and the updater', async () => {
  const cargo = await readFile(join(TAURI, 'Cargo.toml'), 'utf8');
  assert.match(cargo, /tauri\s*=\s*\{\s*version\s*=\s*"2"/);
  assert.match(cargo, /tauri-plugin-updater\s*=\s*"2"/);
  assert.match(cargo, /tauri-build\s*=\s*\{\s*version\s*=\s*"2"/);
  const main = await readFile(join(TAURI, 'src', 'main.rs'), 'utf8');
  assert.match(main, /tauri_plugin_updater/);
  assert.match(main, /generate_context!/);
});

test('placeholder icons are valid PNG files', async () => {
  for (const name of ['32x32.png', '128x128.png']) {
    const path = join(TAURI, 'icons', name);
    const info = await stat(path);
    assert.ok(info.size > 50);
    const bytes = await readFile(path);
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  }
});
