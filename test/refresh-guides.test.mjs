import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import project from '../sources/smithplates.json' with { type: 'json' };
import { build } from '../src/build.mjs';
import { license, loadGuides, selected } from '../src/guides.mjs';
import { providerPins, refreshGuides } from '../src/refresh-guides.mjs';
import { siteWithGuides } from '../src/site.mjs';

const next = 'a'.repeat(40);
const lock = project.providers.map(({ repository, version, commit }) =>
  `[[package]]
name = "${basename(repository)}"
version = "${version}"
source = "git+https://github.com/${repository}.git?rev=${commit}#${commit}"
`).join('\n');

// Replay the committed Markdown without a checkout. Upstream-only targets
// need their path, type and referenced headings for the source checks.
function fixture(commit, change) {
  return {
    commit,
    checkout: 'project',
    open(directory, pin, repository) {
      const core = repository === project.repository;
      const repo = core ? project : project.providers.find(entry => entry.repository === repository);
      assert.equal(pin, core ? commit : repo.commit);
      if (!core) assert.equal(basename(directory), basename(repository));
      const contents = new Map();
      for (const path of Object.values(repo.upstream).flat()) contents.set(path, '# Reference\n');
      for (const link of repo.links) {
        const [path, id] = link.split('#');
        if (id) contents.set(path, `${contents.get(path)}\n<a id="${id}"></a>\n`);
        else if (!contents.has(path)) contents.set(path, path.endsWith('/') ? null : 'file');
      }
      for (const { path } of repo.files) {
        contents.set(path, readFileSync(join('sources/smithplates', project.commit, basename(repository), path)));
      }
      contents.set('LICENSE', license);
      contents.set('docs/.draft/notes.md', '# Draft');
      if (core) {
        contents.set('rust/Cargo.lock', lock);
        const diagram = /```mermaid\n([\s\S]*?)```/.exec(contents.get('docs/contributing/architecture.md'))[1];
        contents.set('docs/reusable-components/architecture-pipeline.mmd', diagram);
        change?.(contents);
      }
      const entries = new Map();
      for (const [path, bytes] of contents) {
        entries.set(path.replace(/\/$/, ''), { type: bytes === null ? 'tree' : 'blob' });
      }
      return {
        entries,
        read(path) {
          if (!contents.has(path)) throw new Error(`${path}: missing regular file`);
          return Buffer.from(contents.get(path));
        },
      };
    },
  };
}

function workspace(t) {
  const sources = mkdtempSync(join(tmpdir(), 'guide-refresh-'));
  t.after(() => rmSync(sources, { recursive: true, force: true }));
  for (const name of ['smithplates.json', 'smithplates']) {
    cpSync(join('sources', name), join(sources, name), { recursive: true });
  }
  return sources;
}

function snapshot(sources) {
  const files = new Map();
  for (const file of readdirSync(sources, { recursive: true })) {
    if (/\.(md|png|json)$/.test(file)) files.set(file, readFileSync(join(sources, file)));
  }
  return files;
}

test('provider versions and revisions must agree across the aggregate lock', () => {
  assert.deepEqual(providerPins(lock), project.providers.map(({ repository, version, commit }) =>
    ({ repository, version, commit })));
  assert.throws(() => providerPins(lock.replace(/#[a-f0-9]{40}/, `#${next}`)), /unexpected provider/);
  assert.throws(() => providerPins(lock.slice(lock.indexOf('\n[[package]]'))), /missing pinned package/);
  assert.throws(() => providerPins(lock + lock.replaceAll(project.providers[0].commit, next)), /conflicting pins/);
});

test('a new pin updates the guides and source links together; replay and rollback are byte-identical', async t => {
  const sources = workspace(t);
  const original = snapshot(sources);
  const updated = fixture(next, files => {
    files.set('README.md', `${files.get('README.md')}\n\n[Example](example/new.smithy)\n`);
    files.set('example/new.smithy', 'example');
  });
  const refreshed = await refreshGuides(updated, sources);
  const { projectLink } = loadGuides(refreshed, { sources });
  assert.equal(projectLink('smithplates:example/new.smithy'),
    `https://github.com/${project.repository}/blob/${next}/example/new.smithy`);
  assert.equal(projectLink('smithplates:docs/tutorials/http.md'), '/guides/http/');
  assert.deepEqual(refreshed.providers, project.providers);
  const second = snapshot(sources);
  assert.ok(![...second.keys()].some(path => path.includes(project.commit)));
  await refreshGuides(updated, sources);
  assert.deepEqual(snapshot(sources), second);
  await refreshGuides(fixture(project.commit), sources);
  assert.deepEqual(snapshot(sources), original);
});

test('candidate footers, home credits and source archive use the same pending revision', async t => {
  const sources = workspace(t);
  const candidate = await refreshGuides(fixture(next), sources);
  const site = siteWithGuides(loadGuides(candidate, { sources }));
  const inventory = build({ ...site, outputRoot: sources });
  const github = `https://github.com/${project.repository}`;
  for (const { route, html } of inventory.values()) {
    const footer = html.match(/<footer>([\s\S]*?)<\/footer>/)[1];
    assert.ok(footer.includes(`href="${github}/tree/${next}">Smithplates source at ${next.slice(0, 7)}</a>`), route);
    assert.ok(!footer.includes(project.commit), route);
    if (route === '/') {
      for (const path of ['docs/art/smithplates.png', 'docs/tutorials/http.md']) {
        assert.ok(footer.includes(`href="${github}/blob/${next}/${path}"`), path);
      }
    }
  }
  const start = inventory.get('/get-started/');
  assert.ok(start.links.some(link => link.url === `${github}/archive/${next}.tar.gz`));
});

test('rollback requires restoring both selection rules and authored links before refresh', async t => {
  const sources = workspace(t);
  const original = snapshot(sources);
  const path = 'docs/usage/new.md';
  const select = repository => {
    const routes = selected(repository);
    if (repository === project.repository) routes.set(path, '/guides/new/');
    return routes;
  };
  const sitePages = [{ route: '/', source: 'site.md', markdown: `# Site\n\n[New guide](smithplates:${path})` }];
  const updated = fixture(next, files => files.set(path, '# New guide\n'));
  await refreshGuides({ ...updated, select, sitePages }, sources);
  const active = snapshot(sources);

  const previous = fixture(project.commit);
  await assert.rejects(refreshGuides({ ...previous, select, sitePages }, sources), /new\.md: missing regular file/);
  assert.deepEqual(snapshot(sources), active);
  await assert.rejects(refreshGuides({ ...previous, sitePages }, sources), /site\.md:3: missing source .*new\.md/);
  assert.deepEqual(snapshot(sources), active);
  await refreshGuides(previous, sources);
  assert.deepEqual(snapshot(sources), original);
});

test('failed source, image, diagram and rendered-link checks leave the previous pin intact', async t => {
  const sources = workspace(t);
  const before = snapshot(sources);
  const append = line => files => files.set('README.md', `${files.get('README.md')}\n\n${line}\n`);
  for (const [change, reason] of [
    [files => files.delete('docs/tutorials/http.md'), /http\.md: missing regular file/],
    [files => files.set('docs/usage/extra.md', '# Extra'), /extra\.md: select a guide route/],
    [files => files.set('docs/art/smithplates.png', 'invalid'), /smithplates\.png: invalid PNG/],
    [files => files.set('docs/reusable-components/architecture-pipeline.mmd', 'new'), /architecture\.md: stale pipeline/],
    [files => files.set('rust/Cargo.lock', ''), /missing pinned package/],
    [append('`https://example.invalid/draft`'), /README\.md: review URL host/],
    [append('[Draft](https://example.test/draft)'), /README\.md:\d+: review external link/],
    [append('[Draft](docs/%2edraft/notes.md)'), /README\.md:\d+: invalid project path/],
    [append('See `.draft/notes.md`.'), /README\.md: non-public reference/],
    [append('![Image](docs/art/missing.png)'), /README\.md:\d+: missing or unsupported image/],
    [append('[Source](rust/missing.rs)'), /README\.md:\d+: missing source/],
    [append('[Guide](docs/tutorials/http.md#nonexistent)'), /README\.md: missing fragment/],
    [append('[More](CONTRIBUTING.md#nonexistent)'), /README\.md:\d+: missing fragment/],
  ]) {
    await assert.rejects(refreshGuides(fixture(next, change), sources), reason);
    assert.deepEqual(snapshot(sources), before);
    assert.deepEqual(readdirSync(sources).sort(), ['smithplates', 'smithplates.json']);
  }
  await assert.rejects(refreshGuides(fixture('main'), sources), /full commit SHA/);
});
