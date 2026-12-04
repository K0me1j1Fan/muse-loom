import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const script = await readFile(new URL('../../electron-app/installer.nsi', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('Windows installer reuses an existing install location', () => {
  assert.match(script, /InstallDirRegKey HKCU "[^"]+" "InstallLocation"/);
  assert.match(script, /SetOverwrite on/);
});

test('Windows installer closes running app and keeps the same base version', () => {
  assert.match(script, /taskkill\.exe" \/F \/IM MuseLoom\.exe/);
  assert.match(script, new RegExp('!define APP_VERSION "' + packageJson.version.replace(/\./g, '\\.') + '"'));
});

test('Windows installer overwrites files without clearing the install directory during install', () => {
  const install = script.slice(script.indexOf('Section "Install"'), script.indexOf('Section "Uninstall"'));
  assert.doesNotMatch(install, /RMDir\s+\/r\s+"\$INSTDIR"/);
  assert.match(install, /File \/r "\$\{APP_SOURCE_DIR\}\/\*\.\*"/);
});
