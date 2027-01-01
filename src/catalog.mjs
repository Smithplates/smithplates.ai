import { isDeepStrictEqual } from 'node:util';
import { parseFragment } from 'parse5';
import { escapeHtml as escape } from './markdown.mjs';
import { pluginMetadata, pluginRoute, readCatalog } from './registry.mjs';

const registry = 'https://github.com/Smithplates/rusty-smithy-plugin-registry';

function documentation(catalog, inventory, pkg, release, plugin) {
  const { version, documentation } = release.manifest;
  if (plugin) {
    const expected = pluginMetadata(catalog, pkg, release, plugin);
    const route = pluginRoute(pkg.repositoryId, plugin.name, version);
    if (expected && isDeepStrictEqual(inventory.get(route)?.verifiedPlugin, expected)) {
      return `<a href="${escape(route)}">${escape(plugin.name)} ${escape(version)} guide</a>`;
    }
  }
  return documentation
    ? `<a href="${escape(documentation)}">Publisher documentation (external)</a>`
    : 'Documentation unavailable';
}

function releaseEntry(catalog, inventory, pkg, release) {
  const { manifest, status, advisory, tag, releaseId } = release;
  const { plugins = [], models = [], languages = [], dependencies = [], minimumCliVersion } = manifest;
  const prerequisites = dependencies.map(d => `<code>${escape(d.repository)}:${escape(d.tag)}</code>`);
  const statusLabel = { active: 'Active', deprecated: 'Deprecated', withdrawn: 'Withdrawn' }[status];
  const items = plugins.map(plugin => {
    const targets = Object.keys(plugin.targets).sort().map(t => `<code data-target>${escape(t)}</code>`);
    return `<li data-plugin="${escape(plugin.name)}">
      <strong><code>${escape(plugin.name)}</code></strong> · ${targets.join(', ')}<br>
      ${documentation(catalog, inventory, pkg, release, plugin)}
    </li>`;
  });
  return `<div data-release id="release-${releaseId}">
    <h4>${escape(manifest.name)} <code>${escape(manifest.version)}</code></h4>
    <p>Tag <code data-tag>${escape(tag)}</code> · <strong>${statusLabel}</strong>${status === 'withdrawn' ? ' — Do not install this release.' : ''}</p>
    ${advisory ? `<p class="catalog-advisory"><strong>Advisory:</strong> ${escape(advisory)}</p>` : ''}
    <p>${escape(manifest.description)}</p>
    <dl>
      <dt>Authors</dt><dd>${manifest.authors.map(escape).join(', ')}</dd>
      ${languages.length ? `<dt>Languages</dt><dd>${languages.map(l => `<span data-language>${escape(l)}</span>`).join(', ')}</dd>` : ''}
      ${minimumCliVersion ? `<dt>Minimum CLI</dt><dd><code>${escape(minimumCliVersion)}</code></dd>` : ''}
      <dt>Prerequisites</dt><dd>${prerequisites.join(', ') || 'None declared'}</dd>
      ${models.length ? `<dt>Models</dt><dd>${models.map(m => `<code>${escape(m.asset)}</code>`).join(', ')}</dd>` : ''}
    </dl>
    ${items.length ? `<p><strong>Plugins and supported targets</strong></p><ul>${items.join('')}</ul>`
      : `<p><strong>Model-only package</strong> · ${documentation(catalog, inventory, pkg, release)}</p>`}
  </div>`;
}

function filters(packages) {
  const languages = new Set();
  const targets = new Set();
  for (const { releases } of packages) {
    for (const { manifest } of releases) {
      for (const language of manifest.languages ?? []) languages.add(language);
      for (const plugin of manifest.plugins ?? []) {
        for (const target of Object.keys(plugin.targets)) targets.add(target);
      }
    }
  }
  const options = values => [...values].sort().map(v => `<option value="${escape(v)}">${escape(v)}</option>`).join('');
  return `<link rel="stylesheet" href="/assets/catalog.css">
  <script type="module" src="/assets/catalog.js"></script>
  <form id="catalog-filters" role="search" aria-label="Registered packages" hidden>
    <label>Package, plugin, version or tag<input name="query" type="search"></label>
    <label>Language<select name="language"><option value="">All languages</option>${options(languages)}</select></label>
    <label>Supported target<select name="target"><option value="">All targets</option>${options(targets)}</select></label>
    <button type="button">Clear filters</button>
    <p role="status" aria-atomic="true"></p>
  </form>`;
}

function catalogHtml(catalog, inventory) {
  const { registryCommit, packages } = catalog;
  const snapshot = `<a href="${registry}/tree/${registryCommit}/plugin_db">registry snapshot <code>${registryCommit.slice(0, 7)}</code></a>`;
  const guide = `<a href="${registry}/blob/${registryCommit}/docs/publisher.md">publisher guide</a>`;
  if (!packages.length) {
    return `<p>The ${snapshot} contains no registered releases. Packages appear here after registry review.</p>
    <p>Try a <a href="#bundled-generators">bundled generator</a> or read the ${guide} to register a plugin or model.</p>`;
  }
  const entries = packages.map(pkg => `<section data-package>
    <h3 id="package-${pkg.repositoryId}">Publisher: <a href="https://github.com/${escape(pkg.repository)}">${escape(pkg.repository)}</a></h3>
    ${pkg.releases.map(release => releaseEntry(catalog, inventory, pkg, release)).join('')}
  </section>`);
  return `<p>Release status and advisories reflect the ${snapshot}. See the ${guide} to register a package.</p>
  ${filters(packages)}
  ${entries.join('')}`;
}

function textContent(node) {
  return node.value ?? node.childNodes?.map(textContent).join(' ') ?? '';
}

export function addCatalog(inventory, catalog = readCatalog()) {
  const page = inventory.get('/plugins/');
  const slot = '<p>{{catalog}}</p>';
  if (!page.body.includes(slot)) throw new Error(`${page.source}: missing catalog placeholder`);
  const html = catalogHtml(catalog, inventory);
  page.body = page.body.replace(slot, () => html);
  page.text = page.text.replace('{{catalog}}', () => textContent(parseFragment(html)).replace(/\s+/g, ' ').trim());
}
