import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const [owner, repo, dir] = process.argv.slice(2);
if (!owner || !repo || !dir) throw new Error('usage: node upload.mjs owner repo dir');
const token = execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim();
const api = 'https://api.github.com';
const headers = {
  authorization: 'Bearer ' + token,
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
  'user-agent': 'muse-loom-upload',
};

async function call(path, method, body, attempt = 1) {
  const response = await fetch(api + path, {
    method,
    headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const text = await response.text();
    if (attempt < 4 && response.status >= 500) {
      await new Promise((resolve) => setTimeout(resolve, 1200 * attempt));
      return call(path, method, body, attempt + 1);
    }
    throw new Error(method + ' ' + path + ' -> ' + response.status + ' ' + text.slice(0, 300));
  }
  return response.json();
}

// An empty repository cannot accept blobs; seed main with one small file first.
async function currentHead() {
  const response = await fetch(api + '/repos/' + owner + '/' + repo + '/git/ref/heads/main', { headers });
  if (response.status === 404 || response.status === 409) return null;
  if (!response.ok) throw new Error('head -> ' + response.status);
  const data = await response.json();
  return data.object.sha;
}

let base = await currentHead();
if (!base) {
  await call('/repos/' + owner + '/' + repo + '/contents/README.md', 'PUT', {
    message: 'Initialize repository',
    content: Buffer.from('# ' + repo + '\n').toString('base64'),
    branch: 'main',
  });
  base = await currentHead();
}
console.log('base commit ' + base);

const files = execFileSync('git', ['-c', 'core.quotepath=false', 'ls-files', '-z'], { cwd: dir, encoding: 'utf8' })
  .split('\u0000')
  .filter(Boolean);
console.log('uploading ' + files.length + ' files to ' + owner + '/' + repo);

const tree = [];
for (const file of files) {
  const bytes = await readFile(join(dir, file));
  const blob = await call('/repos/' + owner + '/' + repo + '/git/blobs', 'POST', {
    content: bytes.toString('base64'),
    encoding: 'base64',
  });
  tree.push({ path: file, mode: '100644', type: 'blob', sha: blob.sha });
  process.stdout.write('.');
}
console.log('');

const treeResult = await call('/repos/' + owner + '/' + repo + '/git/trees', 'POST', { tree });
const commit = await call('/repos/' + owner + '/' + repo + '/git/commits', 'POST', {
  message: 'Import ' + repo + '\n\nUploaded via GitHub API (git HTTPS unavailable on the build host).',
  tree: treeResult.sha,
  parents: [base],
});
await call('/repos/' + owner + '/' + repo + '/git/refs/heads/main', 'PATCH', {
  sha: commit.sha,
  force: false,
});
console.log('commit ' + commit.sha);
