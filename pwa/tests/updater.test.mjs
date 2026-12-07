import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { validateUpdateRequest, sha256, downloadAndVerify } = require('../../electron-app/update.js');

const url = 'https://github.com/K0me1j1Fan/muse-loom/releases/download/v0.4.9/muse-loom_0.4.9_amd64.deb';
const body = Buffer.from('test update package');
const digest = sha256(body);

test('updater accepts only trusted GitHub Release packages', () => {
  assert.equal(validateUpdateRequest({ url, sha256: digest, kind: 'deb' }, 'linux').kind, 'deb');
  assert.throws(() => validateUpdateRequest({ url: 'https://evil.test/a.deb', sha256: digest, kind: 'deb' }, 'linux'), /受信任/);
  assert.throws(() => validateUpdateRequest({ url, sha256: 'bad', kind: 'deb' }, 'linux'), /SHA-256/);
  assert.throws(() => validateUpdateRequest({ url, sha256: digest, kind: 'exe' }, 'linux'), /不支持/);
});

test('updater downloads, preserves bytes, and verifies SHA-256', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'museloom-updater-test-'));
  const previousTmp = process.env.TMPDIR;
  process.env.TMPDIR = directory;
  try {
    const fetchImpl = async () => new Response(body, { status: 200, headers: { 'content-length': String(body.length) } });
    const downloaded = await downloadAndVerify({ url, sha256: digest, kind: 'deb' }, 'linux', fetchImpl);
    assert.equal(sha256(await readFile(downloaded.file)), digest);
    await assert.rejects(
      () => downloadAndVerify({ url, sha256: '0'.repeat(64), kind: 'deb' }, 'linux', fetchImpl),
      /校验失败/,
    );
  } finally {
    if (previousTmp === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = previousTmp;
    await rm(directory, { recursive: true, force: true });
  }
});

test('published update manifest contains all platform SHA-256 values', async () => {
  const version = JSON.parse(await readFile(new URL('../version.json', import.meta.url), 'utf8'));
  for (const field of ['androidSha256', 'windowsSha256', 'linuxAppImageSha256', 'linuxDebSha256']) {
    assert.match(version[field], /^[a-f0-9]{64}$/, field + ' must be a SHA-256 value');
  }
});
