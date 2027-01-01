import { escapeHtml as escape } from './markdown.mjs';
import { renderPluginDocs } from './plugin-markdown.mjs';
import { readPluginSnapshots } from './plugin-snapshots.mjs';
import { compareVersions, pluginRoute } from './registry.mjs';

const statuses = { active: 'Active', deprecated: 'Deprecated', withdrawn: 'Withdrawn' };
const registry = 'https://github.com/Smithplates/rusty-smithy-plugin-registry';

function sourceUrl(guide, path, directory = false) {
  const base = `https://github.com/${guide.pkg.repository}/${directory ? 'tree' : 'blob'}/${guide.expected.sourceCommit}`;
  return path ? `${base}/${path.split('/').map(encodeURIComponent).join('/')}` : base;
}

// Keep a publisher's GitHub file links at this release even after a transfer.
function publisherSource(guide, url, aliases = {}) {
  const match = /^\/([^/]+\/[^/]+)\/(blob|tree)\/([^/]+)(\/.*)?$/.exec(url.pathname);
  if (url.host !== 'github.com' || !match) return;
  const [, name, type, ref, path = ''] = match;
  const { pkg, expected } = guide;
  const key = name.toLowerCase();
  if (key !== pkg.repository.toLowerCase() && key !== expected.repository.toLowerCase() &&
      aliases[key] !== pkg.repositoryId) return;
  let revision;
  try {
    revision = decodeURIComponent(ref);
  } catch {
    return;
  }
  if (!['main', 'master', 'HEAD', expected.sourceCommit, expected.tag].includes(revision)) return;
  return `https://github.com/${pkg.repository}/${type}/${expected.sourceCommit}${path}${url.search}${url.hash}`;
}

function versions(group, guide, relative) {
  const items = group.map(other => {
    const page = other.pages.get(relative);
    const current = other === guide ? ' aria-current="page"' : '';
    const label = `${other.expected.version} · ${statuses[other.release.status]}${page ? '' : ' · Overview'}`;
    return `<li><a href="${page?.route ?? other.route}"${current}>${label}</a></li>`;
  });
  return `<nav aria-label="Guide versions"><details>
    <summary>Switch version</summary>
    <ol>${items.join('')}</ol>
  </details></nav>`;
}

function contents(guide, relative) {
  if (guide.pages.size === 1) return '';
  const items = [...guide.pages].map(([path, page]) => {
    const current = path === relative ? ' aria-current="page"' : '';
    const label = path ? `${path.slice(0, -1)} · ${page.title.slice(0, 120)}` : 'Overview';
    return `<li><a href="${page.route}"${current}>${escape(label)}</a></li>`;
  });
  return `<nav aria-label="Guide pages"><details>
    <summary>Guide pages</summary>
    <ul>${items.join('')}</ul>
  </details></nav>`;
}

function present(group, guide, latest, alias, relative, page) {
  const { expected, pkg, release } = guide;
  const { authors, license, plugin, registryCommit, sourceCommit, tag, version } = expected;
  const { status, advisory } = release;
  const publisher = escape(pkg.repository);
  const github = `https://github.com/${publisher}`;
  const label = `${plugin} ${version} · ${pkg.repository}`;
  const state = statuses[status];
  const warning = status === 'withdrawn' ? ' — Do not install this release.' : '';
  const external = release.manifest.documentation;
  const latestLink = latest
    ? `<a href="${alias}">Latest active guide: ${latest.expected.version}</a>`
    : 'No latest guide: no documented version is active.';
  const header = `<p>Publisher: <a href="${github}">${publisher}</a> · <code>${plugin} ${version}</code></p>
    <p><strong>${state}${warning}</strong> · ${latestLink}</p>
    ${advisory ? `<p><strong>Advisory:</strong> ${escape(advisory)}</p>` : ''}
    ${versions(group, guide, relative)}
    ${contents(guide, relative)}`;
  const credit = `<p class="byline">Documentation by ${authors.map(escape).join(', ')} · License: ${escape(license)}<br>
    ${external ? `<a href="${escape(external)}">Publisher documentation (external)</a><br>` : ''}
    <a href="${page.route}">Permanent link</a> ·
    <a href="${github}/releases/tag/${encodeURIComponent(tag)}">Release ${escape(tag)}</a> ·
    <a href="${registry}/commit/${registryCommit}">Registry approval</a><br>
    <a href="${escape(sourceUrl(guide, page.source))}">Source at <code>${sourceCommit}</code></a></p>`;
  return {
    route: page.route, source: page.source, headings: page.headings,
    title: `${status === 'active' ? '' : `${state} · `}${label} · ${page.title}`,
    body: `${header}\n${page.body}${credit}`,
    text: `${label} ${state}${warning} ${advisory ?? ''} ${page.text}`,
    keywords: ['plugin', pkg.repository, plugin, version, tag, ...authors],
    searchable: status !== 'withdrawn',
    ...(relative === '' ? { verifiedPlugin: expected } : {}),
  };
}

export function loadPluginGuides(catalog, root) {
  const groups = new Map();
  const pages = [], assets = [];
  for (const guide of readPluginSnapshots(catalog, root)) {
    const { repositoryId, plugin } = guide.expected;
    const alias = pluginRoute(repositoryId, plugin, 'latest');
    const rendered = renderPluginDocs({
      ...guide,
      outside: (path, directory, suffix) => sourceUrl(guide, path, directory) + suffix,
      external: url => publisherSource(guide, url, catalog.aliases),
    });
    assets.push(...rendered.assets);
    if (!groups.has(alias)) groups.set(alias, []);
    groups.get(alias).push({ ...guide, pages: rendered.pages });
  }
  for (const [alias, group] of groups) {
    group.sort((a, b) => compareVersions(b.expected.version, a.expected.version));
    const latest = group.find(guide => guide.release.status === 'active');
    for (const guide of group) {
      for (const [relative, content] of guide.pages) {
        const page = present(group, guide, latest, alias, relative, content);
        pages.push(page);
        // Only the numeric overview carries the catalog's approval marker.
        if (guide === latest && relative === '') {
          const { verifiedPlugin, ...overview } = page;
          pages.push({ ...overview, route: alias, searchable: false });
        }
      }
    }
  }
  return { pages, assets };
}
