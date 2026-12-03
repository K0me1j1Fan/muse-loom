const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
const MAX_DOCX_XML_BYTES = 32 * 1024 * 1024;

function readU16(view, offset) {
  return view.getUint16(offset, true);
}

function readU32(view, offset) {
  return view.getUint32(offset, true);
}

function findEndOfCentralDirectory(view) {
  const start = Math.max(0, view.byteLength - 22 - 0xffff);
  for (let offset = view.byteLength - 22; offset >= start; offset -= 1) {
    if (readU32(view, offset) === 0x06054b50) return offset;
  }
  throw new Error('DOCX 压缩目录损坏');
}

function findZipEntry(buffer, targetName) {
  const view = new DataView(buffer);
  const decoder = new TextDecoder('utf-8');
  const eocd = findEndOfCentralDirectory(view);
  const count = readU16(view, eocd + 10);
  let offset = readU32(view, eocd + 16);
  for (let index = 0; index < count; index += 1) {
    if (readU32(view, offset) !== 0x02014b50) throw new Error('DOCX 文件索引损坏');
    const method = readU16(view, offset + 10);
    const compressedSize = readU32(view, offset + 20);
    const uncompressedSize = readU32(view, offset + 24);
    const nameLength = readU16(view, offset + 28);
    const extraLength = readU16(view, offset + 30);
    const commentLength = readU16(view, offset + 32);
    const localOffset = readU32(view, offset + 42);
    const name = decoder.decode(new Uint8Array(buffer, offset + 46, nameLength));
    if (name === targetName) {
      if (uncompressedSize > MAX_DOCX_XML_BYTES) throw new Error('DOCX 正文过大');
      const localNameLength = readU16(view, localOffset + 26);
      const localExtraLength = readU16(view, localOffset + 28);
      const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
      return {
        method,
        compressed: new Uint8Array(buffer, dataOffset, compressedSize),
      };
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error('DOCX 缺少正文文件');
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream !== 'function') throw new Error('当前浏览器不支持 DOCX 解压');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function decodeXmlEntities(value) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

function paragraphText(xml) {
  let output = '';
  const tokens = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(?:tab|br|cr)(?:\s[^>]*)?\/>/g;
  for (const match of xml.matchAll(tokens)) {
    if (match[1] !== undefined) output += decodeXmlEntities(match[1]);
    else if (/^<w:tab/.test(match[0])) output += '\t';
    else output += '\n';
  }
  return output;
}

export function normalizeImportedText(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/^\n+|\n+$/g, '');
}

export function applyParagraphIndent(text) {
  let fenced = false;
  return normalizeImportedText(text).split('\n').map((line) => {
    if (/^\s*```/.test(line)) {
      fenced = !fenced;
      return line;
    }
    if (fenced || !line.trim()) return line;
    if (/^\s*(#{1,6}\s|>|[-*+]\s|\d+[.)]\s)/.test(line)) return line;
    if (/^[\u3000\t ]{1,}/.test(line)) return line;
    return '\u3000\u3000' + line;
  }).join('\n');
}

export function paginateTextByLayout(text, charsPerLine, linesPerPage) {
  const source = String(text || '');
  if (!source) return [''];
  const columns = Math.max(1, Math.floor(Number(charsPerLine) || 1));
  const rows = Math.max(1, Math.floor(Number(linesPerPage) || 1));
  const lineStarts = [0];
  let column = 0;
  for (let index = 1; index < source.length; index += 1) {
    const previous = source[index - 1];
    if (previous === '\n') {
      lineStarts.push(index);
      column = 0;
    } else {
      column += 1;
      if (column >= columns) {
        lineStarts.push(index);
        column = 0;
      }
    }
  }
  const boundaries = [];
  for (let index = 0; index < lineStarts.length; index += rows) boundaries.push(lineStarts[index]);
  boundaries.push(source.length);
  const pages = [];
  for (let index = 0; index < boundaries.length - 1; index += 1) {
    pages.push(source.slice(boundaries[index], boundaries[index + 1]));
  }
  return pages.length ? pages : [''];
}

export async function parseDocxBuffer(buffer) {
  const entry = findZipEntry(buffer, 'word/document.xml');
  const xmlBytes = entry.method === 0 ? entry.compressed : await inflateRaw(entry.compressed);
  const xml = new TextDecoder('utf-8').decode(xmlBytes);
  const paragraphs = xml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [];
  return normalizeImportedText(paragraphs.map(paragraphText).join('\n'));
}

function decodeTextFile(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  const utf8 = new TextDecoder('utf-8').decode(bytes);
  if (utf8.indexOf('\ufffd') < 0) return utf8;
  try {
    return new TextDecoder('gb18030').decode(bytes);
  } catch (error) {
    return utf8;
  }
}

export async function readImportedDocument(file) {
  const name = String(file && file.name || '');
  const extension = ((/\.([^.]+)$/.exec(name) || [])[1] || '').toLowerCase();
  if (extension !== 'txt' && extension !== 'docx') throw new Error('仅支持 TXT 或 DOCX 文件');
  if (file.size > MAX_IMPORT_BYTES) throw new Error('文件超过 8 MB');
  const buffer = await file.arrayBuffer();
  const body = extension === 'docx' ? await parseDocxBuffer(buffer) : normalizeImportedText(decodeTextFile(buffer));
  if (!body.trim()) throw new Error('文件中没有可导入的文字');
  return {
    title: name.replace(/\.[^.]+$/, '').trim() || '导入文档',
    body,
    extension,
  };
}

export { MAX_IMPORT_BYTES };
