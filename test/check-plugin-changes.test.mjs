import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fixture } from './fixtures/catalog.mjs';

const script = join(import.meta.dirname, '../scripts/check-plugin-changes.mjs');
const current = 'content/plugins/100/report/1.10.0';
const previous = 'content/plugins/100/report/1.9.0';
const index = 'sources/registry/plugin_db/search-index.json';
const tools = 'sources/registry/plugin_db/packages/example/tools.json';

function snapshot(root = current) {
  // Contents are deliberately opaque to this check. The build validates them.
  return {
    [`${root}/metadata.json`]: 'metadata',
    [`${root}/docs/index.md`]: 'guide',
    [`${root}/docs/art/logo.png`]: 'image',
  };
}

function catalog(t, status = 'active', advisory = 'Read this first.') {
  const root = fixture(t);
  const files = {};
  for (const file of readdirSync(root, { recursive: true })) {
    if (!file.endsWith('.json')) continue;
    const value = JSON.parse(readFileSync(join(root, file)));
    for (const row of value.releases ?? []) {
      if (row.repositoryId === 100 && row.version === '1.10.0') row.status = status;
      if (value.repositoryId === 100 && row.docs?.plugins.report) {
        row.docs.plugins.report.files.unshift({ path: 'art/logo.png', size: 5, sha256: 'a'.repeat(64) });
        if (row.releaseId === 202) Object.assign(row, { status, advisory });
      }
    }
    files[`sources/registry/${file.replaceAll('\\', '/')}`] = JSON.stringify(value);
  }
  return files;
}

// A bare temporary object store: no checkout, branches, hooks or remotes.
function repository(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'site-changes-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: devNull,
    GIT_AUTHOR_NAME: 'Test', GIT_COMMITTER_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.org', GIT_COMMITTER_EMAIL: 'test@example.org',
  });
  const options = { cwd, env, encoding: 'utf8' };
  const git = (args, input) => execFileSync('git', args, { ...options, input }).trim();
  git(['init', '--bare', '--template=', '--object-format=sha1', '-q', '.']);
  const blobs = new Map();
  const trees = new Map();
  function blob(value, mode = '100644') {
    if (!blobs.has(value)) blobs.set(value, git(['hash-object', '-w', '--stdin'], value));
    return { entry: `${mode} blob ${blobs.get(value)}` };
  }
  function tree(entries) {
    const rows = [];
    for (const [name, child] of entries) {
      const entry = child instanceof Map ? `040000 tree ${tree(child)}` : child.entry;
      rows.push(`${entry}\t${name}\0`);
    }
    const input = rows.join('');
    if (!trees.has(input)) trees.set(input, git(['mktree', '-z'], input));
    return trees.get(input);
  }
  function commit(files, ...parents) {
    const root = new Map();
    for (const [path, value] of Object.entries(files)) {
      if (value === null) continue;
      const parts = path.split('/');
      const file = parts.pop();
      let dir = root;
      for (const part of parts) {
        if (!dir.has(part)) dir.set(part, new Map());
        dir = dir.get(part);
      }
      dir.set(file, typeof value === 'string' ? blob(value) : value);
    }
    return git(['commit-tree', tree(root), ...parents.flatMap(parent => ['-p', parent]), '-m', 'test']);
  }
  function check(base, head, error) {
    const result = spawnSync(process.execPath, [script, base, head], options);
    assert.equal(result.status, error ? 1 : 0, result.stderr || result.stdout);
    if (error) assert.match(result.stderr, error);
    else assert.ok(result.stdout.includes(`${head} against ${base}`));
  }
  return { git, commit, check, blob };
}

test('regular site PRs can change pages, build tools, workflows and the catalog separately', t => {
  const { commit, check } = repository(t);
  const site = { ...snapshot(previous), 'content/plugins.md': 'old' };
  const fork = commit(site);
  const main = commit({ ...site, ...snapshot() }, fork);
  const head = commit({
    ...site, 'content/plugins.md': 'new', 'scripts/check-plugin-changes.mjs': 'throw Error()',
    '.github/workflows/preview.yml': 'workflow', ...catalog(t),
  }, fork);
  check(main, head);
});

test('one complete new version passes across unrelated main changes and a sibling import', t => {
  const { git, commit, check } = repository(t);
  const site = { ...catalog(t), 'README.md': 'site' };
  const fork = commit(site);
  const head = commit({ ...site, ...snapshot() }, fork);
  const main = commit({ ...site, 'README.md': 'new', ...snapshot(previous) }, fork);
  const updated = commit({ ...site, 'README.md': 'new', ...snapshot(previous), ...snapshot() }, main);
  const objects = git(['count-objects', '-v']);
  check(fork, head);
  check(main, head);
  check(main, updated);
  assert.equal(git(['for-each-ref']), '');
  assert.equal(git(['count-objects', '-v']), objects);
});

test('a snapshot needs exactly its approved paths, including metadata and the index', t => {
  const { commit, check } = repository(t);
  const site = catalog(t);
  const base = commit(site);
  for (const name of Object.keys(snapshot())) {
    check(base, commit({ ...site, ...snapshot(), [name]: null }, base), /Incomplete plugin import/);
  }
  for (const change of [
    { ...snapshot(), ...snapshot(previous) }, snapshot('content/plugins/100/report/tool-bravo'),
    snapshot('Content/Plugins/100/report/1.10.0'), { 'content/plugins': 'file' },
  ]) check(base, commit({ ...site, ...change }, base), /exactly one new/);
  check(base, commit({ ...site, ...snapshot('content/plugins/100/check-service/1.10.0') }, base),
    /Missing approved/);
});

test('reject mixed changes across the whole PR, including empty trees and odd filenames', t => {
  const { git, commit, check, blob } = repository(t);
  const site = { ...catalog(t), 'README.md': 'site', 'content/plugins.md': 'intro' };
  const base = commit(site);
  for (const [path, value] of [
    ['README.md', null], ['README.md', blob('site', '100755')],
    ['content/plugins.md', 'page'], ['content/plugins.md', blob('intro', '100664')],
    ['.github/workflows/preview.yml', 'workflow'], ['scripts/check-plugin-changes.mjs', 'checker'],
    ['package.json', 'scripts'], [tools, 'edited'], [index, 'edited'],
    [`${current}/docs/extra.md`, 'extra'], [`${current}/docs/logo.png\tfake\nname`, 'extra'],
    [`${current}/extra`, { entry: `040000 tree ${git(['mktree'], '')}` }],
  ]) {
    const mixed = { ...site, [path]: value };
    const first = commit(mixed, base);
    check(base, commit({ ...mixed, ...snapshot() }, first), /Unexpected path or mode/);
  }
});

test('only mode 100644 blobs can be added', t => {
  const { commit, check, blob } = repository(t);
  const site = catalog(t);
  const base = commit(site);
  for (const entry of [
    blob('guide', '100755'), blob('guide', '100664'), blob('target', '120000'), { entry: `160000 commit ${base}` },
  ]) {
    const head = commit({ ...site, ...snapshot(), [`${current}/docs/index.md`]: entry }, base);
    check(base, head, /Unexpected path or mode/);
  }
});

test('reject edits, deletions, renames and additions inside an existing version', t => {
  const { commit, check } = repository(t);
  const pin = catalog(t);
  const site = { ...pin, ...snapshot(previous) };
  const base = commit(site);
  for (const files of [
    pin, { ...site, [`${previous}/metadata.json`]: 'edit' }, { ...site, [`${previous}/docs/new.md`]: 'new' },
  ]) check(base, commit(files, base), /already exists/);
  check(base, commit({ ...pin, ...snapshot() }, base), /exactly one new/);
});

test('current main reserves even identical destinations and conflicting parents', t => {
  const { commit, check } = repository(t);
  const site = catalog(t);
  const fork = commit(site);
  const head = commit({ ...site, ...snapshot() }, fork);
  for (const contents of [snapshot(), { [current]: 'conflict' }]) {
    check(commit({ ...site, ...contents, 'README.md': 'landed' }, fork), head, /already exists/);
  }
  check(commit({ ...site, 'content/plugins/100': 'conflict' }, fork), head, /Conflicting parent/);
});

test('new imports require a current eligible release and re-review after advisory or status changes', t => {
  const { commit, check } = repository(t);
  const site = catalog(t);
  const fork = commit(site);
  const head = commit({ ...site, ...snapshot() }, fork);
  const refreshed = JSON.parse(site['sources/registry/metadata.json']);
  refreshed.registryCommit = 'e'.repeat(40);
  check(commit({ ...site, 'sources/registry/metadata.json': JSON.stringify(refreshed) }, fork), head);
  check(commit({ [index]: '{"releases":[]}' }, fork), head, /Missing release/);
  check(commit(catalog(t, 'withdrawn'), fork), head, /Withdrawn/);
  check(commit(catalog(t, 'active', 'New warning'), fork), head, /advisory changed/);
  const moved = {
    ...site, [tools]: null, [index]: site[index].replaceAll('Example/Tools', 'New/Tools'),
    [tools.replace('/example/', '/new/')]: site[tools].replaceAll('Example/Tools', 'New/Tools'),
  };
  check(commit(moved, fork), head, /identity/);
  const updated = catalog(t, 'deprecated');
  const main = commit(updated, fork);
  check(main, head, /status or advisory changed/);
  check(main, commit({ ...updated, ...snapshot() }, main));
});

test('require full commit objects and an unambiguous mainline starting point', t => {
  const { git, commit, check } = repository(t);
  const site = catalog(t);
  const base = commit(site);
  const head = commit({ ...site, ...snapshot() }, base);
  check('HEAD', head, /full base and head/);
  check(base, head.slice(0, 10), /full base and head/);
  check(base, git(['rev-parse', `${head}^{tree}`]), /full base and head/);
  const other = commit({ ...site, 'README.md': 'branch' }, base);
  const main = commit(site, base, other);
  check(main, commit({ ...site, ...snapshot(), 'README.md': 'branch' }, other), /mainline/);
  check(commit(site, other, head), commit(site, head, other), /one merge base/);
});
