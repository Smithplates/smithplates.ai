import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { search } from '../assets/search.js';
import { build } from '../src/build.mjs';
import { compareVersions, pluginMetadata, pluginRoute, readCatalog } from '../src/registry.mjs';
import { pages } from '../src/site.mjs';
import { fixture, linux, mac, workspace } from './fixtures/catalog.mjs';

const searchFile = 'plugin_db/search-index.json';
const toolsFile = 'plugin_db/packages/example/tools.json';

function edit(root, path, change) {
  const file = join(root, path);
  const data = JSON.parse(readFileSync(file));
  change(data);
  writeFileSync(file, JSON.stringify(data));
}

test('empty registry explains review and points to bundled guides and the publisher guide', t => {
  const root = fixture(t);
  rmSync(join(root, 'plugin_db/packages'), { recursive: true });
  edit(root, searchFile, index => { index.releases = []; });
  edit(root, 'metadata.json', metadata => { metadata.approvals = {}; });
  const catalog = readCatalog(root);
  const page = build({ catalog, pluginRoot: workspace(t), outputRoot: workspace(t) }).get('/plugins/');
  assert.match(page.text, /no registered releases/);
  assert.ok(page.links.some(link => link.url.endsWith(`/blob/${catalog.registryCommit}/docs/publisher.md`)));
  assert.ok(page.links.some(link => link.url === '/guides/'));
  assert.match(page.text, /python\.http/);
  assert.doesNotMatch(page.html, /data-release|catalog-filters|Example\/Tools|{{catalog}}/);
});

test('the catalog lists exactly the pinned releases and omits publisher downloads', t => {
  const catalog = readCatalog();
  const page = build({ outputRoot: workspace(t) }).get('/plugins/');
  const releases = catalog.packages.flatMap(pkg => pkg.releases);
  const rendered = [...page.anchors].filter(id => /^release-\d+$/.test(id));
  assert.deepEqual(rendered.sort(), releases.map(r => `release-${r.releaseId}`).sort());
  const urls = new Set(page.links.map(link => link.url));
  const registry = 'https://github.com/Smithplates/rusty-smithy-plugin-registry';
  assert.ok(urls.has(`${registry}/tree/${catalog.registryCommit}/plugin_db`));
  for (const { assets, metadata } of releases) {
    for (const { url } of [...assets, metadata]) {
      if (url) assert.ok(!urls.has(url), url);
    }
  }
});

test('publisher links preserve external path and fragment encodings', t => {
  const root = fixture(t);
  const urls = ['https://example.org/guides/caf%E9', 'https://example.org/guides/#caf%E9'];
  edit(root, toolsFile, pkg => {
    pkg.releases.forEach((release, i) => { release.manifest.documentation = urls[i]; });
  });
  const page = build({ catalog: readCatalog(root), pluginRoot: workspace(t), outputRoot: workspace(t) }).get('/plugins/');
  for (const url of urls) assert.ok(page.links.some(link => link.url === url), url);
});

test('retired names point only to a known ID and cannot replace a current repository', t => {
  const root = fixture(t);
  mkdirSync(join(root, 'history'));
  const store = aliases => writeFileSync(join(root, 'history/aliases.json'), JSON.stringify({ schemaVersion: 1, aliases }));
  store({ 'old/tools': 100, 'earlier/tools': 100 });
  assert.equal(readCatalog(root).aliases['earlier/tools'], 100);
  for (const aliases of [{ 'old/tools': 999 }, { 'example/tools': 101 }, { 'Old/TOOLS': 100 }]) {
    store(aliases);
    assert.throws(() => readCatalog(root), /retired repository/);
  }
});

test('one searchable page groups versions by publisher and retains warnings and model-only releases', t => {
  const catalog = readCatalog(fixture(t));
  const outputRoot = workspace(t);
  const page = build({ catalog, pluginRoot: workspace(t), outputRoot }).get('/plugins/');
  assert.equal(page.html.match(/<section data-package>/g).length, 3);
  assert.ok(page.html.indexOf('1.10.0') < page.html.indexOf('1.9.0'));
  assert.ok(compareVersions('1.9007199254740992.0', '1.9007199254740993.0') < 0);
  for (const text of [
    'Example/Tools', 'Other/Tools', 'Generators 1.10.0 Tag tool-bravo', 'Generators 1.9.0 Tag tool-alpha',
    'A. Publisher', 'Minimum CLI 0.1.0', 'Other/Models:ids-v2', 'report', 'check-service', linux, mac,
    'Model-only package', 'ids.smithy', 'Documentation unavailable', 'Publisher documentation (external)',
    'Active Advisory: Check <output> & retry.', 'Deprecated Advisory: Switch to tool-bravo.',
    'Withdrawn — Do not install this release. Advisory: Incorrect output.',
  ]) assert.ok(page.text.includes(text), text);
  assert.match(page.html, /Check &lt;output&gt; &amp; retry\./);
  assert.doesNotMatch(page.html, /<output>|api\.github\.com|smithy-run-v1|releases\/download|href="\/plugins\/\d/);
  const index = JSON.parse(readFileSync(join(outputRoot, 'dist/search-index.json')));
  assert.deepEqual(search(index, 'check-service tool-bravo').map(page => page.route), ['/plugins/']);
});

test('only an accepted page matching the exact approval and version receives a hosted link', t => {
  const catalog = readCatalog(fixture(t));
  const pkg = catalog.packages[0];
  const [current, prior] = pkg.releases;
  const expected = pluginMetadata(catalog, pkg, prior, prior.manifest.plugins[0]);
  assert.equal(expected.repository, 'Old/Tools');
  assert.equal(expected.registryCommit, catalog.approvals['201'].registryCommit);
  assert.equal(expected.docsDir, 'docs/report/');
  assert.equal(pluginMetadata(catalog, pkg, current, current.manifest.plugins[1]), undefined);
  const oldRoute = pluginRoute(100, 'report', '1.9.0');
  const newRoute = pluginRoute(100, 'report', '1.10.0');
  const doc = { source: 'fixture.md', markdown: '# Report guide' };
  const outputRoot = workspace(t);
  const pluginRoot = workspace(t);
  const render = verifiedPlugin => build({
    outputRoot, catalog, pluginRoot,
    pages: [...pages, { ...doc, route: oldRoute, verifiedPlugin }, { ...doc, route: newRoute, verifiedPlugin }],
  }).get('/plugins/');
  for (const metadata of [undefined, { ...expected, releaseId: 202 }, { ...expected, repository: pkg.repository },
    { ...expected, registryCommit: catalog.registryCommit }, { ...expected, files: [] }]) {
    assert.doesNotMatch(render(metadata).html, /href="\/plugins\/\d/);
  }
  const result = render(expected);
  assert.ok(result.links.some(link => link.url === oldRoute));
  assert.ok(!result.links.some(link => link.url === newRoute));
  assert.ok(result.links.some(link => link.url === current.manifest.documentation));
});

test('a package-only advisory change reaches search even when the search rows stay identical', t => {
  const root = fixture(t);
  const outputRoot = workspace(t);
  const pluginRoot = workspace(t);
  build({ catalog: readCatalog(root), pluginRoot, outputRoot });
  edit(root, toolsFile, pkg => { pkg.releases[1].advisory = 'Issue resolved.'; });
  edit(root, 'metadata.json', pin => { pin.registryCommit = 'e'.repeat(40); });
  const page = build({ catalog: readCatalog(root), pluginRoot, outputRoot }).get('/plugins/');
  assert.match(page.text, /Active Advisory: Issue resolved\./);
  assert.doesNotMatch(page.text, /Check <output>/);
  assert.match(page.html, /\/tree\/e{40}\/plugin_db/);
});

for (const [reason, path, change, expected] of [
  ['missing approval', 'metadata.json', pin => { delete pin.approvals['201']; }, /missing approval/],
  ['unmatched approval', 'metadata.json', pin => { pin.approvals['999'] = pin.approvals['201']; }, /unmatched approvals/],
  ['inconsistent status', searchFile, index => { index.releases[0].status = 'active'; }, /index does not match/],
  ['different targets', searchFile, index => { index.releases[0].plugins.report = [mac]; }, /index does not match/],
  ['missing release', toolsFile, pkg => { pkg.releases.pop(); }, /unmatched approvals/],
  ['absent advisory', toolsFile, pkg => { delete pkg.releases[0].advisory; }, /invalid status or advisory/],
  ['unsafe link', toolsFile, pkg => { pkg.releases[1].manifest.documentation = 'javascript:alert(1)'; }, /invalid publisher/],
]) {
  test(`offline build rejects ${reason}`, t => {
    const root = fixture(t);
    edit(root, path, change);
    assert.throws(() => readCatalog(root), expected);
  });
}

test('offline build rejects symlinks in the reviewed pin', t => {
  const root = fixture(t);
  const path = join(root, toolsFile);
  renameSync(path, path + '.old');
  symlinkSync(path + '.old', path);
  assert.throws(() => readCatalog(root), /regular file/);
});
