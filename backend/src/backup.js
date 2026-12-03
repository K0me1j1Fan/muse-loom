import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';

export async function runBackup({ source, directory, retentionDays = 14, now = new Date() }) {
  mkdirSync(directory, { recursive: true });
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const destination = join(directory, `museloom-${stamp}.db`);
  const db = new DatabaseSync(source);
  try {
    await backup(db, destination);
  } finally {
    db.close();
  }

  const cutoff = now.getTime() - retentionDays * 86400000;
  for (const name of readdirSync(directory)) {
    if (!/^museloom-.*\.db$/.test(name)) continue;
    const path = join(directory, name);
    if (statSync(path).mtimeMs < cutoff) rmSync(path);
  }
  return destination;
}
