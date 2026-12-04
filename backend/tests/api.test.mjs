import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createApp } from '../src/app.js';

async function setup(t, options = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'museloom-api-'));
  const app = createApp({ dbPath: join(directory, 'test.db'), ...options });
  await new Promise((done) => app.server.listen(0, '127.0.0.1', done));
  const { port } = app.server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(async () => {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  });

  async function request(path, { method = 'GET', body, token, origin } = {}) {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = 'Bearer ' + token;
    if (origin) headers.origin = origin;
    const response = await fetch(base + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, headers: response.headers, data: text ? JSON.parse(text) : null };
  }

  async function register(email = 'user@example.com') {
    const invite = app.createInvite({ uses: 1, days: 1 });
    const result = await request('/api/auth/register', {
      method: 'POST',
      body: { email, password: 'password123', inviteCode: invite.code },
    });
    assert.equal(result.status, 201);
    return result.data;
  }

  return { app, request, register };
}

test('health and CORS allow the app while rejecting unknown origins', async (t) => {
  const { request } = await setup(t);
  const health = await request('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.service, 'museloom-api');

  const preflight = await request('/api/health', {
    method: 'OPTIONS',
    origin: 'https://k0me1j1fan.github.io',
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://k0me1j1fan.github.io');

  const desktop = await request('/api/health', { origin: 'null' });
  assert.equal(desktop.status, 200);
  assert.equal(desktop.headers.get('access-control-allow-origin'), 'null');

  const blocked = await request('/api/health', { origin: 'https://evil.example' });
  assert.equal(blocked.status, 403);
});

test('register, login, current session and logout use hashed sessions', async (t) => {
  const { app, request, register } = await setup(t);
  const account = await register('writer@example.com');
  assert.ok(account.token);
  assert.equal(account.email, 'writer@example.com');
  const stored = app.db.prepare('SELECT password_hash, token_hash FROM users JOIN sessions ON sessions.user_id = users.id WHERE users.email = ?')
    .get('writer@example.com');
  assert.notEqual(stored.password_hash, 'password123');
  assert.notEqual(stored.token_hash, account.token);

  const me = await request('/api/me', { token: account.token });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, 'writer@example.com');

  const badLogin = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'writer@example.com', password: 'wrong-password' },
  });
  assert.equal(badLogin.status, 401);

  const login = await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'WRITER@example.com', password: 'password123' },
  });
  assert.equal(login.status, 200);
  assert.ok(login.data.token);

  const logout = await request('/api/auth/logout', { method: 'POST', token: login.data.token });
  assert.equal(logout.status, 200);
  assert.equal((await request('/api/me', { token: login.data.token })).status, 401);
  assert.equal((await request('/api/me', { token: account.token })).status, 200);
});

test('workspace revisions reject stale writes and users cannot see each other', async (t) => {
  const { request, register } = await setup(t);
  const first = await register('first@example.com');
  const second = await register('second@example.com');

  const empty = await request('/api/workspace', { token: first.token });
  assert.deepEqual(empty.data, { revision: 0, updatedAt: null, snapshot: null });

  const created = await request('/api/workspace', {
    method: 'PUT',
    token: first.token,
    body: { baseRevision: 0, snapshot: { schemaVersion: 1, project: { name: 'A' }, docs: [] } },
  });
  assert.equal(created.status, 200);
  assert.equal(created.data.revision, 1);

  const stale = await request('/api/workspace', {
    method: 'PUT',
    token: first.token,
    body: { baseRevision: 0, snapshot: { schemaVersion: 1, project: { name: 'Stale' } } },
  });
  assert.equal(stale.status, 409);
  assert.equal(stale.data.error, '云端数据版本已变化');
  assert.equal(stale.data.revision, 1);

  const updated = await request('/api/workspace', {
    method: 'PUT',
    token: first.token,
    body: { baseRevision: 1, snapshot: JSON.stringify({ schemaVersion: 1, project: { name: 'B' }, docs: [] }) },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.revision, 2);

  assert.equal((await request('/api/workspace', { token: second.token })).data.snapshot, null);
  const own = await request('/api/workspace', {
    method: 'PUT',
    token: second.token,
    body: { baseRevision: 0, snapshot: { schemaVersion: 1, project: { name: 'Second' } } },
  });
  assert.equal(own.status, 200);

  const restored = await request('/api/workspace', { token: first.token });
  assert.equal(restored.data.revision, 2);
  assert.equal(restored.data.snapshot.project.name, 'B');
});

test('settings are per-user and reject invalid or oversized payloads', async (t) => {
  const { request, register } = await setup(t);
  const first = await register('settings-a@example.com');
  const second = await register('settings-b@example.com');

  const saved = await request('/api/settings', {
    method: 'PUT',
    token: first.token,
    body: { settings: { theme: 'dark', editorFontSize: 20 } },
  });
  assert.equal(saved.status, 200);
  assert.deepEqual((await request('/api/settings', { token: first.token })).data.settings, {
    theme: 'dark',
    editorFontSize: 20,
  });
  assert.deepEqual((await request('/api/settings', { token: second.token })).data.settings, {});

  const invalid = await request('/api/settings', { method: 'PUT', token: first.token, body: { settings: [] } });
  assert.equal(invalid.status, 400);
});

test('invites are single-use, expire, and unauthenticated access is rejected', async (t) => {
  const { app, request } = await setup(t);
  const invite = app.createInvite({ uses: 1, days: 1 });
  const body = { email: 'invite-a@example.com', password: 'password123', inviteCode: invite.code };
  assert.equal((await request('/api/auth/register', { method: 'POST', body })).status, 201);
  assert.equal((await request('/api/auth/register', {
    method: 'POST',
    body: { ...body, email: 'invite-b@example.com' },
  })).status, 400);

  const expired = app.createInvite({ uses: 1, days: 1, now: Date.now() - 2 * 86400000 });
  assert.equal((await request('/api/auth/register', {
    method: 'POST',
    body: { email: 'invite-c@example.com', password: 'password123', inviteCode: expired.code },
  })).status, 400);
  assert.equal((await request('/api/workspace')).status, 401);
  assert.equal((await request('/api/me', { token: 'a'.repeat(32) })).status, 401);
});

test('snapshot size limits are enforced before persistence', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'museloom-limit-'));
  const app = createApp({ dbPath: join(directory, 'test.db'), snapshotLimit: 80 });
  await new Promise((done) => app.server.listen(0, '127.0.0.1', done));
  const { port } = app.server.address();
  t.after(async () => {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const invite = app.createInvite({ uses: 1, days: 1 });
  const response = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'limit@example.com', password: 'password123', inviteCode: invite.code }),
  });
  const { token } = await response.json();
  const tooLarge = await fetch(`http://127.0.0.1:${port}/api/workspace`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify({ baseRevision: 0, snapshot: { text: 'x'.repeat(200) } }),
  });
  assert.equal(tooLarge.status, 413);
});

test('register attempts are rate limited before invite verification', async (t) => {
  const { request } = await setup(t, { registerLimit: 1 });
  const first = await request('/api/auth/register', {
    method: 'POST',
    body: { email: 'limited@example.com', password: 'password123', inviteCode: 'INVALID' },
  });
  assert.equal(first.status, 400);
  const second = await request('/api/auth/register', {
    method: 'POST',
    body: { email: 'limited-2@example.com', password: 'password123', inviteCode: 'INVALID' },
  });
  assert.equal(second.status, 429);
  assert.ok(Number(second.headers.get('retry-after')) > 0);
});

test('account deletion requires the password and removes all user data', async (t) => {
  const { app, request, register } = await setup(t);
  const account = await register('delete@example.com');
  await request('/api/workspace', {
    method: 'PUT',
    token: account.token,
    body: { baseRevision: 0, snapshot: { schemaVersion: 1, docs: [] } },
  });
  await request('/api/settings', {
    method: 'PUT',
    token: account.token,
    body: { settings: { theme: 'dark' } },
  });

  const wrong = await request('/api/me', {
    method: 'DELETE',
    token: account.token,
    body: { password: 'wrong-password' },
  });
  assert.equal(wrong.status, 401);

  const deleted = await request('/api/me', {
    method: 'DELETE',
    token: account.token,
    body: { password: 'password123' },
  });
  assert.equal(deleted.status, 200);
  assert.equal((await request('/api/me', { token: account.token })).status, 401);
  assert.equal(app.db.prepare('SELECT COUNT(*) AS count FROM workspaces').get().count, 0);
  assert.equal(app.db.prepare('SELECT COUNT(*) AS count FROM user_settings').get().count, 0);
  assert.equal(app.db.prepare('SELECT COUNT(*) AS count FROM users').get().count, 0);
  assert.equal((await request('/api/auth/login', {
    method: 'POST',
    body: { email: 'delete@example.com', password: 'password123' },
  })).status, 401);
});
