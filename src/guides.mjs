import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { projectGuide } from './guide-markdown.mjs';

export const projectName = 'Smithplates/Smithplates';
export const license = readFileSync(new URL('../sources/smithplates/LICENSE', import.meta.url), 'utf8');
const providers = ['http-python', 'http-rust', 'http-typescript', 'jpa-java', 'sql-python'];
const libraries = ['codegen-core', 'http-core', 'sql-core'];
export const dependencies = [...providers, ...libraries].map(name => `Smithplates/smithplates-${name}`).sort();
export const publicHosts = new Set([
  'github.com', 'cli.github.com', 'rustup.rs', 'docs.astral.sh', 'smithy.io',
  'datatracker.ietf.org', 'openapi-generator.tech', 'jakarta.ee',
]);

export function checkCommit(commit) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`Expected a full commit SHA: ${commit}`);
}

// Publishing a newly discovered document always requires a routing decision.
export function selected(repository) {
  const routes = new Map();
  const page = (path, slug) => routes.set(path, `/guides/${slug}/`);
  if (repository === projectName) {
    page('README.md', 'project');
    page('docs/README.md', 'overview');
    page('docs/contributing/architecture.md', 'architecture');
    page('docs/usage/README.md', 'existing-project');
    for (const name of ['http', 'sqlite']) page(`docs/tutorials/${name}.md`, name);
    for (const name of [
      'configuration', 'custom-templates', 'getting-started', 'http-plugin',
      'http/authentication', 'http/payloads', 'http/websockets', 'integration',
      'java-jpa', 'openapi', 'python-client-bindings', 'python-fastapi-routing',
      'python-model-policies', 'python-opentelemetry', 'regeneration',
      'rust-custom-templates', 'rust-embedding', 'rust-http-client', 'rust-inspect',
      'rust-install', 'rust-migration', 'rust-run', 'sql-plugin', 'sql/migrations', 'sql/repositories',
      'support', 'template-reference', 'troubleshooting', 'typescript',
    ]) page(`docs/usage/${name}.md`, name);
    page('example/README.md', 'examples');
    for (const name of ['openapi-reference-python', 'petstore-smithy-spec', 'python', 'python-otel', 'typescript']) {
      page(`example/${name}/README.md`, `examples/${name}`);
    }
    routes.set('docs/art/smithplates.png', '/assets/guides/smithplates.png');
  } else {
    const name = repository.slice('Smithplates/smithplates-'.length);
    if (providers.includes(name)) page('README.md', `providers/${name}`);
  }
  return routes;
}

export function githubLink(repo, path) {
  const type = path.endsWith('/') ? 'tree' : 'blob';
  return `https://github.com/${repo.repository}/${type}/${repo.commit}/${path.replace(/\/$/, '')}`;
}

// Normalize in the source repository, before resolving a page or a directory
// index. Never let a link go above the tree or into an unreviewed local file.
function resolveLink(repos, repo, from, url, { source, line, image } = {}, verify) {
  const fail = reason => { throw new Error(`${source ?? from}:${line ?? 1}: ${reason}: ${url}`); };
  const github = /^https:\/\/github\.com\/(Smithplates\/[\w-]+)(?:\/(?:blob|tree)\/(main|[a-f0-9]{40})(\/[^?#]*)?|\/)?([?#].*)?$/.exec(url);
  const linked = github && repos.get(github[1]);
  if (linked && (!github[2] || github[2] === 'main' || github[2] === linked.commit)) {
    repo = linked;
    from = 'README.md';
    url = (github[3] || 'README.md') + (github[4] ?? '');
  } else if (/^https:\/\//.test(url)) {
    if (image) fail('expected a local image');
    const external = new URL(url);
    if (!publicHosts.has(external.host) || external.username || external.password) fail('review external link');
    return url;
  }
  if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(url)) fail('unsupported project link');
  const [, raw, suffix, hash] = /^([^?#]*)((?:\?[^#]*)?(?:#(.*))?)$/.exec(url);
  let path, fragment;
  try {
    path = decodeURIComponent(raw);
    fragment = decodeURIComponent(hash ?? '');
  } catch {
    fail('invalid URL encoding');
  }
  const directory = path.endsWith('/');
  path = path.startsWith('/') ? path.slice(1) : path ? posix.join(posix.dirname(from), path) : from;
  path = posix.normalize(path).replace(/\/$/, '');
  if (path === '.') path = '';
  if (path && !/^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/.test(path)) fail('invalid project path');
  const local = (!directory && repo.routes.get(path)) || repo.routes.get(posix.join(path, 'README.md'));
  if (local) {
    if (image && !local.startsWith('/assets/')) fail('expected an image');
    return local + suffix;
  }
  if (image) fail('missing or unsupported image');

  const target = verify
    ? verify(repo, path, fragment, fail)
    : repo.paths.has(`${path}/`) ? `${path}/` : path;
  if (!target || (directory && !target.endsWith('/'))) fail('missing directory');
  if (!verify && !repo.paths.has(target)) fail('missing pinned source');
  if (!verify && fragment && !repo.paths.has(`${target}#${fragment}`)) fail('missing pinned fragment');
  return githubLink(repo, target) + suffix;
}

export function loadGuides(project, { sources = 'sources', verify } = {}) {
  if (project.repository !== projectName) throw new Error(`Expected ${projectName}`);
  const repos = new Map();
  const pages = [], assets = [];
  const resolve = (repo, path, url, context) => resolveLink(repos, repo, path, url, context, verify);
  for (const entry of [project, ...project.providers]) {
    const { repository, commit, files, upstream, links } = entry;
    checkCommit(commit);
    if (repos.has(repository) || (entry !== project && !dependencies.includes(repository))) {
      throw new Error(`Unexpected repository: ${repository}`);
    }
    if (entry.source !== `https://github.com/${repository}/tree/${commit}` || (entry !== project && !entry.version)) {
      throw new Error(`${repository}: invalid source pin`);
    }
    // The manifest drives builds, including while a new selection is under review.
    const routes = new Map();
    const repo = { repository, commit, routes, paths: new Set([...Object.values(upstream).flat(), ...links]) };
    repos.set(repository, repo);
    for (const { path, route, sha256, url } of files) {
      const asset = path.endsWith('.png');
      if (routes.has(path) || !/^(?:[\w-]+\/)*[\w-]+\.(?:md|png)$/.test(path) ||
          !route.startsWith(asset ? '/assets/guides/' : '/guides/') || githubLink(repo, path) !== url ||
          !/^[a-f0-9]{64}$/.test(sha256)) {
        throw new Error(`${repository}/${path}: invalid snapshot entry for ${route}`);
      }
      routes.set(path, route);
      const source = join(sources, 'smithplates', project.commit, repository.split('/')[1], path);
      const input = { source, route, sha256 };
      if (asset) assets.push(input);
      else pages.push({
        ...input,
        [projectGuide]: {
          repository, commit, path, url,
          checkout: entry === project ? undefined : entry.source,
          license: path === 'README.md' ? license : undefined,
        },
        rewriteLink: (url, context) => resolve(repo, path, url, context),
      });
    }
  }
  for (const name of dependencies) if (!repos.has(name)) throw new Error(`Missing provider pin: ${name}`);
  function projectLink(url, context = {}) {
    if (url === 'smithplates:archive') return `https://github.com/${project.repository}/archive/${project.commit}.tar.gz`;
    if (!url.startsWith('smithplates:')) return url;
    return resolve(repos.get(projectName), 'README.md', url.slice('smithplates:'.length), context);
  }
  return { project, pages, assets, projectLink };
}
