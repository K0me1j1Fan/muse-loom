import { resolve } from 'node:path';
import { runBackup } from '../src/backup.js';

const source = process.env.DB_PATH || resolve('data/museloom.db');
const directory = process.env.BACKUP_DIR || resolve('data/backups');
const retentionDays = Number(process.env.BACKUP_RETENTION_DAYS || 14);
const destination = await runBackup({ source, directory, retentionDays });
console.log(`备份完成: ${destination}`);
