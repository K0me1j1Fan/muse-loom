const crypto = require('node:crypto');
const { chmod, mkdir, writeFile } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const ALLOWED_HOST = 'github.com';
const ALLOWED_PATH = '/K0me1j1Fan/muse-loom/releases/download/';
const MAX_UPDATE_BYTES = 200 * 1024 * 1024;

function validateUpdateRequest(request, platform) {
  let url;
  try {
    url = new URL(String(request && request.url || ''));
  } catch (error) {
    throw new Error('更新地址无效');
  }
  if (url.protocol !== 'https:' || url.hostname !== ALLOWED_HOST || !url.pathname.startsWith(ALLOWED_PATH)) {
    throw new Error('更新地址不在受信任的 GitHub Release 中');
  }
  const sha256 = String(request && request.sha256 || '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error('更新清单缺少有效 SHA-256');
  const supported = platform === 'win32' ? ['exe'] : platform === 'linux' ? ['deb', 'appimage'] : [];
  if (!supported.includes(request.kind)) throw new Error('当前系统不支持这种更新包');
  const extension = path.extname(url.pathname).toLowerCase();
  const expected = request.kind === 'exe' ? '.exe' : request.kind === 'deb' ? '.deb' : '.appimage';
  if (extension !== expected) throw new Error('更新包类型与地址不匹配');
  return { url: url.toString(), sha256, kind: request.kind };
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function downloadAndVerify(request, platform, fetchImpl = fetch, destinationDir = os.tmpdir()) {
  const checked = validateUpdateRequest(request, platform);
  const response = await fetchImpl(checked.url, { redirect: 'follow', cache: 'no-store' });
  if (!response.ok) throw new Error('下载更新失败：HTTP ' + response.status);
  const declaredSize = Number(response.headers.get('content-length') || 0);
  if (declaredSize > MAX_UPDATE_BYTES) throw new Error('更新包超过 200 MB');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_UPDATE_BYTES) throw new Error('更新包超过 200 MB');
  if (sha256(buffer) !== checked.sha256) throw new Error('更新包校验失败，已停止安装');
  await mkdir(destinationDir, { recursive: true });
  const suffix = checked.kind === 'deb' ? '.deb' : checked.kind === 'exe' ? '.exe' : '.AppImage';
  const file = path.join(destinationDir, '.MuseLoom-update-' + Date.now() + suffix);
  await writeFile(file, buffer, { mode: checked.kind === 'appimage' ? 0o755 : 0o600 });
  if (checked.kind === 'appimage') await chmod(file, 0o755);
  return { file, kind: checked.kind, size: buffer.length };
}

module.exports = { validateUpdateRequest, sha256, downloadAndVerify, MAX_UPDATE_BYTES };
