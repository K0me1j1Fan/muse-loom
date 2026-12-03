import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { runBackup } from '../src/backup.js';
import { openDatabase } from '../src/db.js';

test('backup creates a readable SQLite snapshot and keeps it for recovery', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'museloom-backup-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const source = join(directory, 'source.db');
  const db = openDatabase(source);
  db.prepare('INSERT INTO users (id, email, password_hash, display_name, created_at) VALUES (?, ?, ?, ?, ?)')
    .run('usr_test', 'backup@example.com', 'hash', 'backup', new Date().toISOString());
  db.close();

  const destination = await runBackup({ source, directory: join(directory, 'backups') });
  const restored = new DatabaseSync(destination);
  const row = restored.prepare('SELECT email FROM users WHERE id = ?').get('usr_test');
  restored.close();
  assert.equal(row.email, 'backup@example.com');
});
