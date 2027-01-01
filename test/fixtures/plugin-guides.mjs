import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pluginMetadata, readCatalog } from '../../src/registry.mjs';
import { fixture, workspace } from './catalog.mjs';

export const current = '/plugins/100/report/1.10.0/';
export const prior = '/plugins/100/report/1.9.0/';
export const latest = '/plugins/100/report/latest/';
export const other = '/plugins/101/report/1.9.0/';
export const check = '/plugins/100/check-service/1.9.0/';
export const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPomLkKAAN4AcwrREGbAAAAAElFTkSuQmCC', 'base64');

export function write(path, bytes) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
}

export function edit(path, change) {
  const value = JSON.parse(readFileSync(path));
  change(value);
  write(path, JSON.stringify(value));
}

function content(name, version) {
  return {
    'index.md': `# Introduction

Read [Setup](guides/setup.md?mode=full#options) for ${name} ${version}.
See [Basics](basics/) and [the manual](https://example.org/manual).
Read [the source](https://github.com/Example/Tools/blob/main/README.md#start).

![Sample](media/chart.png)
`,
    'media/chart.png': png,
    'guides/setup.md': `# Setup

## Options

| Guide | Example |
| --- | --- |
| [Overview](../index.md) | ![Sample](../media/chart.png) |

[Repository](../../../README.md#start) · [Examples](../../../examples/) · [Options](#options)

\`\`\`smithy
string Report
\`\`\`
`,
    'basics/index.md': '# Basics\n\n[Back](../)\n',
    ...(version === '1.10.0' ? { 'new.md': '# New features\n' } : {}),
  };
}

export function guideFixture(t, change = () => {}) {
  const root = fixture(t);
  const pluginRoot = workspace(t);
  const outputRoot = workspace(t);
  const indexPath = join(root, 'plugin_db/search-index.json');
  const index = JSON.parse(readFileSync(indexPath));
  for (const owner of ['example', 'other']) {
    edit(join(root, `plugin_db/packages/${owner}/tools.json`), pkg => {
      for (const release of pkg.releases) {
        const { manifest, releaseId } = release;
        const { version } = manifest;
        const row = index.releases.find(item => item.tag === release.tag);
        row.status = release.status = 'active';
        if (releaseId !== 202) delete release.advisory;
        if (owner === 'other') {
          manifest.plugins[0].name = 'report';
          row.plugins = { report: Object.keys(manifest.plugins[0].targets) };
        }
        manifest.license = 'MIT';
        const docs = release.docs = { sourceCommit: release.metadata.commit, plugins: {} };
        if (releaseId === 201) {
          delete release.metadata.commit;
          release.metadata.asset = 'rusty-smithy.json';
        }
        for (const plugin of manifest.plugins) {
          if (releaseId === 202 && plugin.name !== 'report') continue;
          plugin.docsDir = `docs/${plugin.name}/`;
          const records = content(plugin.name, version);
          if (releaseId === 202) change(records);
          const files = Object.keys(records).sort().map(path => {
            const bytes = Buffer.from(records[path]);
            write(join(pluginRoot, String(pkg.repositoryId), plugin.name, version, 'docs', path), bytes);
            return { path, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
          });
          docs.plugins[plugin.name] = { files };
        }
      }
    });
  }
  write(indexPath, JSON.stringify(index));
  const catalog = readCatalog(root);
  for (const pkg of catalog.packages) {
    for (const release of pkg.releases) {
      for (const plugin of release.manifest.plugins ?? []) {
        const data = pluginMetadata(catalog, pkg, release, plugin);
        if (!data) continue;
        const path = join(pluginRoot, String(data.repositoryId), data.plugin, data.version, 'metadata.json');
        write(path, JSON.stringify(data, null, 2));
      }
    }
  }
  return { catalog, pluginRoot, outputRoot };
}
