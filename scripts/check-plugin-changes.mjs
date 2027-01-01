import { execFileSync } from 'node:child_process';
import { devNull } from 'node:os';

const sha = /^[0-9a-f]{40}$/;
const directory = '40000 ';
const regular = '100644 ';
const snapshot = /^content\/plugins\/[1-9]\d*\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\/\d+\.\d+\.\d+$/;

function git(args, input) {
  return execFileSync('git', ['--no-replace-objects', '-c', 'advice.graftFileDeprecated=false', ...args], {
    env: { ...process.env, GIT_GRAFT_FILE: devNull, GIT_NO_LAZY_FETCH: '1' },
    input, maxBuffer: 32 * 1024 * 1024,
  });
}

function tree(commit) {
  // ls-tree normalizes modes (e.g. 100664 to 100644). Use it only to list
  // directories, then read their raw records in one batch, without any blobs.
  const prefixes = [''];
  const objects = [`${commit}^{tree}`];
  const dirs = git(['ls-tree', '--full-tree', '-rdz', commit]);
  for (const row of dirs.toString('latin1').split('\0')) {
    const tab = row.indexOf('\t');
    const [, type, id] = row.slice(0, tab).split(' ');
    if (type !== 'tree') continue;
    objects.push(id);
    prefixes.push(`${row.slice(tab + 1)}/`);
  }
  const raw = git(['cat-file', '--batch=%(objectsize)'], `${objects.join('\n')}\n`);
  const entries = new Map();
  let offset = 0;
  for (const prefix of prefixes) {
    const header = raw.indexOf(10, offset);
    const size = Number(raw.toString('ascii', offset, header));
    if (header < offset || !Number.isSafeInteger(size)) throw new Error('Missing Git tree');
    offset = header + 1;
    const end = offset + size;
    // Each entry is "<mode> <name>\0" followed by the 20-byte object ID.
    while (offset < end) {
      const space = raw.indexOf(32, offset);
      const nul = raw.indexOf(0, offset);
      const next = nul + 1 + 20;
      if (space < offset || space >= nul || next > end) throw new Error('Invalid Git tree');
      const name = prefix + raw.toString('latin1', space + 1, nul);
      if (entries.has(name)) throw new Error('Duplicate Git tree entry');
      entries.set(name, `${raw.toString('latin1', offset, space)} ${raw.toString('hex', nul + 1, next)}`);
      offset = next;
    }
    if (raw[offset++] !== 10) throw new Error('Invalid Git tree size');
  }
  return entries;
}

// Derive the file list from the reviewed catalog. The build checks the proposed
// metadata and file bytes. Existing snapshots may outlive a withdrawal.
function releaseFor(entries, destination) {
  function read(path) {
    const entry = entries.get(`sources/registry/plugin_db/${path}.json`);
    if (!entry?.startsWith(regular)) throw new Error('Missing regular catalog file; refresh the pin');
    return JSON.parse(git(['cat-file', 'blob', entry.slice(regular.length)]));
  }

  const [, , repositoryId, plugin, version] = destination.split('/');
  const row = read('search-index').releases.find(r =>
    String(r.repositoryId) === repositoryId && r.version === version);
  if (!row) throw new Error('Missing release; refresh the catalog in a separate pull request');
  const pkg = read(`packages/${row.repository.toLowerCase()}`);
  const release = pkg.releases.find(r => r.manifest.version === version);
  if (pkg.repository !== row.repository || pkg.repositoryId !== row.repositoryId ||
      !release || release.status !== row.status ||
      !['active', 'deprecated'].includes(release.status)) {
    throw new Error('Withdrawn or inconsistent release in the catalog');
  }
  const files = release.docs?.plugins[plugin]?.files;
  if (!release.manifest.plugins?.some(p => p.name === plugin && p.docsDir) ||
      !files?.some(file => file.path === 'index.md')) {
    throw new Error('Missing approved plugin documentation');
  }
  return { repository: pkg.repository, release, files };
}

function checkDestination(entries, destination) {
  const target = destination.toLowerCase();
  for (const [name, entry] of entries) {
    const lower = name.toLowerCase();
    if (target === lower) throw new Error(`${destination} already exists`);
    if (target.startsWith(`${lower}/`) && (!destination.startsWith(`${name}/`) || !entry.startsWith(directory))) {
      throw new Error(`Conflicting parent of ${destination}`);
    }
  }
}

function checkChanges(base, head) {
  for (const commit of [base, head]) {
    if (!sha.test(commit) || git(['cat-file', '-t', commit]).toString().trim() !== 'commit') {
      throw new Error('Expected full base and head commit SHAs');
    }
  }
  if (git(['rev-parse', '--is-shallow-repository']).toString().trim() !== 'false') {
    throw new Error('Fetch full site history');
  }
  const fork = git(['merge-base', '--all', base, head]).toString().trim();
  if (!sha.test(fork)) throw new Error('Expected one merge base; update the branch');
  const before = tree(fork);
  const after = tree(head);
  const paths = new Set([...before.keys(), ...after.keys()]);
  const changed = [...paths].filter(path => before.get(path) !== after.get(path));
  if (!changed.some(path => /^content\/plugins(?:\/|$)/i.test(path))) return;

  if (!git(['rev-list', '--first-parent', base]).toString().split('\n').includes(fork)) {
    throw new Error('Base the import on a mainline site commit');
  }
  const destinations = changed.filter(path => snapshot.test(path));
  if (destinations.length !== 1) throw new Error('Expected exactly one new plugin version directory');
  const [destination] = destinations;
  checkDestination(before, destination);
  const current = base === fork ? before : tree(base);
  if (current !== before) checkDestination(current, destination);
  const { repository, release, files } = releaseFor(current, destination);
  if (current.get('sources/registry') !== before.get('sources/registry')) {
    const { repository: original, release: previous } = releaseFor(before, destination);
    if (original !== repository || previous.releaseId !== release.releaseId || previous.status !== release.status ||
        previous.advisory !== release.advisory) {
      throw new Error('Release identity, status or advisory changed; update the branch and review again');
    }
  }

  // Adding a file changes the Git tree ID of every ancestor, up through content/.
  const expected = new Map();
  for (const file of ['metadata.json', ...files.map(({ path }) => `docs/${path}`)]) {
    let name = `${destination}/${file}`;
    expected.set(name, regular);
    while (name.includes('/')) {
      name = name.slice(0, name.lastIndexOf('/'));
      expected.set(name, directory);
    }
  }
  for (const path of changed) {
    const kind = expected.get(path);
    if (!kind || !after.get(path)?.startsWith(kind)) {
      throw new Error(`Unexpected path or mode in plugin import: ${JSON.stringify(path)}`);
    }
    expected.delete(path);
  }
  if (expected.size) throw new Error(`Incomplete plugin import: missing ${expected.keys().next().value}`);
  return destination;
}

if (import.meta.main) {
  const [base, head, ...extra] = process.argv.slice(2);
  if (extra.length) throw new Error('Usage: node scripts/check-plugin-changes.mjs BASE_SHA HEAD_SHA');
  const destination = checkChanges(base, head);
  console.log(`${head} against ${base}: ${destination ?? 'no plugin snapshot changes'}`);
}
