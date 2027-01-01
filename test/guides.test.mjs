import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseFragment } from 'parse5';
import project from '../sources/smithplates.json' with { type: 'json' };
import { build } from '../src/build.mjs';
import { projectGuide } from '../src/guide-markdown.mjs';
import { loadGuides, selected } from '../src/guides.mjs';
import { renderMarkdown } from '../src/markdown.mjs';
import { pages, projectLink } from '../src/site.mjs';

function workspace(t) {
  const root = mkdtempSync(join(tmpdir(), 'guide-build-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('published guides have pinned provenance; upstream-only pages stay out of search', t => {
  const outputRoot = workspace(t);
  const inventory = build({ outputRoot });
  const index = JSON.parse(readFileSync(join(outputRoot, 'dist/search-index.json')));
  const all = [project, ...project.providers];
  for (const repo of all) {
    assert.deepEqual(new Map(repo.files.map(file => [file.path, file.route])), selected(repo.repository));
    const paths = new Set(Object.values(repo.upstream).flat());
    for (const { path, route, url } of repo.files) {
      assert.ok(!paths.has(path), path);
      assert.equal(url, `https://github.com/${repo.repository}/blob/${repo.commit}/${path}`);
      if (!path.endsWith('.md')) continue;
      const page = inventory.get(route);
      assert.ok(page.links.some(link => link.url === url), url);
      if (repo !== project) {
        const heading = page.html.match(/<header class="heading">([\s\S]*?)<\/header>/)[1];
        const label = `${repo.repository} at ${repo.commit.slice(0, 12)}`;
        assert.ok(heading.includes(`href="${repo.source}">${label}</a>`), route);
        assert.ok(page.html.indexOf(heading) < page.html.indexOf('<pre'), route);
      }
      assert.ok(index.some(entry => entry.route === route && entry.title === page.title), route);
      assert.doesNotMatch(page.body, /(?:href|src)="(?:smithplates:|https:\/\/github\.com\/Smithplates\/[^/]+\/(?:tree|blob)\/main\/)/);
    }
    for (const page of inventory.values()) {
      const guide = page[projectGuide];
      if (guide?.repository === repo.repository) assert.ok(!paths.has(guide.path));
    }
  }
  const overview = inventory.get('/guides/project/');
  assert.match(overview.body, /<img src="\/assets\/guides\/smithplates\.png" alt="[^"]+">/);
  assert.ok(inventory.get('/guides/configuration/').anchors.has('http-settings'));
  assert.match(inventory.get('/guides/architecture/').body, /└─ model\.json ─► Second Smithy build/);
  assert.match(inventory.get('/guides/architecture/').body, /<code class="language-mermaid">/);
  assert.match(inventory.get('/guides/rust-install/').body, /id="build-from-source"[\s\S]*?cargo build/);
  assert.ok(inventory.get('/guides/overview/').links.some(link => link.url === '/guides/rust-migration/'));
  assert.ok(inventory.get('/guides/rust-migration/').anchors.has('compare-the-source-trees'));
  const examples = inventory.get('/guides/examples/');
  assert.match(examples.body, /\.\/example\/tests\/run-tests\.sh python python pet-crud-lifecycle/);
  const testCase = 'example/tests/cases/pet-crud-lifecycle.case.json';
  assert.ok(examples.links.some(link => link.url === `https://github.com/${project.repository}/blob/${project.commit}/${testCase}`));
});

test('directory indexes, examples, fragments and source links resolve from the original repository', () => {
  const base = `https://github.com/${project.repository}`;
  assert.equal(projectLink('smithplates:docs/'), '/guides/overview/');
  assert.equal(projectLink('smithplates:docs/usage'), '/guides/existing-project/');
  assert.equal(projectLink('smithplates:example/#follow-an-update'), '/guides/examples/#follow-an-update');
  assert.equal(projectLink('smithplates:example/python/README.md'), '/guides/examples/python/');
  assert.equal(projectLink('smithplates:docs/tutorials/http.md?view=full#author-an-http-model'),
    '/guides/http/?view=full#author-an-http-model');
  assert.equal(projectLink('smithplates:CONTRIBUTING.md'), `${base}/blob/${project.commit}/CONTRIBUTING.md`);
  assert.equal(projectLink('smithplates:rust/traits/models/'), `${base}/tree/${project.commit}/rust/traits/models`);
  assert.equal(projectLink('smithplates:example/python/src/server/database.py'),
    `${base}/blob/${project.commit}/example/python/src/server/database.py`);
  assert.equal(projectLink('smithplates:docs/contributing/rust-distribution.md#native-package-dry-runs'),
    `${base}/blob/${project.commit}/docs/contributing/rust-distribution.md#native-package-dry-runs`);
  const http = pages.find(page => page.route === '/guides/http/');
  assert.equal(http.rewriteLink('../usage/'), '/guides/existing-project/');
  assert.equal(http.rewriteLink('#author-an-http-model'), '/guides/http/#author-an-http-model');
  assert.equal(http.rewriteLink('../../example/python/'), '/guides/examples/python/');
  assert.equal(http.rewriteLink('https://github.com/Smithplates/smithplates-http-rust'), '/guides/providers/http-rust/');
  const rust = project.providers.find(repo => repo.repository.endsWith('http-rust'));
  const path = 'tests/fixtures/files.json';
  assert.ok(rust.links.includes(path));
  assert.equal(http.rewriteLink(`https://github.com/${rust.repository}/blob/main/${path}`),
    `https://github.com/${rust.repository}/blob/${rust.commit}/${path}`);
  assert.throws(() => http.rewriteLink(`https://github.com/${rust.repository}/blob/${rust.commit}/missing.json`),
    /missing pinned source/);
  assert.throws(() => http.rewriteLink('../../../README.md'), /invalid project path/);
  assert.throws(() => http.rewriteLink('../contributing/rust-parity.md#absent'), /missing pinned fragment/);
  assert.throws(() => http.rewriteLink('missing.md'), /missing pinned source/);
});

test('setup, Petstore, HTTP and SQLite preserve every fenced example and output path verbatim', () => {
  for (const name of ['getting-started', 'rust-install', 'examples', 'http', 'sqlite']) {
    const page = pages.find(page => page.route === `/guides/${name}/`);
    const source = readFileSync(page.source, 'utf8');
    const fences = [...source.matchAll(/^```(\S*)\n([\s\S]*?)^```$/gm)].map(([, lang, text]) => [lang, text]);
    const { body } = renderMarkdown(source, page);
    const rendered = [];
    function visit(node) {
      if (node.tagName === 'pre') {
        const code = node.childNodes[0];
        const lang = code.attrs.find(attr => attr.name === 'class')?.value.slice('language-'.length) ?? '';
        rendered.push([lang, code.childNodes.map(child => child.value).join('')]);
      }
      node.childNodes?.forEach(visit);
    }
    visit(parseFragment(body));
    assert.ok(fences.length);
    if (name === 'http' || name === 'sqlite') {
      assert.ok(fences.some(([lang]) => lang === 'python'));
      assert.ok(fences.some(([lang, text]) => lang === 'text' && text.startsWith('build/smithy/source/smithplates/')));
    }
    assert.deepEqual(rendered, fences);
  }
});

test('only first-party pages activate standalone anchors and disclosures', () => {
  const input = `# Guide

<a id="model"></a>
<a name="request"></a>

<details>
<summary>Build & run</summary>

[Test](#model)

\`\`\`html
<a id="example"></a>
\`\`\`
</details>

<script>example()</script>

<a id="ignored" onclick="example()"></a>`;
  const page = pages.find(page => page.route === '/guides/http/');
  const { body } = renderMarkdown(input, page);
  assert.match(body, /<a id="model"><\/a>\s*<a id="request"><\/a>/);
  assert.match(body, /<details>\s*<summary>Build &amp; run<\/summary>/);
  assert.match(body, /href="\/guides\/http\/#model"/);
  assert.doesNotMatch(body, /<script>|<a id="(?:example|ignored)"/);
  const publisher = renderMarkdown(input, { source: 'index.md', guide: { path: 'README.md' } });
  assert.doesNotMatch(publisher.body, /<details>|<summary>|<script>|<a id=/);
  assert.match(publisher.body, /&lt;details&gt;/);
  assert.throws(() => renderMarkdown(input.replace('</details>', ''), page), /unclosed <details>/);
});

test('a damaged snapshot or a mismatched route fails before publication', t => {
  const outputRoot = workspace(t);
  const copy = structuredClone(project);
  copy.files[1].route = copy.files[0].route;
  assert.throws(() => build({ ...loadGuides(copy), outputRoot }), /docs\/README\.md: duplicate route/);
  const page = pages.find(page => page.route === '/guides/http/');
  assert.throws(() => build({ outputRoot, pages: [{ ...page, sha256: '0'.repeat(64) }] }),
    /docs\/tutorials\/http.md: snapshot digest mismatch/);
});
