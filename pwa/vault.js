/**
 * Vault adapter: a folder is the portable form of the data.
 * Only handles are touched here, so Node tests can pass fake handles.
 */
import { validateImport } from './core.js';

export function vaultSupported() {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export async function pickVault(mode = 'readwrite') {
  return window.showDirectoryPicker({ mode });
}

/** Write [{path, content}] into a directory handle, creating missing folders. */
export async function writeFiles(rootHandle, files) {
  let written = 0;
  for (const file of files) {
    const parts = String(file.path || '')
      .split('/')
      .filter(Boolean);
    if (!parts.length) continue;
    let directory = rootHandle;
    for (const part of parts.slice(0, -1)) {
      directory = await directory.getDirectoryHandle(part, { create: true });
    }
    const handle = await directory.getFileHandle(parts[parts.length - 1], { create: true });
    const writable = await handle.createWritable();
    await writable.write(String(file.content === undefined || file.content === null ? '' : file.content));
    await writable.close();
    written += 1;
  }
  return written;
}

/** Read project.json from a directory handle and validate it. */
export async function readVault(rootHandle) {
  const handle = await rootHandle.getFileHandle('project.json');
  const file = await handle.getFile();
  const text = await file.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: 'project.json 不是合法 JSON' };
  }
  return validateImport(parsed);
}
