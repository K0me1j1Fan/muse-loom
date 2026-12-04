import { resolve } from 'node:path';
import { createInvite } from '../src/auth.js';
import { openDatabase } from '../src/db.js';

function argument(name, fallback) {
  const index = process.argv.indexOf('--' + name);
  return index >= 0 ? Number(process.argv[index + 1]) : fallback;
}

const db = openDatabase(process.env.DB_PATH || resolve('data/museloom.db'));
try {
  const invite = createInvite(db, { uses: argument('uses', 1), days: argument('days', 7) });
  console.log(`邀请码: ${invite.code}`);
  console.log(`可用次数: ${invite.uses}`);
  console.log(`过期时间: ${invite.expiresAt}`);
} finally {
  db.close();
}
