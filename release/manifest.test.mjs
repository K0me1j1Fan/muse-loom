import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  canonicalize,
  manifestPayload,
  buildReleaseManifest,
  signManifest,
  verifyManifest,
  compareVersions,
  buildTauriManifest,
} from './manifest.mjs';

function keys() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    publicPem: publicKey.export({ type: 'spki', format: 'pem' }),
    privatePem: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  };
}

async function workspace() {
  const dir = await mkdtemp(join(import.meta.dirname, '.tmp-'));
  const artifact = join(dir, 'MuseLoom_0.3.0_x64-setup.exe');
  await writeFile(artifact, 'fake-binary');
  return { dir, artifact };
}

test('canonicalize sorts keys recursively and is stable', () => {
  assert.equal(canonicalize({ b: 1, a: { d: 2, c: 3 } }), '{"a":{"c":3,"d":2},"b":1}');
  assert.equal(canonicalize([1, { b: 2, a: 1 }]), '[1,{"a":1,"b":2}]');
  assert.notEqual(canonicalize({ a: 1 }), canonicalize({ a: 2 }));
});

test('release manifest hashes artifacts and signs/verifies', async () => {
  const { dir, artifact } = await workspace();
  try {
    const manifest = await buildReleaseManifest({
      version: '0.3.0',
      channel: 'dev',
      notes: 'test',
      artifacts: { 'windows-x86_64': { path: artifact, url: 'https://example.test/a.exe' } },
    });
    assert.equal(manifest.artifacts['windows-x86_64'].size, 11);
    assert.match(manifest.artifacts['windows-x86_64'].sha256, /^[0-9a-f]{64}$/);
    const { publicPem, privatePem } = keys();
    const signed = signManifest(manifest, privatePem);
    assert.equal(verifyManifest(signed, publicPem), true);
    assert.equal(verifyManifest({ ...signed, version: '9.9.9' }, publicPem), false);
    assert.equal(
      verifyManifest(
        { ...signed, artifacts: { ...signed.artifacts, 'windows-x86_64': { ...signed.artifacts['windows-x86_64'], sha256: '0'.repeat(64) } } },
        publicPem,
      ),
      false,
    );
    assert.equal(verifyManifest({ ...signed, signature: undefined }, publicPem), false);
    const other = keys();
    assert.equal(verifyManifest(signed, other.publicPem), false);
    assert.ok(manifestPayload(signed).length > 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('compareVersions follows semver ordering', () => {
  assert.equal(compareVersions('0.3.0', '0.3.0'), 0);
  assert.equal(compareVersions('0.3.0', '0.4.0'), -1);
  assert.equal(compareVersions('0.10.0', '0.9.9'), 1);
  assert.equal(compareVersions('0.3.0-dev.1', '0.3.0'), -1);
  assert.equal(compareVersions('0.3.0-rc.2', '0.3.0-rc.10'), -1);
  assert.equal(compareVersions('v1.0.0', '1.0.0'), 0);
});

test('tauri manifest keeps the updater shape', () => {
  const manifest = buildTauriManifest({
    version: '0.3.0',
    notes: 'n',
    pubDate: '2026-11-29T00:00:00.000Z',
    platforms: { 'windows-x86_64': { url: 'https://example.test/a.exe', signature: 'sig' } },
  });
  assert.equal(manifest.version, '0.3.0');
  assert.equal(manifest.platforms['windows-x86_64'].signature, 'sig');
  assert.equal(manifest.pub_date, '2026-11-29T00:00:00.000Z');
});
