import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import {
  applyParagraphIndent,
  normalizeImportedText,
  paginateTextByLayout,
  parseDocxBuffer,
} from '../src/import-doc.js';

function makeZip(name, content) {
  const filename = Buffer.from(name);
  const source = Buffer.from(content);
  const compressed = deflateRawSync(source);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(source.length, 22);
  local.writeUInt16LE(filename.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(source.length, 24);
  central.writeUInt16LE(filename.length, 28);
  central.writeUInt32LE(0, 42);
  const centralOffset = local.length + filename.length + compressed.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + filename.length, 12);
  eocd.writeUInt32LE(centralOffset, 16);
  return Buffer.concat([local, filename, compressed, central, filename, eocd]);
}

test('import indentation skips headings, lists, and empty lines', () => {
  const source = '# 标题\n\n第一段\n\n- 列表\n普通段落';
  assert.equal(applyParagraphIndent(source), '# 标题\n\n\u3000\u3000第一段\n\n- 列表\n\u3000\u3000普通段落');
});

test('import text normalizes line endings and trims outer blank lines', () => {
  assert.equal(normalizeImportedText('\r\n第一段\r\n\r\n第二段\r\n'), '第一段\n\n第二段');
});

test('layout pagination keeps every source character when pages are joined', () => {
  const source = '第一段很长很长。\n\n第二段也不短。\n第三段结束。';
  const pages = paginateTextByLayout(source, 6, 2);
  assert(pages.length > 1);
  assert.equal(pages.join(''), source);
  const smallerFontPages = paginateTextByLayout(source, 10, 4);
  assert(pages.length >= smallerFontPages.length);
});

test('parseDocxBuffer extracts paragraph text from a local DOCX zip', async () => {
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<w:document xmlns:w="urn:test"><w:body>',
    '<w:p><w:r><w:t>第一段 &amp; 文本</w:t></w:r></w:p>',
    '<w:p><w:r><w:t>第二段</w:t><w:br/><w:t>换行</w:t></w:r></w:p>',
    '</w:body></w:document>',
  ].join('');
  const zip = makeZip('word/document.xml', xml);
  const text = await parseDocxBuffer(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength));
  assert.equal(text, '第一段 & 文本\n第二段\n换行');
});
