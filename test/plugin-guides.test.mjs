import assert from 'node:assert/strict';
import { readFileSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { search } from '../assets/search.js';
import { build, buildPreview } from '../src/build.mjs';
import { loadPluginGuides } from '../src/plugin-guides.mjs';
import { readPluginSnapshots } from '../src/plugin-snapshots.mjs';
import { previewPlugin } from '../src/preview-plugin.mjs';
import { workspace } from './fixtures/catalog.mjs';
import { check, current, edit, guideFixture, latest, other, png, prior, write } from './fixtures/plugin-guides.mjs';

const snapshot = ({ pluginRoot }) => join(pluginRoot, '100/report/1.10.0');
const index = ({ outputRoot }) => JSON.parse(readFileSync(join(outputRoot, 'dist/search-index.json')));
const read = ({ catalog, pluginRoot }) => readPluginSnapshots(catalog, pluginRoot);

test('only exact reviewed versions receive catalog links, scoped navigation and searchable pages', t => {
  const options = guideFixture(t);
  const pages = build(options);
  const catalog = pages.get('/plugins/');
  for (const route of [current, prior, other, check]) {
    const page = pages.get(route);
    const { version, plugin, sourceCommit, registryCommit, tag } = page.verifiedPlugin;
    const repository = route === other ? 'Other/Tools' : 'Example/Tools';
    assert.ok(catalog.links.some(link => link.url === route));
    assert.ok(page.title.includes(`${plugin} ${version} · ${repository}`));
    assert.match(page.html, /Documentation by A\. Publisher · License: MIT/);
    assert.ok(page.body.includes(`https://github.com/${repository}/releases/tag/${tag}`));
    assert.ok(page.body.includes(`https://github.com/${repository}/blob/${sourceCommit}/docs/${plugin}/index.md`));
    assert.ok(page.body.includes(`/commit/${registryCommit}`));
    assert.deepEqual(readFileSync(join(options.outputRoot, 'dist', route, 'media/chart.png')), png);
    assert.ok(page.links.some(link => link.url === `${route}guides/setup/?mode=full#options`));
    assert.ok(page.links.some(link => link.url === `${route}basics/`));
    assert.ok(page.links.some(link => link.url === 'https://example.org/manual'));
    const ref = route === other ? 'main' : sourceCommit;
    assert.ok(page.links.some(link => link.url === `https://github.com/Example/Tools/blob/${ref}/README.md#start`));
    const nested = pages.get(`${route}guides/setup/`);
    assert.ok(nested.anchors.has('options'));
    assert.match(nested.body, /<table tabindex="0">/);
    assert.match(nested.body, /<code class="language-smithy">string Report\n<\/code>/);
    assert.ok(nested.links.some(link => link.url === `${route}guides/setup/#options`));
    assert.ok(nested.links.some(link => link.url === `${route}media/chart.png`));
    assert.ok(nested.links.some(link => link.url === `https://github.com/${repository}/blob/${sourceCommit}/README.md#start`));
    assert.ok(nested.links.some(link => link.url === `https://github.com/${repository}/tree/${sourceCommit}/examples`));
  }
  assert.equal(pages.get(prior).verifiedPlugin.repository, 'Old/Tools');
  assert.doesNotMatch(pages.get(prior).html, /github\.com\/Old\/Tools/);
  assert.ok(pages.get(current).body.includes('Check &lt;output&gt; &amp; retry.'));
  assert.ok(pages.get(current).body.indexOf('basics · Basics') < pages.get(current).body.indexOf('guides/setup · Setup'));
  assert.ok(pages.get(prior).body.indexOf('1.10.0 · Active') < pages.get(prior).body.indexOf('1.9.0 · Active'));
  assert.ok(pages.get(`${current}new/`).body.includes(`href="${prior}">1.9.0 · Active · Overview`));
  assert.ok(!pages.get(current).links.some(link => [other, check].includes(link.url)));
  assert.equal(pages.get(latest).body, pages.get(current).body);
  assert.equal(pages.get(latest).verifiedPlugin, undefined);
  assert.equal(pages.get('/plugins/100/check-service/latest/').body, pages.get(check).body);
  assert.ok(!pages.has('/plugins/100/check-service/1.10.0/'));
  const rows = index(options);
  assert.ok(!rows.some(row => row.route.endsWith('/latest/')));
  for (const [query, route] of [
    ['report example/tools 1.10.0', current],
    ['report example/tools 1.10.0 setup', `${current}guides/setup/`],
    ['report example/tools 1.9.0 introduction', prior],
    ['report other/tools 1.9.0 introduction', other],
    ['check-service example/tools 1.9.0 introduction', check],
  ]) assert.equal(search(rows, query)[0].route, route);
});

test('absent site review leaves the external fallback and selects the highest hosted active version', t => {
  const options = guideFixture(t);
  rmSync(snapshot(options), { recursive: true });
  const pages = build(options);
  assert.ok(!pages.has(current));
  assert.equal(pages.get(latest).body, pages.get(prior).body);
  const links = pages.get('/plugins/').links;
  assert.ok(!links.some(link => link.url === current));
  assert.ok(links.some(link => link.url === 'https://example.org/tools?one=1&two=2'));
});

test('keep publisher documentation and pin old repository names and encoded tag links after transfers', t => {
  const options = guideFixture(t, files => {
    files['index.md'] += `
[Source](https://github.com/Middle/Tools/blob/v1.10.0+build.1/file.md)
[Other](https://github.com/Middle/Tools/tree/v1.10.0%2bbuild.1/src)
[Unrelated](https://github.com/Other/Old/blob/main/file.md)
`;
  });
  const { catalog } = options;
  const pkg = catalog.packages[0];
  pkg.repository = 'Final/Project';
  catalog.aliases = { 'example/tools': 100, 'middle/tools': 100, 'other/old': 101 };
  const [newer, older] = pkg.releases;
  newer.tag = 'v1.10.0+build.1';
  edit(`${snapshot(options)}/metadata.json`, data => { data.tag = newer.tag; });
  older.manifest.documentation = 'https://example.org/archive?x=1&y=2';
  const pages = build(options);
  const links = route => pages.get(route).links.map(link => link.url);
  const base = 'https://github.com/Final/Project';
  assert.ok(links(prior).includes(older.manifest.documentation));
  assert.ok(links(prior).includes(`${base}/blob/${older.docs.sourceCommit}/README.md#start`));
  assert.ok(links(current).includes(`${base}/blob/${newer.docs.sourceCommit}/file.md`));
  assert.ok(links(current).includes(`${base}/tree/${newer.docs.sourceCommit}/src`));
  assert.ok(links(current).includes('https://github.com/Other/Old/blob/main/file.md'));
});

test('a move keeps routes and approvals; withdrawals retain warnings but lose search and latest', t => {
  const options = guideFixture(t);
  const pkg = options.catalog.packages[0];
  const [newer, older] = pkg.releases;
  const initial = build(options);
  pkg.repository = 'Moved/Workshop';
  newer.status = 'withdrawn';
  newer.advisory = 'Incorrect results <stop> & update.';
  let pages = build(options);
  assert.equal(pages.get(latest).body, pages.get(prior).body);
  assert.deepEqual(pages.get(current).verifiedPlugin, initial.get(current).verifiedPlugin);
  for (const route of [current, `${current}guides/setup/`]) {
    assert.match(pages.get(route).body, /Withdrawn — Do not install this release/);
    assert.match(pages.get(route).body, /Incorrect results &lt;stop&gt; &amp; update\./);
    assert.match(pages.get(route).body, /github\.com\/Moved\/Workshop\/blob\//);
    assert.ok(!index(options).some(row => row.route === route));
  }
  older.status = 'deprecated';
  older.advisory = 'Use a different generator.';
  pages = build(options);
  assert.ok(!pages.has(latest));
  assert.throws(() => readFileSync(join(options.outputRoot, 'dist', latest, 'index.html')), /ENOENT/);
  assert.match(pages.get(prior).body, /Deprecated/);
  assert.match(pages.get(prior).body, /Use a different generator\./);
  assert.match(pages.get(current).body, /No latest guide/);
  assert.doesNotMatch(pages.get(current).body, /\/latest\//);
  assert.equal(pages.get('/plugins/101/report/latest/').body, pages.get(other).body);
});

for (const [reason, change, error] of [
  ['unreviewed version', path => renameSync(path, path + '1'), /unreviewed plugin or version/],
  ['metadata added field', path => edit(`${path}/metadata.json`, data => { data.guide = true; }), /differs/],
  ['wrong approval', path => edit(`${path}/metadata.json`, data => { data.registryCommit = 'a'.repeat(40); }), /differs/],
  ['wrong source', path => edit(`${path}/metadata.json`, data => { data.sourceCommit = 'b'.repeat(40); }), /differs/],
  ['rounded number', path => {
    const file = `${path}/metadata.json`;
    write(file, readFileSync(file, 'utf8').replace('"repositoryId": 100', '"repositoryId": 100.0000000000000001'));
  }, /invalid JSON/],
  ['duplicate metadata key', path => {
    const json = readFileSync(`${path}/metadata.json`, 'utf8');
    write(`${path}/metadata.json`, '{"\\u0074ag":"other",' + json.slice(1));
  }, /duplicate metadata key/],
  ['missing metadata', path => rmSync(`${path}/metadata.json`), /expected only/],
  ['extra file', path => write(`${path}/docs/extra.md`, '# Surprise'), /unreviewed file/],
  ['missing file', path => rmSync(`${path}/docs/new.md`), /missing reviewed files/],
  ['size mismatch', path => write(`${path}/docs/index.md`, '# Short'), /size mismatch/],
  ['digest mismatch', path => {
    const file = `${path}/docs/index.md`;
    write(file, readFileSync(file, 'utf8').replace('Introduction', 'Intr0duction'));
  }, /digest mismatch/],
]) {
  test(`snapshot rejects ${reason}`, t => {
    const options = guideFixture(t);
    change(snapshot(options));
    assert.throws(() => read(options), error);
  });
}

test('symlinks at every level are rejected even when the target bytes are correct', t => {
  for (const suffix of ['', '100', '100/report', '100/report/1.10.0', '100/report/1.10.0/metadata.json',
    '100/report/1.10.0/docs', '100/report/1.10.0/docs/guides', '100/report/1.10.0/docs/media/chart.png']) {
    const options = guideFixture(t);
    const file = join(options.pluginRoot, suffix);
    const original = join(workspace(t), 'original');
    renameSync(file, original);
    symlinkSync(original, file);
    assert.throws(() => read(options), /directory|regular|invalid guide path/, suffix);
    if (!suffix) rmSync(file);
  }
});

test('validate the reviewed evidence independently and enforce quotas over all plugins in the release', t => {
  const options = guideFixture(t);
  const invalid = (change, error) => {
    const catalog = structuredClone(options.catalog);
    const [release, previous] = catalog.packages[0].releases;
    change(release, release.docs.plugins.report.files, previous);
    assert.throws(() => readPluginSnapshots(catalog, options.pluginRoot), error);
  };
  invalid(release => { release.metadata.commit = 'e'.repeat(40); }, /source commit/);
  invalid(release => { release.docs.plugins.extra = {}; }, /evidence/);
  invalid(release => { delete release.docs.plugins.report; }, /evidence/);
  invalid(release => { release.docs.extra = {}; }, /evidence/);
  invalid(release => {
    const plugin = release.manifest.plugins[1];
    plugin.name = 'Report';
    plugin.docsDir = 'docs/second';
    release.docs.plugins.Report = release.docs.plugins.report;
  }, /duplicate plugin/);
  invalid(release => { release.manifest.license = ' '; }, /license/);
  invalid(release => { release.manifest.authors = []; }, /authors/);
  invalid(release => { release.manifest.version = '1'.repeat(100) + '.2.3'; }, /version/);
  for (const value of [null, '', 'docs//', '../docs', 'doc/CON', 'a.'.repeat(10), 'd/'.repeat(13)]) {
    invalid(release => { release.manifest.plugins[0].docsDir = value; }, /invalid guide path/);
  }
  invalid((_, files) => files.reverse(), /strictly sorted/);
  invalid((_, files) => { files[0].sha256 = 'A'.repeat(64); }, /invalid file evidence/);
  invalid((_, files) => { files[0].extra = null; }, /invalid file evidence/);
  invalid((_, files) => { files[0].size = 0; }, /invalid file size/);
  invalid((_, files) => { files[0].size = 512 * 1024 + 1; }, /invalid file size/);
  invalid((_, files) => { files.find(f => f.path.endsWith('png')).size = 2 * 1024 * 1024 + 1; }, /invalid file size/);
  invalid((_, files) => files.splice(files.findIndex(f => f.path === 'index.md'), 1), /missing index\.md/);
  invalid((_, files, previous) => {
    previous.docs.plugins.report.files.push(...Array.from({ length: 124 }, (_, i) =>
      ({ ...files[0], path: `z${String(i).padStart(3, '0')}.md` })));
  }, /exceeds 128/);
  invalid((_, files, previous) => {
    previous.docs.plugins.report.files.push(...Array.from({ length: 4 }, (_, i) =>
      ({ ...files[0], size: 2 * 1024 * 1024, path: `z${i}.png` })));
  }, /8 MiB/);
});

test('reject ambiguous routes and case collisions, including directory prefixes', t => {
  for (const pair of [
    ['foo.md', 'foo/index.md'], ['foo.md', 'FOO.md'], ['Foo/a.md', 'foo/b.md'],
    ['Foo.md', 'foo/b.md'], ['foo.png', 'foo.png.md'], ['Index.html/file.md', 'index.md'],
  ]) {
    const options = guideFixture(t, files => {
      for (const name of pair) files[name] = '# Title';
    });
    assert.throws(() => read(options), /docs\/report\/.*:1: conflicting path .*also docs\/report\/.*:1/);
  }
});

test('even matching evidence cannot admit malformed content or non-document files', t => {
  for (const [file, bytes, error] of [
    ['bad.md', Buffer.from([0xff]), /invalid UTF-8/], ['bad.md', 'a\0', /unexpected NUL/],
    ['bad.png', Buffer.from(png.subarray(0, 42)), /invalid image/], ['bad.jpg', png, /invalid image/],
    ['bad.webp', 'RIFF', /invalid image/], ['bad.gif', '<script>', /invalid image/],
    ['bad.svg', '<svg/>', /invalid guide path/], ['script.js', 'run()', /invalid guide path/],
    ['bad.MD', '# Bad', /invalid guide path/], ['lPt1.tmp.md', '# Bad', /invalid guide path/],
  ]) {
    const options = guideFixture(t, files => { files[file] = bytes; });
    assert.throws(() => read(options), error, file);
  }
});

test('recognize synthetic one-pixel JPEG, GIF and WebP containers and reject truncation', t => {
  const root = workspace(t);
  write(join(root, 'docs/index.md'), '# Images');
  for (const [extension, sample] of [
    ['jpg', '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKwBQz//2Q=='],
    ['gif', 'R0lGODdhAQABAIEAAIiZqgAAAAAAAAAAACwAAAAAAQABAAAIBAABBAQAOw=='],
    ['webp', 'UklGRjAAAABXRUJQVlA4ICQAAABwAQCdASoBAAEAAUAmJYwCdAFAAAD+6SIYElas3TlmcK8+AAA='],
  ]) {
    const bytes = Buffer.from(sample, 'base64');
    const path = join(root, `docs/sample.${extension}`);
    write(path, bytes.subarray(0, -1));
    assert.throws(() => previewPlugin(root, 'docs'), /invalid image/);
    write(path, bytes);
    assert.doesNotThrow(() => previewPlugin(root, 'docs'));
  }
});

test('publishers cannot supply scripts, includes, markup, layouts or the project renderer', t => {
  const options = guideFixture(t, files => {
    files['index.md'] += `
<script>window.publisherRan = true</script>
<img src="https://example.org/pixel" onerror="run()">
<details>
<summary>Not active</summary>
<a id="example"></a>
{{include "../hidden.md"}}

[unsafe](javascript:run())

\`\`\`html
<script>example()</script>
\`\`\`
`;
  });
  const page = build(options).get(current);
  assert.match(page.body, /&lt;script&gt;window\.publisherRan/);
  assert.match(page.body, /&lt;details&gt;/);
  assert.match(page.body, /{{include/);
  assert.doesNotMatch(page.body, /<script|<a id=|href="javascript:|<img src="https:|<summary>Not active/);
  assert.equal(page.layout, undefined);
});

for (const [input, line, error] of [
  ['First line\n[Bad](absent.md)', 4, /missing guide page/],
  ['`Long\ncode` [Bad](absent.md)', 4, /missing guide page/],
  ['[OK](\n../index.md\n) [Bad](absent.md)', 5, /missing guide page/],
  ['[Bad][missing]', 3, /missing reference/],
  ['![Bad][missing]', 3, /missing reference/],
  ['[Bad](../index.md#missing)', 3, /missing guide fragment/],
  ['[Bad](#missing)', 3, /missing guide fragment/],
  ['![Bad](absent.png)', 3, /missing or unsupported image/],
  ['![Bad](https://example.org/remote.png)', 3, /local image/],
  ['![Bad](data:image/png;base64,TQ==)', 3, /relative path/],
  ['![Bad](../../../image.png)', 3, /outside the documentation/],
  ['[Bad](../../../../elsewhere)', 3, /leaves the publisher repository/],
  ['[Bad](//example.org/other)', 3, /relative path/],
  ['[Bad](%2Fassets%2Fsite.css)', 3, /relative path/],
  ['[Bad](https://user@example.org/)', 3, /external link/],
  ['[Bad](../%FF.md)', 3, /invalid URL encoding/],
  ['[Bad](smithplates:archive)', 3, /relative path/],
  ['[Bad][ref]\n\n[ref]: ../index.md\n[Ref]: ../new.md', 6, /duplicate reference/],
  ['## Main', 3, /conflicting heading/],
  ['| Name |\n| --- |\n| [Bad](missing.md) |', 5, /missing guide page/],
]) {
  test(`link errors include the publisher path and line: ${JSON.stringify(input)}`, t => {
    const options = guideFixture(t, files => { files['guides/setup.md'] = `# Setup\n\n${input}\n\n## Options`; });
    assert.throws(() => loadPluginGuides(options.catalog, options.pluginRoot), failure => {
      assert.ok(failure.message.startsWith(`docs/report/guides/setup.md:${line}:`), failure.message);
      assert.match(failure.message, error);
      return true;
    });
  });
}

test('publishers can check a local checkout without a catalog or site approval', t => {
  const root = workspace(t);
  const from = join(root, 'docs/report');
  write(`${from}/index.md`, '# Report\n\n[Configure](guides/start.md#configure)');
  write(`${from}/guides/start.md`, '# Configure\n\n[Source](../../../README.md) ![Chart](../chart.png)');
  write(`${from}/chart.png`, png);
  assert.throws(() => previewPlugin(root, 'docs/report'), /guides\/start\.md:3: missing or unsafe repository path/);
  write(join(root, 'README.md'), '# Source');
  const result = previewPlugin(root, 'docs/report/');
  assert.equal(result.pages.size, 2);
  assert.equal(result.assets.length, 1);
  const preview = buildPreview(result, workspace(t));
  assert.ok(preview.has('/preview/'));
  assert.ok(!preview.has('/plugins/'));
  assert.ok(preview.get('/preview/guides/start/').links.some(link => link.url === '/#repository-files'));
  write(`${from}/index.md`, '# Report\n\n[Configure](guides/start.md#missing)');
  assert.throws(() => previewPlugin(root, 'docs/report'), /index\.md:3: missing guide fragment/);
  symlinkSync('docs', join(root, 'alias'));
  assert.throws(() => previewPlugin(root, 'alias/report'), /unsafe repository path/);
});
