import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { addCatalog } from './catalog.mjs';
import { checkLinks, inspectPage } from './check.mjs';
import { renderMarkdown } from './markdown.mjs';
import { loadPluginGuides } from './plugin-guides.mjs';
import { readCatalog } from './registry.mjs';
import * as site from './site.mjs';
import { renderPage } from './template.mjs';

const root = resolve(import.meta.dirname, '..');
const pageRoute = /^\/(?:[A-Za-z0-9_][A-Za-z0-9_.-]*\/)*$|^\/404\.html$/;
const assetRoute = /^(?:\/[A-Za-z0-9_][A-Za-z0-9_.-]*)+\.(?:css|js|png|jpe?g|gif|webp)$/;

function readInput({ source, sha256 }) {
  const bytes = readFileSync(resolve(root, source));
  if (sha256 && createHash('sha256').update(bytes).digest('hex') !== sha256) {
    throw new Error(`${source}: snapshot digest mismatch`);
  }
  return bytes;
}

export function build({
  pages = site.pages, assets = site.assets, project = site.project, outputRoot = root, catalog, pluginRoot,
} = {}) {
  const inputs = { pages, assets, project, outputRoot };
  if (!pages.some(page => page.route === '/plugins/')) return assemble(inputs);
  catalog ??= readCatalog();
  return assemble({ ...inputs, catalog, guides: loadPluginGuides(catalog, pluginRoot) });
}

// An unpublished checkout gets a separate local index and no catalog.
export function buildPreview({ pages, assets }, outputRoot) {
  const links = [...pages.values()].map(page => `- [${page.source.replaceAll('_', '\\_')}](${page.route})`);
  const home = {
    route: '/', source: 'preview', nav: true,
    markdown: `# Local guide preview\n\n${links.join('\n')}\n\n## Repository files\n\n` +
      'Links outside the guide point here during preview. Published links open the file at the release commit.',
  };
  return assemble({
    pages: [home], assets: site.assets, project: site.project, outputRoot,
    guides: { pages: pages.values(), assets },
  });
}

function assemble({ pages, assets, project, outputRoot, guides, catalog }) {
  const inventory = new Map();
  const files = new Map();
  const claimed = new Map();
  function claim({ route, source }, pattern) {
    if (!pattern.test(route)) throw new Error(`${source}: invalid route ${route}`);
    const key = route.toLowerCase();
    if (claimed.has(key)) {
      throw new Error(`${source}: duplicate route ${route} (also in ${claimed.get(key)})`);
    }
    claimed.set(key, source);
  }

  for (const asset of assets) {
    claim(asset, assetRoute);
    files.set(asset.route, readInput(asset));
  }
  for (const page of pages) {
    claim(page, pageRoute);
    const markdown = page.markdown ?? readInput(page).toString('utf8');
    inventory.set(page.route, { ...page, ...renderMarkdown(markdown, page) });
  }

  if (guides) {
    for (const asset of guides.assets) {
      claim(asset, assetRoute);
      files.set(asset.route, asset.bytes);
    }
    for (const page of guides.pages) {
      claim(page, pageRoute);
      inventory.set(page.route, page);
    }
  }
  if (catalog) addCatalog(inventory, catalog);
  const entries = [...inventory.values()];
  const navigation = entries.filter(page => page.nav);
  for (const page of entries) {
    page.html = renderPage(page, navigation, project);
    Object.assign(page, inspectPage(page.html, page.source));
  }
  const index = entries.filter(page => page.route !== '/404.html' && page.searchable !== false)
    .map(({ route, title, text, headings, keywords }) => ({ route, title, text, headings, keywords }));
  files.set('/search-index.json', JSON.stringify(index) + '\n');
  checkLinks(inventory, files);
  for (const { route, html } of entries) {
    files.set(route.endsWith('/') ? `${route}index.html` : route, html);
  }

  const paths = new Set([...files.keys()].map(file => file.toLowerCase()));
  for (const file of paths) {
    for (let dir = posix.dirname(file); dir !== '/'; dir = posix.dirname(dir)) {
      if (paths.has(dir)) throw new Error(`Output path is both a file and a directory: ${dir}`);
    }
  }
  const dist = join(outputRoot, 'dist');
  rmSync(dist, { recursive: true, force: true });
  for (const [path, data] of files) {
    const file = join(dist, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
  }
  return inventory;
}

if (import.meta.main) {
  console.log(`Built ${build().size} pages in dist/`);
}
