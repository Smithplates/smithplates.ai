import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { search } from '../assets/search.js';
import { build } from '../src/build.mjs';
import { loadPluginGuides } from '../src/plugin-guides.mjs';
import { readCatalog } from '../src/registry.mjs';
import { createServer } from '../src/server.mjs';
import { assets, pages, projectLink } from '../src/site.mjs';
import { fixtures } from './fixtures/pages.mjs';

function workspace(t) {
  const outputRoot = mkdtempSync(join(tmpdir(), 'smithplates-site-'));
  t.after(() => rmSync(outputRoot, { recursive: true, force: true }));
  return { outputRoot, dist: join(outputRoot, 'dist') };
}

function snapshot(dist) {
  const files = new Map();
  for (const file of readdirSync(dist, { recursive: true, withFileTypes: true })) {
    if (file.isDirectory()) continue;
    const path = join(file.parentPath, file.name);
    files.set(relative(dist, path), readFileSync(path));
  }
  return files;
}

test('two clean builds produce only listed pages, assets and the same search data', t => {
  const { outputRoot, dist } = workspace(t);
  const inventory = build({ outputRoot });
  const first = snapshot(dist);
  writeFileSync(join(dist, 'obsolete.html'), 'obsolete');
  build({ outputRoot });
  assert.deepEqual(snapshot(dist), first);
  const plugins = loadPluginGuides(readCatalog());
  const expected = [
    ...[...pages, ...plugins.pages].map(({ route }) => route.endsWith('/') ? join(route.slice(1), 'index.html') : route.slice(1)),
    ...[...assets, ...plugins.assets].map(({ route }) => join(route.slice(1))),
    'search-index.json',
  ];
  assert.deepEqual([...first.keys()].sort(), expected.sort());
  const home = inventory.get('/');
  assert.ok(home.links.some(link => link.url === projectLink('smithplates:docs/tutorials/http.md')));
  const index = JSON.parse(first.get('search-index.json'));
  const indexed = [...inventory.values()].filter(page => page.route !== '/404.html' && page.searchable !== false);
  assert.deepEqual(index.map(page => page.route), indexed.map(page => page.route));
  for (const { source } of fixtures) assert.ok(![...inventory.values()].some(page => page.source === source));
  const project = index.filter(page => !page.route.startsWith('/plugins/'));
  assert.equal(search(project, '  SQLite   REPOSITORY ', '/')[0].route, '/guides/sqlite/');
  for (const [query, guide] of [
    ['SQLite quickstart', 'sqlite'], ['HTTP quickstart', 'http'], ['target matrix', 'support'],
    ['No files generated', 'troubleshooting'], ['forward migrations', 'sql/migrations'],
  ]) {
    assert.equal(search(project, query, '/')[0].route, `/guides/${guide}/`, query);
  }
  assert.ok(inventory.get('/get-started/').links.some(link => link.url === projectLink('smithplates:archive')));
  assert.deepEqual(search(project, 'zzzz-no-results'), []);
});

test('guide, article and versioned plugin resolve directly and through local search', async t => {
  const { outputRoot, dist } = workspace(t);
  const inventory = build({ outputRoot, pages: [...pages, ...fixtures], pluginRoot: workspace(t).outputRoot });
  const server = createServer(dist);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const index = await (await fetch(origin + '/search-index.json')).json();
  const matches = search(index, 'report');
  for (const { route } of fixtures) {
    const page = inventory.get(route);
    assert.ok(matches.some(result => result.route === route && result.title === page.title));
    const response = await fetch(origin + route + '?test');
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/html/);
    assert.equal(await response.text(), page.html);
  }
  assert.equal(search(index, 'report plugin')[0].route, fixtures[2].route);
  assert.ok(inventory.get(fixtures[0].route).anchors.has('run-report'));
  const css = await fetch(origin + '/assets/site.css', { method: 'HEAD' });
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /^text\/css/);
  assert.equal(await css.text(), '');
  for (const path of ['/missing/', '/test/fixtures/post.md', '/package.json']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 404);
    assert.equal(await response.text(), inventory.get('/404.html').html);
  }
});

for (const [name, markdown, error] of [
  ['missing page', '[Missing](/unknown/)', /missing page: \/unknown\//],
  ['broken fragment', '[Missing](/guides/#absent)', /missing fragment: \/guides\/#absent/],
  ['invalid local path encoding', '[Guide](/caf%E9/)', /invalid URL: \/caf%E9\//],
  ['invalid local fragment encoding', '[Guide](/guides/#caf%E9)', /invalid URL: \/guides\/#caf%E9/],
  ['invalid external URL', '[Guide](https://example.org:99999/)', /invalid URL: https:/],
  ['missing image', '![Plot](plot.png)', /missing or unsupported image: plot.png/],
  ['remote image', '![Plot](https://example.org/plot.png)', /expected a local URL: https:/],
  ['encoded remote image', '![Plot](https://example.org/caf%E9.png)', /expected a local URL: https:/],
  ['duplicate id', '## Main', /duplicate id "main"/],
]) {
  test(`build rejects ${name} and names the source file`, t => {
    const { outputRoot } = workspace(t);
    const extra = { route: '/extra/', source: 'extra.md', markdown: `# Test\n\n${markdown}` };
    assert.throws(() => build({ outputRoot, pages: [...pages, extra] }), failure => {
      assert.match(failure.message, /^extra\.md:/);
      assert.match(failure.message, error);
      return true;
    });
  });
}

test('route collisions report both files before overwriting output', t => {
  const { outputRoot, dist } = workspace(t);
  build({ outputRoot });
  const previous = snapshot(dist);
  const duplicate = { route: '/GUIDES/', source: 'other.md', markdown: '# Other' };
  assert.throws(() => build({ outputRoot, pages: [...pages, duplicate] }),
    /other\.md: duplicate route \/GUIDES\/ .*content\/guides\.md/);
  const conflict = { ...duplicate, route: '/guides/Index.html/example/' };
  assert.throws(() => build({ outputRoot, pages: [...pages, conflict] }),
    /both a file and a directory: \/guides\/index\.html/);
  assert.deepEqual(snapshot(dist), previous);
});
