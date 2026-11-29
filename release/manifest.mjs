/**
 * Release manifest: a signed index of build artifacts.
 * Ed25519 over a canonical (sorted-key) JSON body; Tauri's own updater uses a
 * separate minisign signature over the artifact, emitted here as an optional
 * companion document.
 */
import { createHash, sign, verify } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';

export function canonicalize(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map((item) => canonicalize(item)).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((key) => JSON.stringify(key) + ':' + canonicalize(value[key])).join(',') + '}';
}

export function manifestPayload(manifest) {
  const { signature, ...rest } = manifest;
  return Buffer.from(canonicalize(rest), 'utf8');
}

export async function sha256Artifact(path) {
  const bytes = await readFile(path);
  return { sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length };
}

/**
 * Build the unsigned release index.
 * @param artifacts platform -> { path, url }
 */
export async function buildReleaseManifest({ version, channel = 'dev', notes = '', pubDate = new Date().toISOString(), artifacts = {} }) {
  const index = { schemaVersion: 1, version, channel, notes, pubDate, artifacts: {} };
  for (const [platform, entry] of Object.entries(artifacts)) {
    const { sha256, size } = await sha256Artifact(entry.path);
    index.artifacts[platform] = {
      url: entry.url || basename(entry.path),
      sha256,
      size,
    };
  }
  return index;
}

export function signManifest(manifest, privateKeyPem) {
  return {
    ...manifest,
    signature: sign(null, manifestPayload(manifest), privateKeyPem).toString('base64'),
  };
}

export function verifyManifest(manifest, publicKeyPem) {
  if (!manifest || typeof manifest.signature !== 'string' || !manifest.signature) return false;
  try {
    return verify(null, manifestPayload(manifest), publicKeyPem, Buffer.from(manifest.signature, 'base64'));
  } catch (error) {
    return false;
  }
}

function parseVersion(version) {
  const text = String(version || '').trim().replace(/^v/, '');
  const [core, pre] = text.split('-');
  const numbers = core.split('.').map((part) => Number(part) || 0);
  return { numbers, pre: pre ? pre.split('.') : [] };
}

/** Semver-ish comparison: returns -1, 0, or 1. */
export function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  const length = Math.max(left.numbers.length, right.numbers.length);
  for (let i = 0; i < length; i += 1) {
    const x = left.numbers[i] || 0;
    const y = right.numbers[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  if (!left.pre.length && right.pre.length) return 1;
  if (left.pre.length && !right.pre.length) return -1;
  const preLength = Math.max(left.pre.length, right.pre.length);
  for (let i = 0; i < preLength; i += 1) {
    const x = left.pre[i];
    const y = right.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const xNumber = /^\d+$/.test(x);
    const yNumber = /^\d+$/.test(y);
    if (xNumber && yNumber) {
      if (Number(x) !== Number(y)) return Number(x) > Number(y) ? 1 : -1;
    } else if (xNumber !== yNumber) {
      return xNumber ? -1 : 1;
    } else if (x !== y) {
      return x > y ? 1 : -1;
    }
  }
  return 0;
}

/** Tauri updater document; signature is the content of the artifact `.sig`. */
export function buildTauriManifest({ version, notes = '', pubDate = new Date().toISOString(), platforms = {} }) {
  return {
    version,
    notes,
    pub_date: pubDate,
    platforms,
  };
}
