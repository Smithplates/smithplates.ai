import { lstatSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  checkFiles, checkOutputPaths, claimPath, component, directory, guidePath, readDocs, requireGuide, text,
} from './plugin-files.mjs';
import { pluginMetadata, pluginRoute } from './registry.mjs';

const pluginRoot = resolve(import.meta.dirname, '../content/plugins');

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function nonblank(value) {
  return typeof value === 'string' && value.trim();
}

function approvals(catalog) {
  const approved = new Map();
  for (const pkg of catalog.packages) {
    for (const release of pkg.releases) {
      const { manifest, docs, metadata, releaseId } = release;
      const source = `${pkg.repository} release ${releaseId}`;
      const plugins = (manifest.plugins ?? []).filter(plugin => Object.hasOwn(plugin, 'docsDir'));
      if (!plugins.length) {
        requireGuide(docs === undefined, source, 'unexpected documentation evidence');
        continue;
      }
      requireGuide(manifest.version.length <= 100 && nonblank(manifest.license) &&
        Array.isArray(manifest.authors) && manifest.authors.length && manifest.authors.every(nonblank),
        source, 'invalid documentation version, authors or license');
      requireGuide(object(docs) && Object.keys(docs).length === 2 && object(docs.plugins) &&
        Object.keys(docs.plugins).length === plugins.length && typeof docs.sourceCommit === 'string' &&
        /^[0-9a-f]{40}$/.test(docs.sourceCommit) && object(metadata) &&
        (Object.hasOwn(metadata, 'commit') ? metadata.commit === docs.sourceCommit : metadata.asset === 'rusty-smithy.json'),
        source, 'invalid documentation evidence or source commit');
      const names = new Set(), directories = new Map();
      const budget = { count: 0, bytes: 0 };
      for (const plugin of plugins) {
        const { name } = plugin;
        requireGuide(component(name) && !names.has(name.toLowerCase()), source, 'invalid or duplicate plugin name');
        names.add(name.toLowerCase());
        const docsDir = guidePath(plugin.docsDir, source, true);
        claimPath(directories, docsDir, source, true);
        const entry = docs.plugins[name];
        requireGuide(Object.hasOwn(docs.plugins, name) && object(entry) && Object.keys(entry).length === 1,
          source, `invalid evidence for ${name}`);
        checkFiles(entry.files, docsDir, budget);
        const expected = pluginMetadata(catalog, pkg, release, plugin);
        const route = pluginRoute(pkg.repositoryId, name, manifest.version);
        approved.set(route, { expected, route, docsDir, pkg, release });
      }
    }
  }
  return approved;
}

function checkMetadata(file, expected) {
  const info = lstatSync(file, { throwIfNoEntry: false });
  requireGuide(info?.isFile() && info.size > 0 && info.size <= 1024 * 1024, file, 'expected a regular metadata file up to 1 MiB');
  const json = text(readFileSync(file), file);
  let actual;
  try {
    actual = JSON.parse(json, (key, value, context) => {
      if (typeof value === 'number' && !/^\d+$/.test(context.source)) throw new Error('expected an integer');
      return value;
    });
  } catch {
    throw new Error(`${file}: invalid JSON`);
  }
  requireGuide(isDeepStrictEqual(actual, expected), file, 'metadata differs from the registry approval');
  // JSON.parse keeps only the last occurrence of a key. Count object members
  // outside string literals as well, so even escaped duplicate keys fail.
  const members = raw => raw.replace(/"(?:[^"\\]|\\.)*"/g, '').split(':').length;
  requireGuide(members(json) === members(JSON.stringify(expected)), file, 'duplicate metadata key');
}

// Any subset of approved versions may have completed site review. Once a
// version appears here, its entire tree must match the original approval.
export function readPluginSnapshots(catalog, root = pluginRoot) {
  root = resolve(root);
  const approved = approvals(catalog);
  const snapshots = [];
  if (root === pluginRoot && !lstatSync(root, { throwIfNoEntry: false })) return snapshots;
  const names = new Map();
  for (const id of directory(root)) {
    const plugins = directory(join(root, id));
    requireGuide(plugins.length, id, 'empty publisher directory');
    for (const name of plugins) {
      const versions = directory(join(root, id, name));
      requireGuide(versions.length, `${id}/${name}`, 'empty plugin directory');
      for (const version of versions) {
        const path = join(root, id, name, version);
        const guide = approved.get(pluginRoute(id, name, version));
        requireGuide(guide, path, 'unreviewed plugin or version; check the registry pin');
        claimPath(names, `${id}/${name}/${version}`, path);
        requireGuide(isDeepStrictEqual(directory(path), ['docs', 'metadata.json']), path,
          'expected only docs/ and metadata.json');
        checkMetadata(join(path, 'metadata.json'), guide.expected);
        checkOutputPaths(guide.expected.files, guide.docsDir);
        const files = readDocs(join(path, 'docs'), guide.docsDir, guide.expected.files);
        snapshots.push({ ...guide, files });
      }
    }
  }
  return snapshots;
}
