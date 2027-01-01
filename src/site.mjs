import project from '../sources/smithplates.json' with { type: 'json' };
import { loadGuides } from './guides.mjs';

export const github = `https://github.com/${project.repository}`;
export const revision = project.commit;

const sitePages = [
  { route: '/', source: 'content/index.md', layout: 'home' },
  { route: '/get-started/', source: 'content/get-started.md', nav: true },
  { route: '/guides/', source: 'content/guides.md', nav: true },
  { route: '/reference/', source: 'content/reference.md', nav: true },
  { route: '/plugins/', source: 'content/plugins.md', nav: true },
  { route: '/blog/', source: 'content/blog/index.md', nav: true },
  { route: '/404.html', source: 'content/404.md' },
];

const siteAssets = [
  { route: '/assets/site.css', source: 'assets/site.css' },
  { route: '/assets/search.js', source: 'assets/search.js' },
  { route: '/assets/catalog.css', source: 'assets/catalog.css' },
  { route: '/assets/catalog.js', source: 'assets/catalog.js' },
  { route: '/assets/layout.js', source: 'assets/layout.js' },
  { route: '/assets/plate.png', source: 'assets/plate.png' },
  { route: '/assets/smithplates.webp', source: 'assets/smithplates.webp' },
];

export function siteWithGuides(guides) {
  const authored = sitePages.map(page => ({ ...page, rewriteLink: guides.projectLink }));
  const labels = {
    '/guides/http/': ['HTTP quickstart'],
    '/guides/sqlite/': ['SQLite quickstart'],
    '/guides/sql/migrations/': ['Forward migrations'],
    '/guides/support/': ['Target matrix'],
  };
  const imported = guides.pages.map(page => ({ ...page, keywords: labels[page.route] }));
  return { pages: [...authored, ...imported], assets: [...siteAssets, ...guides.assets] };
}

const guides = loadGuides(project);
export const { projectLink } = guides;
export const { pages, assets } = siteWithGuides(guides);
