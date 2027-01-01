import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { crc32 } from 'node:zlib';

export function requireGuide(condition, source, reason) {
  if (!condition) throw new Error(`${source}: ${reason}`);
}

export function component(name) {
  return typeof name === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/.test(name) &&
    !name.endsWith('.') && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
}

export function guidePath(value, source, directory = false) {
  const path = directory && typeof value === 'string' ? value.replace(/\/$/, '') : value;
  requireGuide(typeof path === 'string' && path.length <= 240 &&
    path.split('/').length <= 12 && path.split('/').every(component) &&
    (directory || /\.(?:md|png|jpg|jpeg|gif|webp)$/.test(path)), source, `invalid guide path: ${value}`);
  return path;
}

export function pagePath(path) {
  return path.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '/');
}

// Claim every prefix too: A/x and a/y cannot share a portable directory.
export function claimPath(names, path, source, directory = false) {
  let prefix = '';
  const parts = path.split('/');
  for (const [i, part] of parts.entries()) {
    prefix += part;
    const key = prefix.toLowerCase();
    const previous = names.get(key);
    const dir = directory || i < parts.length - 1;
    if (dir) prefix += '/';
    if (previous && (!dir || previous.path !== prefix)) {
      throw new Error(`${source}: conflicting path ${path} (also ${previous.source})`);
    }
    names.set(key, { path: prefix, source });
  }
}

export function checkFiles(files, docsDir, budget) {
  const inputs = new Map();
  requireGuide(Array.isArray(files), docsDir, 'expected a file list');
  let last = '';
  for (const file of files) {
    const source = `${docsDir}/${file?.path}:1`;
    const path = guidePath(file?.path, source);
    requireGuide(path > last, source, 'expected strictly sorted file paths');
    last = path;
    claimPath(inputs, path, source);
    requireGuide(Object.keys(file).length === 3 && typeof file.sha256 === 'string' &&
      /^[a-f0-9]{64}$/.test(file.sha256), source, 'invalid file evidence');
    checkSize(path, file.size, source, budget);
  }
  requireGuide(files.some(file => file.path === 'index.md'), docsDir, 'missing index.md');
}

// Only hosted guides and local previews need a portable rendered tree.
export function checkOutputPaths(files, docsDir) {
  const outputs = new Map();
  for (const { path } of files) {
    const source = `${docsDir}/${path}:1`;
    const output = path.endsWith('.md') ? pagePath(path) + 'index.html' : path;
    requireGuide(output.split('/').every(component), source, 'invalid output path');
    claimPath(outputs, output, source);
  }
}

function checkSize(path, size, source, budget) {
  const limit = path.endsWith('.md') ? 512 * 1024 : 2 * 1024 * 1024;
  requireGuide(Number.isSafeInteger(size) && size > 0 && size <= limit, source, 'invalid file size');
  budget.bytes += size;
  requireGuide(++budget.count <= 128 && budget.bytes <= 8 * 1024 * 1024, source,
    'release exceeds 128 files or 8 MiB');
}

export function text(bytes, source) {
  requireGuide(!bytes.includes(0), source, 'unexpected NUL');
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${source}: invalid UTF-8`);
  }
}

function png(data) {
  if (data.toString('hex', 0, 8) !== '89504e470d0a1a0a') return false;
  let image = false;
  for (let i = 8; i + 12 <= data.length;) {
    const size = data.readUInt32BE(i);
    const end = i + 8 + size;
    if (end + 4 > data.length || crc32(data.subarray(i + 4, end)) !== data.readUInt32BE(end)) return false;
    const type = data.toString('latin1', i + 4, i + 8);
    if (i === 8 && (type !== 'IHDR' || size !== 13 || !data.readUInt32BE(16) || !data.readUInt32BE(20))) return false;
    if (type === 'IDAT' && size) image = true;
    if (type === 'IEND') return image && !size && end + 4 === data.length;
    i = end + 4;
  }
  return false;
}

function jpeg(data) {
  if (data.toString('hex', 0, 2) !== 'ffd8' || data.subarray(-2).toString('hex') !== 'ffd9') return false;
  let frame = false;
  for (let i = 2; i + 4 < data.length;) {
    if (data[i++] !== 0xff) return false;
    while (data[i] === 0xff) i++;
    const marker = data[i++];
    if (i + 2 > data.length) return false;
    const size = data.readUInt16BE(i);
    if (size < 2 || i + size >= data.length - 2) return false;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      frame = size >= 11 && data.readUInt16BE(i + 3) && data.readUInt16BE(i + 5);
    }
    if (marker === 0xda) return frame && size >= 8; // Start of scan
    i += size;
  }
  return false;
}

function gif(data) {
  if (data.length < 24 || !/^GIF8[79]a$/.test(data.toString('latin1', 0, 6)) ||
      !data.readUInt16LE(6) || !data.readUInt16LE(8)) return false;
  const table = flags => flags & 0x80 ? 6 << (flags & 7) : 0;
  let frame = false;
  for (let i = 13 + table(data[10]); i < data.length;) {
    const block = data[i++];
    if (block === 0x3b) return frame && i === data.length;
    if (block === 0x21) {
      i++; // Extension label
    } else if (block === 0x2c) {
      if (i + 9 >= data.length || !data.readUInt16LE(i + 4) || !data.readUInt16LE(i + 6)) return false;
      i += 10 + table(data[i + 8]); // Descriptor, optional local palette and code size
      if (!data[i]) return false;
      frame = true;
    } else return false;
    while (data[i]) i += data[i] + 1;
    i++;
  }
  return false;
}

function webp(data) {
  if (data.length < 24 || data.toString('latin1', 0, 4) !== 'RIFF' ||
      data.readUInt32LE(4) !== data.length - 8 || !/^WEBPVP8[ LX]$/.test(data.toString('latin1', 8, 16))) return false;
  let frame = false;
  for (let i = 12; i < data.length;) {
    if (i + 8 > data.length) return false;
    const type = data.toString('latin1', i, i + 4);
    const size = data.readUInt32LE(i + 4);
    i += 8;
    if (type === 'VP8 ' && size > 10 && data.toString('hex', i + 3, i + 6) === '9d012a') frame = true;
    if (type === 'VP8L' && size > 5 && data[i] === 0x2f) frame = true;
    if (type === 'ANMF' && size > 24) frame = true;
    i += size + (size & 1);
    if (i > data.length) return false;
  }
  return frame;
}

// Check container signatures and structure without decoding publisher pixels.
function image(data, extension) {
  switch (extension) {
    case '.png': return png(data);
    case '.jpg':
    case '.jpeg': return jpeg(data);
    case '.gif': return gif(data);
    case '.webp': return webp(data);
  }
}

export function directory(path) {
  requireGuide(lstatSync(path, { throwIfNoEntry: false })?.isDirectory(), path,
    'expected a directory, no symlinks');
  return readdirSync(path).sort();
}

// Read each file once. The renderer uses these checked bytes, including for images.
export function readDocs(root, docsDir, evidence) {
  const files = new Map();
  const expected = evidence && new Map(evidence.map(file => [file.path, file]));
  const budget = { count: 0, bytes: 0 };
  function visit(dir) {
    const entries = directory(join(root, dir));
    requireGuide(entries.length, join(root, dir), 'empty guide directory');
    for (const entry of entries) {
      const path = dir ? `${dir}/${entry}` : entry;
      const source = `${docsDir}/${path}`;
      const file = join(root, path);
      const info = lstatSync(file);
      guidePath(path, `${source}:1`, info.isDirectory());
      if (info.isDirectory()) {
        visit(path);
        continue;
      }
      requireGuide(info.isFile(), source, 'expected a regular file, no symlinks');
      checkSize(path, info.size, source, budget);
      const approved = expected?.get(path);
      requireGuide(!expected || approved, source, 'unreviewed file');
      requireGuide(!approved || approved.size === info.size, source, 'size mismatch');
      const bytes = readFileSync(file);
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      requireGuide(bytes.length === info.size && (!approved || approved.sha256 === sha256), source, 'digest mismatch');
      const record = { path, source, bytes, sha256, size: bytes.length };
      if (path.endsWith('.md')) record.markdown = text(bytes, source);
      else requireGuide(image(bytes, posix.extname(path)), source, 'invalid image format');
      files.set(path, record);
      expected?.delete(path);
    }
  }
  visit('');
  if (expected?.size) throw new Error(`${docsDir}: missing reviewed files: ${[...expected.keys()].join(', ')}`);
  if (!expected) {
    const records = [...files.keys()].sort().map(path => {
      const { size, sha256 } = files.get(path);
      return { path, size, sha256 };
    });
    checkFiles(records, docsDir, { count: 0, bytes: 0 });
    checkOutputPaths(records, docsDir);
  }
  return files;
}
