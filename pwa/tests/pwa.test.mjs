import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const ROOT = new URL('../', import.meta.url).pathname;

test('service worker precaches every source module and icon', async () => {
  const sw = await readFile(join(ROOT, 'sw.js'), 'utf8');
  const sources = (await readdir(join(ROOT, 'src'))).filter((name) => name.endsWith('.js'));
  for (const name of sources) {
    assert.ok(sw.includes("'./src/" + name + "'"), 'sw precaches src/' + name);
  }
  for (const icon of ['icon-192.png', 'icon-512.png']) {
    assert.ok(sw.includes("'./icons/" + icon + "'"), 'sw precaches icons/' + icon);
  }
  for (const asset of ['index.html', 'styles.css', 'manifest.webmanifest', 'icon.svg']) {
    assert.ok(sw.includes("'./" + asset + "'"), 'sw precaches ' + asset);
  }
  assert.match(sw, /addEventListener\('fetch'/);
});

test('manifest satisfies the installable shape', async () => {
  const manifest = JSON.parse(await readFile(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  const sizes = manifest.icons.map((icon) => icon.sizes);
  assert.ok(sizes.includes('192x192'), 'has 192 icon');
  assert.ok(sizes.includes('512x512'), 'has 512 icon');
  for (const icon of manifest.icons) {
    if (icon.type === 'image/png') {
      const bytes = await readFile(join(ROOT, icon.src));
      assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', icon.src + ' is a PNG');
    }
  }
});
