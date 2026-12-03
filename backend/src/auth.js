import {
  createHash,
  randomBytes,
  randomInt,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function nowIso(now = Date.now()) {
  return new Date(now).toISOString();
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function hashInvite(code) {
  return hashToken(String(code || '').trim().toUpperCase());
}

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function validEmail(email) {
  return email.length >= 3 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'hex');
  const expected = Buffer.from(parts[2], 'hex');
  if (salt.length !== 16 || expected.length !== 64) return false;
  const actual = scryptSync(password, salt, expected.length);
  return timingSafeEqual(actual, expected);
}

export function issueSession(db, userId, ttlMs, now = Date.now()) {
  const token = randomBytes(32).toString('base64url');
  const createdAt = nowIso(now);
  const expiresAt = nowIso(now + ttlMs);
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(createdAt);
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(hashToken(token), userId, createdAt, expiresAt);
  return token;
}

export function userForToken(db, token, now = Date.now()) {
  if (!token) return null;
  return db.prepare(`
    SELECT users.id, users.email, users.display_name, users.created_at
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `).get(hashToken(token), nowIso(now)) || null;
}

export function newUserId() {
  return 'usr_' + randomUUID();
}

export function newInviteCode() {
  const chars = Array.from({ length: 16 }, () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]).join('');
  return chars.match(/.{4}/g).join('-');
}

export function createInvite(db, { uses = 1, days = 7, now = Date.now() } = {}) {
  if (!Number.isInteger(uses) || uses < 1 || uses > 1000) throw new Error('uses 必须是 1-1000 的整数');
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error('days 必须是 1-365 的整数');
  const code = newInviteCode();
  const expiresAt = nowIso(now + days * 86400000);
  db.prepare('INSERT INTO invite_codes (code_hash, max_uses, used_count, expires_at, created_at) VALUES (?, ?, 0, ?, ?)')
    .run(hashInvite(code), uses, expiresAt, nowIso(now));
  return { code, uses, expiresAt };
}
