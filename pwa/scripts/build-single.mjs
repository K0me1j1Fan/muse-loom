#!/usr/bin/env node
/**
 * Build one self-contained HTML file: no server, no module loader.
 * Imports are stripped (our modules are dependency-ordered) and the whole app
 * is inlined. Service Worker registration simply no-ops on file://.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const FILES = ['src/core.js', 'src/graph.js', 'src/vault.js', 'src/lobby.js', 'src/import-doc.js', 'src/app.js'];

function stripModule(source) {
  return source
    .replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?/g, '')
    .replace(/^export\s+(?=(?:async\s+)?function\b|const\b|let\b|var\b|class\b)/gm, '')
    .replace(/^export\s*\{[^}]*\};?/gm, '');
}

const parts = [];
for (const file of FILES) {
  parts.push('/* ' + file + ' */\n' + stripModule(await readFile(join(ROOT, file), 'utf8')));
}
const bundle = parts.join('\n\n');
if (bundle.includes('</script>')) throw new Error('bundle contains </script>');

const html = await readFile(join(ROOT, 'index.html'), 'utf8');
const css = await readFile(join(ROOT, 'styles.css'), 'utf8');
const icon = await readFile(join(ROOT, 'icon.svg'));
const iconData = 'data:image/svg+xml;base64,' + icon.toString('base64');

const output = html
  .replace(/<link rel="manifest"[^>]*>\s*/, '')
  .replace(/<link rel="icon"[^>]*>/, '<link rel="icon" href="' + iconData + '" />')
  .replace(/<link rel="stylesheet" href="styles\.css" \/>/, '<style>\n' + css + '\n</style>')
  .replace(
    /<script type="module" src="src\/app\.js"><\/script>/,
    '<script>\n' + bundle + '\n</script>',
  );

await mkdir(join(ROOT, 'dist'), { recursive: true });
const target = join(ROOT, 'dist', 'MuseLoom.html');
await writeFile(target, output, 'utf8');
const size = Buffer.byteLength(output);
console.log('wrote ' + target + ' (' + (size / 1024).toFixed(1) + ' KiB)');
