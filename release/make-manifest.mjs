#!/usr/bin/env node
/**
 * Usage:
 *   node make-manifest.mjs --version 0.3.0 --channel dev --notes "..." \
 *     --base-url https://host/releases/ \
 *     --artifact windows-x86_64=./MuseLoom_0.3.0_x64-setup.exe \
 *     --artifact linux-x86_64=./MuseLoom_0.3.0_amd64.AppImage \
 *     --key ./release-private.pem --out ./update.json \
 *     --tauri-out ./latest.json
 *
 * `--tauri-signature platform=path.sig` overrides the default `<artifact>.sig`.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { buildReleaseManifest, signManifest, buildTauriManifest } from './manifest.mjs';

function parseArgs(argv) {
  const options = { artifacts: {}, signatures: {} };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--version') options.version = argv[++i];
    else if (arg === '--channel') options.channel = argv[++i];
    else if (arg === '--notes') options.notes = argv[++i];
    else if (arg === '--base-url') options.baseUrl = argv[++i];
    else if (arg === '--key') options.key = argv[++i];
    else if (arg === '--out') options.out = argv[++i];
    else if (arg === '--tauri-out') options.tauriOut = argv[++i];
    else if (arg === '--pub-date') options.pubDate = argv[++i];
    else if (arg === '--artifact') {
      const [platform, path] = (argv[++i] || '').split('=');
      if (!platform || !path) throw new Error('--artifact expects platform=path');
      options.artifacts[platform] = path;
    } else if (arg === '--tauri-signature') {
      const [platform, path] = (argv[++i] || '').split('=');
      if (!platform || !path) throw new Error('--tauri-signature expects platform=path');
      options.signatures[platform] = path;
    } else {
      throw new Error('unknown argument: ' + arg);
    }
  }
  return options;
}

async function readSignature(platform, artifactPath, signatures) {
  const path = signatures[platform] || artifactPath + '.sig';
  try {
    return (await readFile(path, 'utf8')).trim();
  } catch (error) {
    return null;
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options.version) throw new Error('--version is required');
  const platforms = Object.keys(options.artifacts);
  if (!platforms.length) throw new Error('at least one --artifact is required');
  if (!options.key) throw new Error('--key (ed25519 private PEM) is required to sign');

  const baseUrl = options.baseUrl || '';
  const artifacts = {};
  for (const platform of platforms) {
    artifacts[platform] = {
      path: resolve(options.artifacts[platform]),
      url: baseUrl + basename(options.artifacts[platform]),
    };
  }

  const manifest = await buildReleaseManifest({
    version: options.version,
    channel: options.channel || 'dev',
    notes: options.notes || '',
    pubDate: options.pubDate,
    artifacts,
  });
  const privateKey = await readFile(resolve(options.key), 'utf8');
  const signed = signManifest(manifest, privateKey);
  const outPath = resolve(options.out || 'update.json');
  await writeFile(outPath, JSON.stringify(signed, null, 2) + '\n', 'utf8');
  console.log('wrote ' + outPath + ' (' + platforms.length + ' platform(s), channel ' + signed.channel + ')');

  if (options.tauriOut) {
    const tauriPlatforms = {};
    for (const platform of platforms) {
      const signature = await readSignature(platform, artifacts[platform].path, options.signatures);
      if (!signature) {
        console.warn('missing Tauri signature for ' + platform + ' (skipped)');
        continue;
      }
      tauriPlatforms[platform] = { url: artifacts[platform].url, signature };
    }
    const tauri = buildTauriManifest({
      version: options.version,
      notes: options.notes || '',
      pubDate: signed.pubDate,
      platforms: tauriPlatforms,
    });
    const tauriPath = resolve(options.tauriOut);
    await writeFile(tauriPath, JSON.stringify(tauri, null, 2) + '\n', 'utf8');
    console.log('wrote ' + tauriPath);
  }
}

main().catch((error) => {
  console.error('make-manifest: ' + (error && error.message ? error.message : error));
  process.exit(1);
});
