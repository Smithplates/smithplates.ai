import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const pin = resolve(import.meta.dirname, '../sources/registry');
const isCommit = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const isRepository = value => typeof value === 'string' &&
  /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/.test(value);
const version = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function requirePin(condition, message) {
  if (!condition) throw new Error(`sources/registry: ${message}`);
}

// Registry versions are numeric triples. Components can exceed Number.MAX_SAFE_INTEGER.
export function compareVersions(left, right) {
  const a = left.split('.');
  const b = right.split('.');
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i].length - b[i].length || (a[i] < b[i] ? -1 : 1);
  }
  return 0;
}

function sorted(values = []) {
  // The registry sorts Unicode strings by code point.
  return values.toSorted((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
}

function searchRow({ repository, repositoryId }, { manifest, publishedAt, status, tag }) {
  const { authors, name, description, version, minimumCliVersion, plugins = [] } = manifest;
  return {
    repository, repositoryId, publishedAt, status, tag, authors, name, description, version,
    ...(minimumCliVersion === undefined ? {} : { minimumCliVersion }),
    keywords: sorted(manifest.keywords),
    languages: sorted(manifest.languages),
    plugins: Object.fromEntries(plugins.map(p => [p.name, Object.keys(p.targets).sort()])),
  };
}

function checkRelease(release, approval) {
  const { releaseId, manifest, status, advisory } = release;
  requirePin(Number.isSafeInteger(releaseId) && releaseId > 0 &&
    isCommit(approval?.registryCommit) && isRepository(approval.repository) &&
    Object.keys(approval).length === 2, `invalid or missing approval for release ${releaseId}`);
  requirePin(manifest.schemaVersion === 1 && typeof manifest.version === 'string' && version.test(manifest.version),
    `invalid manifest version for release ${releaseId}`);
  requirePin(['active', 'deprecated', 'withdrawn'].includes(status) &&
    (status === 'active' || advisory?.trim()), `invalid status or advisory for release ${releaseId}`);
  if (manifest.documentation !== undefined) {
    const value = manifest.documentation;
    const url = typeof value === 'string' && URL.parse(value);
    requirePin(/^https:\/\/[^\s/]+(\/\S*)?$/.test(value) && url?.protocol === 'https:' &&
      !url.username && !url.password, `invalid publisher documentation for release ${releaseId}`);
  }
}

// Refresh validates v1 and its history. Offline builds join only the reviewed files,
// checking the complete search projection so a partial update cannot hide releases.
export function readCatalog(root = pin) {
  requirePin(lstatSync(root).isDirectory(), 'expected a directory');
  const files = new Map();
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    const path = join(entry.parentPath, entry.name);
    requirePin(entry.isFile(), `expected a regular file: ${path}`);
    files.set(relative(root, path).split(sep).join('/'), path);
  }
  function read(name) {
    const path = files.get(name);
    requirePin(path, `missing or repeated file: ${name}`);
    files.delete(name);
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path)));
  }

  const metadata = read('metadata.json');
  const { registryCommit, approvals } = metadata;
  requirePin(isCommit(registryCommit) && approvals && typeof approvals === 'object' &&
    !Array.isArray(approvals) && Object.keys(metadata).length === 2, 'invalid metadata');
  const index = read('plugin_db/search-index.json');
  const packages = [];
  const ids = new Set();
  const names = new Set();
  const pending = new Set(Object.keys(approvals));
  const rows = [];
  for (const name of new Set(index.releases.map(row => row.repository))) {
    requirePin(isRepository(name), `invalid repository: ${name}`);
    const pkg = read(`plugin_db/packages/${name.toLowerCase()}.json`);
    const { repositoryId, releases } = pkg;
    requirePin(pkg.schemaVersion === 1 && pkg.repository === name &&
      Number.isSafeInteger(repositoryId) && repositoryId > 0 && !ids.has(repositoryId),
      `invalid package identity: ${name}`);
    ids.add(repositoryId);
    names.add(name.toLowerCase());
    const versions = new Set();
    const tags = new Set();
    for (const release of releases) {
      const { releaseId, tag, manifest } = release;
      checkRelease(release, approvals[releaseId]);
      requirePin(pending.delete(String(releaseId)) && !tags.has(tag) && !versions.has(manifest.version),
        `duplicate release: ${name}:${tag}`);
      tags.add(tag);
      versions.add(manifest.version);
      rows.push(searchRow(pkg, release));
    }
    releases.sort((a, b) => compareVersions(b.manifest.version, a.manifest.version));
    packages.push(pkg);
  }
  let aliases = {};
  if (files.has('history/aliases.json')) {
    const history = read('history/aliases.json');
    aliases = history.aliases;
    requirePin(history.schemaVersion === 1 && Object.keys(history).length === 2 &&
      aliases && typeof aliases === 'object' && !Array.isArray(aliases), 'invalid alias history');
    for (const [name, id] of Object.entries(aliases)) {
      requirePin(isRepository(name) && name === name.toLowerCase() && !names.has(name) && ids.has(id),
        `invalid retired repository: ${name}`);
    }
  }
  requirePin(!files.size, `unexpected files: ${[...files.keys()].join(', ')}`);
  requirePin(!pending.size, `unmatched approvals: ${[...pending].join(', ')}`);
  requirePin(isDeepStrictEqual(index, { schemaVersion: 1, releases: rows }),
    'search index does not match package records');
  return { registryCommit, approvals, packages, aliases };
}

export function pluginRoute(repositoryId, plugin, version) {
  return `/plugins/${repositoryId}/${plugin}/${version}/`;
}

export function pluginMetadata(catalog, pkg, release, plugin) {
  const { docs, manifest, releaseId, tag } = release;
  if (!plugin.docsDir || !docs || !Object.hasOwn(docs.plugins, plugin.name)) return;
  const { registryCommit, repository } = catalog.approvals[releaseId];
  return {
    schemaVersion: 1, registryCommit, repository, repositoryId: pkg.repositoryId, releaseId, tag,
    plugin: plugin.name, version: manifest.version, sourceCommit: docs.sourceCommit,
    docsDir: plugin.docsDir, authors: manifest.authors, license: manifest.license,
    files: docs.plugins[plugin.name].files,
  };
}

if (import.meta.main) readCatalog(process.argv[2]);
