import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { build } from '../src/build.mjs';
import { component } from '../src/plugin-files.mjs';
import { readPluginSnapshots } from '../src/plugin-snapshots.mjs';
import { previewPlugin } from '../src/preview-plugin.mjs';
import { readCatalog } from '../src/registry.mjs';
import { fixture, workspace } from './fixtures/catalog.mjs';
import { current, guideFixture, prior } from './fixtures/plugin-guides.mjs';

for (const [path, error] of [
  ['media/chart.png.md', /conflicting path media\/chart\.png\/index\.html/],
  ['index.html/setup.md', /conflicting path index\.html/],
  ['setup..md', /invalid output path/],
]) {
  test(`only hosting and preview require a renderable output path for ${path}`, t => {
    const options = guideFixture(t, files => { files[path] = '# Setup'; });
    const { catalog, pluginRoot } = options;
    const snapshot = join(pluginRoot, '100/report/1.10.0');
    assert.throws(() => readPluginSnapshots(catalog, pluginRoot), error);
    assert.throws(() => previewPlugin(snapshot, 'docs'), error);

    rmSync(snapshot, { recursive: true });
    const pages = build(options);
    assert.ok(pages.has(prior));
    assert.ok(!pages.has(current));
    assert.ok(pages.get('/plugins/').links.some(link => link.url === 'https://example.org/tools?one=1&two=2'));
  });
}

test('unhosted guides still require valid source paths and file evidence', t => {
  const catalog = readCatalog(fixture(t));
  const root = workspace(t);
  const entry = catalog.packages[0].releases[0].docs.plugins.report;
  const [index] = entry.files;
  for (const [change, error] of [
    [{ path: 'Index.md' }, /conflicting path/],
    [{ path: 'a/../file.md' }, /invalid guide path/],
    [{ path: 'a/'.repeat(12) + 'file.md' }, /invalid guide path/],
    [{ path: `${'a'.repeat(80)}/`.repeat(3) + 'file.md' }, /invalid guide path/],
    [{ sha256: 'bad' }, /invalid file evidence/],
    [{ size: 512 * 1024 + 1 }, /invalid file size/],
  ]) {
    entry.files = [{ ...index, path: 'extra.md', ...change }, index];
    assert.throws(() => readPluginSnapshots(catalog, root), error);
  }
});

test('guide components reserve COM and LPT devices numbered 1 through 9', t => {
  const options = guideFixture(t, files => { files['lpt0/COM0.md'] = '# Ports'; });
  assert.ok(build(options).has(`${current}lpt0/COM0/`));
  for (const name of ['con', 'PRN.md', 'Aux', 'nul.png', 'COM1.md', 'com9', 'lpt1', 'LpT9.tmp.md']) {
    assert.equal(component(name), false, name);
  }
});
