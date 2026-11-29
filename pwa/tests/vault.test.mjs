import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFiles, readVault } from '../src/vault.js';

function fakeDirectory() {
  const files = new Map();
  function dir(path) {
    return {
      async getDirectoryHandle(name) {
        return dir(path ? path + '/' + name : name);
      },
      async getFileHandle(name, options = {}) {
        const key = path ? path + '/' + name : name;
        if (!files.has(key) && !options.create) throw new Error('NotFound');
        return {
          async getFile() {
            return { text: async () => files.get(key) ?? '' };
          },
          async createWritable() {
            return {
              async write(value) {
                files.set(key, String(value));
              },
              async close() {},
            };
          },
        };
      },
    };
  }
  return { root: dir(''), files };
}

test('writeFiles creates nested folders and writes content', async () => {
  const fake = fakeDirectory();
  const count = await writeFiles(fake.root, [
    { path: 'project.json', content: '{"a":1}' },
    { path: '文档/世界观/第一章.md', content: '# 第一章' },
  ]);
  assert.equal(count, 2);
  assert.equal(fake.files.get('project.json'), '{"a":1}');
  assert.equal(fake.files.get('文档/世界观/第一章.md'), '# 第一章');
});

test('readVault validates project.json', async () => {
  const fake = fakeDirectory();
  fake.files.set(
    'project.json',
    JSON.stringify({ schemaVersion: 1, docs: [{ id: 'doc_1', title: 'X', body: '' }], entities: [] }),
  );
  const result = await readVault(fake.root);
  assert.equal(result.ok, true);
  assert.equal(result.data.docs.length, 1);
});

test('readVault reports broken JSON and missing file', async () => {
  const broken = fakeDirectory();
  broken.files.set('project.json', 'not json');
  assert.equal((await readVault(broken.root)).ok, false);

  const missing = fakeDirectory();
  await assert.rejects(() => readVault(missing.root));
});

test('readVault rejects a newer schema version', async () => {
  const fake = fakeDirectory();
  fake.files.set('project.json', JSON.stringify({ schemaVersion: 99, docs: [], entities: [] }));
  const result = await readVault(fake.root);
  assert.equal(result.ok, false);
});
