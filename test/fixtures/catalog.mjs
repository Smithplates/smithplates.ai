import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const linux = 'x86_64-unknown-linux-gnu';
export const mac = 'aarch64-apple-darwin';

const model = { asset: 'ids.smithy', sha256: 'a'.repeat(64) };
const binary = { asset: 'tool', sha256: 'b'.repeat(64) };
const report = {
  name: 'report', protocol: 'smithy-run-v1', args: [], docsDir: 'docs/report/',
  targets: { [linux]: binary },
};
const check = {
  name: 'check-service', protocol: 'smithy-run-v1', args: [], targets: { [mac]: binary },
};

// Publication order deliberately differs from numeric version order.
const releases = [
  ['Example/Tools', 100, 201, '1.9.0', 'tool-alpha', 'deprecated', 'Switch to tool-bravo.'],
  ['Example/Tools', 100, 202, '1.10.0', 'tool-bravo', 'active', 'Check <output> & retry.'],
  ['Other/Models', 102, 204, '2.0.0', 'ids-v2', 'active'],
  ['Other/Tools', 101, 203, '1.9.0', 'build-3', 'withdrawn', 'Incorrect output.'],
];

export function workspace(t) {
  const root = mkdtempSync(join(tmpdir(), 'catalog-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

export function fixture(t) {
  const root = workspace(t);
  const files = {};
  const approvals = {};
  const rows = [];
  for (const [repository, repositoryId, releaseId, version, tag, status, advisory] of releases) {
    const path = `plugin_db/packages/${repository.toLowerCase()}.json`;
    const pkg = files[path] ??= { schemaVersion: 1, repository, repositoryId, releases: [] };
    const commit = releaseId.toString(16).padStart(40, '0');
    approvals[releaseId] = { registryCommit: commit, repository: releaseId === 201 ? 'Old/Tools' : repository };
    const name = repositoryId === 102 ? 'Identifiers' : 'Generators';
    const summary = { name, description: `${name} for testing.`, version, authors: ['A. Publisher'] };
    const manifest = { ...summary, schemaVersion: 1 };
    const publishedAt = `2026-01-0${205 - releaseId}T00:00:00Z`;
    const release = {
      tag, releaseId, publishedAt, status, advisory, manifest,
      metadata: { commit, size: 10, sha256: 'c'.repeat(64) },
      assets: [{
        ...(repositoryId === 102 ? model : binary), assetId: releaseId + 500, size: 10,
        url: `https://api.github.com/repos/${repository}/releases/assets/${releaseId + 500}`,
      }],
    };
    const row = { repository, repositoryId, tag, publishedAt, status, ...summary, keywords: [], languages: [], plugins: {} };
    if (repositoryId === 102) {
      manifest.models = [model];
    } else if (repositoryId === 101) {
      manifest.plugins = [check];
      manifest.languages = row.languages = ['rust'];
      row.plugins = { 'check-service': [mac] };
    } else {
      manifest.plugins = [report, check];
      manifest.languages = row.languages = ['python'];
      manifest.minimumCliVersion = row.minimumCliVersion = '0.1.0';
      manifest.documentation = 'https://example.org/tools?one=1&two=2';
      manifest.dependencies = [{ repository: 'Other/Models', tag: 'ids-v2' }];
      manifest.license = 'MIT';
      const files = [{ path: 'index.md', size: 8, sha256: 'd'.repeat(64) }];
      release.docs = { sourceCommit: commit, plugins: { report: { files } } };
      row.plugins = { report: [linux], 'check-service': [mac] };
    }
    pkg.releases.push(release);
    rows.push(row);
  }
  files['metadata.json'] = { registryCommit: 'f'.repeat(40), approvals };
  files['plugin_db/search-index.json'] = { schemaVersion: 1, releases: rows };
  for (const [path, document] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(document));
  }
  return root;
}
