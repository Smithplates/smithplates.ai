import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { crc32 } from 'node:zlib';
import { inspectPage } from './check.mjs';
import { projectGuide } from './guide-markdown.mjs';
import {
  checkCommit, dependencies, githubLink, license, loadGuides, projectName, publicHosts, selected,
} from './guides.mjs';
import { renderMarkdown } from './markdown.mjs';

function gitTree(directory, commit, repository) {
  checkCommit(commit);
  const git = (...args) => execFileSync('git', [
    '--no-replace-objects', '--no-lazy-fetch', '-C', directory, ...args,
  ], { maxBuffer: 16 * 1024 * 1024 });
  if (git('cat-file', '-t', commit).toString().trim() !== 'commit') {
    throw new Error(`${commit}: expected a commit object`);
  }
  const origin = git('config', '--get', 'remote.origin.url').toString().trim();
  const name = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w-]+\/[\w-]+)(?:\.git)?\/?$/i.exec(origin)?.[1];
  if (name?.toLowerCase() !== repository.toLowerCase()) {
    throw new Error(`${repository}: expected a public GitHub origin`);
  }
  if (!git('for-each-ref', '--format=%(objectname)', '--contains', commit, 'refs/remotes/origin/main').length) {
    throw new Error(`${repository}: ${commit} is not on the local origin/main`);
  }
  const entries = new Map();
  for (const line of git('ls-tree', '-rtz', commit).toString().split('\0')) {
    if (!line) continue;
    const [mode, type, id] = line.slice(0, line.indexOf('\t')).split(' ');
    entries.set(line.slice(line.indexOf('\t') + 1), {
      type: ['100644', '100755', '040000'].includes(mode) ? type : 'unsupported', id,
    });
  }
  return {
    entries,
    read(path) {
      const entry = entries.get(path);
      if (entry?.type !== 'blob') throw new Error(`${commit}:${path}: missing regular file`);
      return git('cat-file', 'blob', entry.id);
    },
  };
}

// Cargo writes one package table per crate. Require both the requested rev
// and the resolved object, including for crates sharing a provider repository.
export function providerPins(lock) {
  const pins = new Map();
  for (const block of lock.split(/^\[\[package\]\]$/m)) {
    const source = /^source = "(git\+[^"]+)"$/m.exec(block)?.[1];
    if (!source) continue;
    const match = /^git\+https:\/\/github\.com\/(Smithplates\/[\w-]+)\.git\?rev=([0-9a-f]{40})#\2$/.exec(source);
    if (!match || !dependencies.includes(match[1])) throw new Error('rust/Cargo.lock: unexpected provider source or revision');
    const [, repository, commit] = match;
    const pin = pins.get(repository) ?? { repository, commit };
    if (pin.commit !== commit) throw new Error(`rust/Cargo.lock: conflicting pins for ${repository}`);
    if (/^name = "([^"]+)"$/m.exec(block)?.[1] === basename(repository)) {
      if (pin.version) throw new Error(`rust/Cargo.lock: duplicate package ${repository}`);
      pin.version = /^version = "([\w.+-]+)"$/m.exec(block)?.[1];
    }
    pins.set(repository, pin);
  }
  return dependencies.map(name => {
    const pin = pins.get(name);
    if (!pin?.version) throw new Error(`rust/Cargo.lock: missing pinned package ${name}`);
    return pin;
  });
}

function excluded(repository, path) {
  if (repository !== projectName) return 'library';
  if (path === 'docs/tutorials/scala.md') return 'historical';
  if (path.startsWith('docs/contributing/') || path === 'CONTRIBUTING.md') return 'contributor';
  if (path === 'CHANGELOG.md') return 'changelog';
  if (path.includes('/generated/')) return 'generated';
  if (path.includes('/tests/') || path.startsWith('language-test-harnesses/')) return 'tests';
  if (path === 'templates/README.md') return 'contributor';
  if (path === 'docs/reusable-components/architecture-pipeline.mmd') return 'diagram';
  throw new Error(`${repository}/${path}: select a guide route or classify the exclusion`);
}

function publicText(bytes, source) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${source}: invalid UTF-8`);
  }
  const hiddenDirectory = /(?:^|[\s`(/])\.(?!venv\/)[\w-]+\//im;
  if (hiddenDirectory.test(text) || /\0|\/(?:home|Users)\/|[A-Z]:\\Users\\|\bAGENTS\.md\b|(?:ssh|file):\/\//i.test(text)) {
    throw new Error(`${source}: non-public reference`);
  }
  // Include bare URLs and sample code, which Markdown link rewriting skips.
  const examples = ['127.0.0.1', 'localhost', 'test', 'example.test', 'example.com', 'api.example.com'];
  for (const [, host] of text.matchAll(/\bhttps?:\/\/([\w.-]+)/gi)) {
    if (!publicHosts.has(host) && !examples.includes(host)) throw new Error(`${source}: review URL host`);
  }
  return text;
}

function checkPng(bytes, source) {
  const fail = () => { throw new Error(`${source}: invalid PNG`); };
  if (!bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) fail();
  let image = false;
  for (let start = 8; start + 12 <= bytes.length;) {
    const end = start + 8 + bytes.readUInt32BE(start);
    if (end + 4 > bytes.length || crc32(bytes.subarray(start + 4, end)) !== bytes.readUInt32BE(end)) fail();
    const type = bytes.toString('ascii', start + 4, start + 8);
    if (start === 8 && type !== 'IHDR') fail();
    if (type === 'IDAT') image = true;
    if (type === 'IEND' && image && end + 4 === bytes.length) return;
    start = end + 4;
  }
  fail();
}

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const subtree = (sources, commit) => join(sources, 'smithplates', commit);

function collect(pin, tree, destination, routes) {
  const { repository, commit } = pin;
  const files = [], upstream = {};
  if (tree.read('LICENSE').toString() !== license) throw new Error(`${repository}: review changed LICENSE`);
  for (const [path, { type }] of tree.entries) {
    if (type === 'tree' || routes.has(path)) continue;
    if (!path.startsWith('docs/') && !path.toLowerCase().endsWith('.md')) continue;
    if (path.startsWith('.') || path.includes('/.') || /(^|\/)AGENTS\.md$/i.test(path)) continue;
    if (type !== 'blob') throw new Error(`${repository}/${path}: expected a regular file`);
    (upstream[excluded(repository, path)] ??= []).push(path);
  }
  for (const paths of Object.values(upstream)) paths.sort();
  for (const [path, route] of routes) {
    const bytes = tree.read(path);
    const source = `${repository}/${path}`;
    if (path.endsWith('.md')) {
      const markdown = publicText(bytes, source);
      if (path === 'docs/contributing/architecture.md') {
        const diagram = tree.read('docs/reusable-components/architecture-pipeline.mmd').toString().trimEnd();
        if (!markdown.includes('```mermaid\n' + diagram + '\n```')) throw new Error(`${source}: stale pipeline diagram`);
      }
    } else checkPng(bytes, source);
    const file = join(destination, basename(repository), path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
    files.push({ path, route, url: githubLink(pin, path), sha256: digest(bytes) });
  }
  return { ...pin, source: `https://github.com/${repository}/tree/${commit}`, files, upstream, links: [] };
}

// Check even the links that leave the website. Retain only the referenced
// paths and fragments, never the contents of an upstream-only page.
function upstreamChecker(trees, entries) {
  const anchors = new Map();
  return (repo, path, fragment, fail) => {
    const tree = trees.get(repo.repository);
    const type = tree.entries.get(path)?.type;
    if (type !== 'tree' && type !== 'blob') fail(`missing source in ${repo.repository}`);
    if (/\.md$/i.test(path) && !repo.paths.has(path)) fail('unlisted Markdown source');
    const target = type === 'tree' ? `${path}/` : path;
    const links = entries.get(repo.repository).links;
    links.push(target);
    if (fragment) {
      const file = type === 'tree' ? `${target}README.md` : path;
      const source = `${repo.repository}/${file}`;
      if (!anchors.has(source)) {
        const guide = { ...repo, path: file, url: githubLink(repo, file) };
        const { body } = renderMarkdown(tree.read(file).toString(), { source, [projectGuide]: guide });
        anchors.set(source, inspectPage(body, source).anchors);
      }
      if (!anchors.get(source).has(fragment)) fail(`missing fragment in ${source}`);
      links.push(`${target}#${fragment}`);
    }
    return target;
  };
}

function collectGuides({ checkout, commit, providers = dirname(checkout), open = gitTree, select = selected }, stage) {
  checkCommit(commit);
  const core = open(checkout, commit, projectName);
  const destination = subtree(stage, commit);
  const project = collect({ repository: projectName, commit }, core, destination, select(projectName));
  const trees = new Map([[projectName, core]]);
  project.providers = providerPins(core.read('rust/Cargo.lock').toString()).map(pin => {
    const tree = open(join(providers, basename(pin.repository)), pin.commit, pin.repository);
    trees.set(pin.repository, tree);
    return collect(pin, tree, destination, select(pin.repository));
  });
  const entries = new Map([project, ...project.providers].map(entry => [entry.repository, entry]));
  return { project, verify: upstreamChecker(trees, entries) };
}

function checkExisting(directory, project) {
  const files = new Set(readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter(file => !file.isDirectory()).map(file => join(file.parentPath, file.name)));
  for (const repo of [project, ...project.providers]) {
    for (const { path, sha256 } of repo.files) {
      const file = join(directory, basename(repo.repository), path);
      if (!files.delete(file) || digest(readFileSync(file)) !== sha256) {
        throw new Error(`${file}: missing or edited snapshot`);
      }
    }
  }
  if (files.size) throw new Error(`Untracked snapshot file: ${[...files][0]}`);
}

export async function refreshGuides(options, sources = resolve(import.meta.dirname, '../sources')) {
  const manifest = join(sources, 'smithplates.json');
  const stage = join(sources, '.refresh-guides');
  mkdirSync(stage);
  try {
    const { project, verify } = collectGuides(options, stage);
    const { build } = await import('./build.mjs');
    const { siteWithGuides } = await import('./site.mjs');
    const validate = check => {
      const inputs = loadGuides(project, { sources: stage, verify: check });
      return build({ ...siteWithGuides(inputs, options.sitePages), outputRoot: stage });
    };
    validate(verify);
    for (const repo of [project, ...project.providers]) repo.links = [...new Set(repo.links)].sort();
    validate();

    const previous = JSON.parse(readFileSync(manifest, 'utf8'));
    checkCommit(previous.commit);
    const old = subtree(sources, previous.commit);
    const next = subtree(sources, project.commit);
    if (old !== next && existsSync(old)) checkExisting(old, previous);
    if (existsSync(next)) checkExisting(next, project);
    const stagedManifest = join(stage, 'smithplates.json');
    writeFileSync(stagedManifest, JSON.stringify(project, null, 2) + '\n');
    // Install the complete immutable tree first. The manifest rename is the
    // only operation that changes which revision a new build reads.
    const install = !existsSync(next);
    if (install) renameSync(subtree(stage, project.commit), next);
    try {
      renameSync(stagedManifest, manifest);
    } catch (error) {
      if (install) rmSync(next, { recursive: true });
      throw error;
    }
    if (old !== next) rmSync(old, { recursive: true, force: true });
    return project;
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const [checkout, commit, providers, ...extra] = process.argv.slice(2);
  if (!checkout || !commit || extra.length) {
    throw new Error('Usage: node src/refresh-guides.mjs CHECKOUT FULL_COMMIT [PROVIDER_PARENT]');
  }
  const project = await refreshGuides({ checkout: resolve(checkout), commit, providers });
  console.log(`Verified Smithplates at ${project.commit} and ${project.providers.length} locked repositories.`);
}
