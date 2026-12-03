import http from 'node:http';
import { resolve } from 'node:path';
import {
  createInvite,
  hashInvite,
  hashPassword,
  hashToken,
  issueSession,
  newUserId,
  normalizeEmail,
  nowIso,
  userForToken,
  validEmail,
  verifyPassword,
} from './auth.js';
import { openDatabase } from './db.js';

const MAX_PASSWORD_LENGTH = 128;
const DEFAULT_ORIGINS = [
  'https://k0me1j1fan.github.io',
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'file://',
  'null',
];

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

class FixedWindowLimiter {
  constructor(limit, windowMs) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.buckets = new Map();
  }

  retryAfter(key, now) {
    if (this.buckets.size > 5000) {
      for (const [bucketKey, value] of this.buckets) {
        if (value.resetAt <= now) this.buckets.delete(bucketKey);
      }
    }
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
    }
    if (bucket.count >= this.limit) return Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    bucket.count += 1;
    return 0;
  }
}

function parseOrigins(value) {
  if (Array.isArray(value)) return new Set(value);
  return new Set(String(value || '').split(',').map((item) => item.trim()).filter(Boolean));
}

function bearerToken(req) {
  const value = String(req.headers.authorization || '');
  const match = /^Bearer ([A-Za-z0-9_-]{20,})$/.exec(value);
  return match ? match[1] : '';
}

function clientAddress(req) {
  return String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || 'unknown').trim();
}

function sendEmpty(res, status) {
  res.writeHead(status, {
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-length': '0',
  });
  res.end();
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJson(req, limit) {
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > limit) return Promise.reject(new HttpError(413, '请求内容过大'));
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    return Promise.reject(new HttpError(415, 'Content-Type 必须是 application/json'));
  }

  return new Promise((resolveBody, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) tooLarge = true;
      else chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return reject(new HttpError(413, '请求内容过大'));
      if (!chunks.length) return reject(new HttpError(400, '请求体不能为空'));
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          return reject(new HttpError(400, '请求体必须是 JSON 对象'));
        }
        resolveBody(value);
      } catch (error) {
        reject(new HttpError(400, 'JSON 格式错误'));
      }
    });
    req.on('error', reject);
  });
}

function transaction(db, callback) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = callback();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function normalizeSnapshot(value, maxBytes) {
  let snapshot = value;
  if (typeof snapshot === 'string') {
    if (Buffer.byteLength(snapshot) > maxBytes) throw new HttpError(413, '世界快照过大');
    try {
      snapshot = JSON.parse(snapshot);
    } catch (error) {
      throw new HttpError(400, 'snapshot 必须是有效 JSON 或对象');
    }
  }
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new HttpError(400, 'snapshot 必须是对象');
  }
  const serialized = JSON.stringify(snapshot);
  if (Buffer.byteLength(serialized) > maxBytes) throw new HttpError(413, '世界快照过大');
  return { snapshot, serialized };
}

function checkLimiter(limiter, req) {
  const retry = limiter.retryAfter(clientAddress(req), Date.now());
  if (retry) throw new HttpError(429, '请求过于频繁，请稍后重试', { retryAfter: retry });
}

export function createApp(options = {}) {
  const dbPath = options.dbPath || process.env.DB_PATH || resolve('data/museloom.db');
  const db = openDatabase(dbPath);
  const sessionTtlMs = options.sessionTtlMs || Number(process.env.SESSION_TTL_DAYS || 30) * 86400000;
  const bodyLimit = options.bodyLimit || Number(process.env.BODY_LIMIT_BYTES || 6 * 1024 * 1024);
  const authLimit = options.authLimit || Math.min(bodyLimit, 16 * 1024);
  const snapshotLimit = options.snapshotLimit || Number(process.env.SNAPSHOT_LIMIT_BYTES || 4 * 1024 * 1024);
  const settingsLimit = options.settingsLimit || 32 * 1024;
  const origins = parseOrigins(options.corsOrigins || process.env.CORS_ORIGINS || DEFAULT_ORIGINS.join(','));
  const registerLimiter = new FixedWindowLimiter(options.registerLimit || 10, 600000);
  const loginLimiter = new FixedWindowLimiter(30, 600000);
  const writeLimiter = new FixedWindowLimiter(180, 60000);

  function authorize(req) {
    const user = userForToken(db, bearerToken(req));
    if (!user) throw new HttpError(401, '未登录或会话已过期');
    return user;
  }

  async function handle(req, res) {
    const origin = String(req.headers.origin || '');
    if (origin && !origins.has(origin)) throw new HttpError(403, '来源不允许');
    if (origin) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'Origin');
    }
    res.setHeader('access-control-allow-methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('access-control-allow-headers', 'authorization,content-type');
    res.setHeader('access-control-max-age', '600');
    if (req.method === 'OPTIONS') return sendEmpty(res, 204);

    const url = new URL(req.url, 'http://localhost');
    const route = req.method + ' ' + url.pathname;

    if (route === 'GET /api/health') {
      db.prepare('SELECT 1').get();
      return sendJson(res, 200, { service: 'museloom-api', status: 'ok', time: nowIso() });
    }

    if (route === 'POST /api/auth/register') {
      checkLimiter(registerLimiter, req);
      const body = await readJson(req, authLimit);
      const email = normalizeEmail(body.email);
      const password = String(body.password || '');
      const inviteCode = String(body.inviteCode || '').trim().toUpperCase();
      if (!validEmail(email)) throw new HttpError(400, '邮箱格式不正确');
      if (password.length < 8 || password.length > MAX_PASSWORD_LENGTH) {
        throw new HttpError(400, '密码长度必须是 8-128 位');
      }
      if (!inviteCode) throw new HttpError(400, '需要邀请码');
      const user = {
        id: newUserId(),
        email,
        displayName: email.split('@')[0],
        passwordHash: hashPassword(password),
        createdAt: nowIso(),
      };
      const token = transaction(db, () => {
        const claimed = db.prepare(`
          UPDATE invite_codes SET used_count = used_count + 1
          WHERE code_hash = ? AND used_count < max_uses
            AND (expires_at IS NULL OR expires_at > ?)
        `).run(hashInvite(inviteCode), nowIso());
        if (!claimed.changes) throw new HttpError(400, '邀请码无效或已用完');
        if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
          throw new HttpError(409, '邮箱已注册');
        }
        db.prepare('INSERT INTO users (id, email, password_hash, display_name, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(user.id, user.email, user.passwordHash, user.displayName, user.createdAt);
        return issueSession(db, user.id, sessionTtlMs);
      });
      return sendJson(res, 201, { token, email: user.email, name: user.displayName });
    }

    if (route === 'POST /api/auth/login') {
      checkLimiter(loginLimiter, req);
      const body = await readJson(req, authLimit);
      const email = normalizeEmail(body.email);
      const password = String(body.password || '');
      const row = db.prepare('SELECT id, email, display_name, password_hash FROM users WHERE email = ?').get(email);
      if (!row || !verifyPassword(password, row.password_hash)) throw new HttpError(401, '邮箱或密码错误');
      const token = issueSession(db, row.id, sessionTtlMs);
      return sendJson(res, 200, { token, email: row.email, name: row.display_name });
    }

    if (route === 'POST /api/auth/logout') {
      const token = bearerToken(req);
      if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
      return sendJson(res, 200, { ok: true });
    }

    if (route === 'GET /api/me') {
      const user = authorize(req);
      return sendJson(res, 200, { user: { id: user.id, email: user.email, name: user.display_name, createdAt: user.created_at } });
    }

    if (route === 'DELETE /api/me') {
      const user = authorize(req);
      checkLimiter(writeLimiter, req);
      const body = await readJson(req, authLimit);
      const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id);
      if (!row || !verifyPassword(String(body.password || ''), row.password_hash)) {
        throw new HttpError(401, '密码错误');
      }
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
      return sendJson(res, 200, { ok: true });
    }

    if (route === 'GET /api/workspace') {
      const user = authorize(req);
      const row = db.prepare('SELECT revision, snapshot_json, updated_at FROM workspaces WHERE user_id = ?').get(user.id);
      if (!row) return sendJson(res, 200, { revision: 0, updatedAt: null, snapshot: null });
      return sendJson(res, 200, { revision: row.revision, updatedAt: row.updated_at, snapshot: JSON.parse(row.snapshot_json) });
    }

    if (route === 'PUT /api/workspace') {
      const user = authorize(req);
      checkLimiter(writeLimiter, req);
      const body = await readJson(req, bodyLimit);
      if (!Number.isInteger(body.baseRevision) || body.baseRevision < 0) {
        throw new HttpError(400, 'baseRevision 必须是非负整数');
      }
      const { serialized } = normalizeSnapshot(body.snapshot, snapshotLimit);
      const updatedAt = nowIso();
      const result = transaction(db, () => {
        const existing = db.prepare('SELECT revision FROM workspaces WHERE user_id = ?').get(user.id);
        if (!existing) {
          if (body.baseRevision !== 0) throw new HttpError(409, '云端数据版本已变化', { revision: 0 });
          db.prepare('INSERT INTO workspaces (user_id, revision, snapshot_json, updated_at) VALUES (?, 1, ?, ?)')
            .run(user.id, serialized, updatedAt);
          return 1;
        }
        if (existing.revision !== body.baseRevision) {
          throw new HttpError(409, '云端数据版本已变化', { revision: existing.revision });
        }
        db.prepare('UPDATE workspaces SET revision = revision + 1, snapshot_json = ?, updated_at = ? WHERE user_id = ? AND revision = ?')
          .run(serialized, updatedAt, user.id, body.baseRevision);
        return existing.revision + 1;
      });
      return sendJson(res, 200, { revision: result, updatedAt });
    }

    if (route === 'GET /api/settings') {
      const user = authorize(req);
      const row = db.prepare('SELECT data_json, updated_at FROM user_settings WHERE user_id = ?').get(user.id);
      if (!row) return sendJson(res, 200, { settings: {}, updatedAt: null });
      return sendJson(res, 200, { settings: JSON.parse(row.data_json), updatedAt: row.updated_at });
    }

    if (route === 'PUT /api/settings') {
      const user = authorize(req);
      checkLimiter(writeLimiter, req);
      const body = await readJson(req, settingsLimit);
      if (!body.settings || typeof body.settings !== 'object' || Array.isArray(body.settings)) {
        throw new HttpError(400, 'settings 必须是对象');
      }
      const serialized = JSON.stringify(body.settings);
      if (Buffer.byteLength(serialized) > settingsLimit) throw new HttpError(413, '设置内容过大');
      const updatedAt = nowIso();
      db.prepare(`
        INSERT INTO user_settings (user_id, data_json, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at
      `).run(user.id, serialized, updatedAt);
      return sendJson(res, 200, { settings: body.settings, updatedAt });
    }

    throw new HttpError(404, '接口不存在');
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (res.headersSent) return res.end();
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) console.error(error);
      if (error.details?.retryAfter) res.setHeader('retry-after', String(error.details.retryAfter));
      sendJson(res, status, {
        error: status === 500 ? '服务器内部错误' : error.message,
        ...(status === 500 ? {} : (error.details || {})),
      });
    });
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;

  return {
    server,
    db,
    createInvite: (inviteOptions) => createInvite(db, inviteOptions),
    close: async () => {
      if (server.listening) await new Promise((done) => server.close(done));
      db.close();
    },
  };
}
