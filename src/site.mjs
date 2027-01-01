import project from '../sources/smithplates.json' with { type: 'json' };

if (!/^[0-9a-f]{40}$/.test(project.commit)) {
  throw new Error('sources/smithplates.json: expected a full commit SHA');
}

export const github = `https://github.com/${project.repository}`;
export const revision = project.commit;

export function projectLink(url) {
  return url.replace(/^smithplates:/, `${github}/blob/${revision}/`);
}

export const pages = [
  { route: '/', source: 'content/index.md', layout: 'home' },
  { route: '/get-started/', source: 'content/get-started.md', nav: true },
  { route: '/guides/', source: 'content/guides.md', nav: true },
  { route: '/reference/', source: 'content/reference.md', nav: true },
  { route: '/plugins/', source: 'content/plugins.md', nav: true },
  { route: '/blog/', source: 'content/blog/index.md', nav: true },
  { route: '/404.html', source: 'content/404.md' },
].map(page => ({ ...page, rewriteLink: projectLink }));

export const assets = [
  { route: '/assets/site.css', source: 'assets/site.css' },
  { route: '/assets/search.js', source: 'assets/search.js' },
  { route: '/assets/catalog.css', source: 'assets/catalog.css' },
  { route: '/assets/catalog.js', source: 'assets/catalog.js' },
  { route: '/assets/layout.js', source: 'assets/layout.js' },
  { route: '/assets/plate.png', source: 'assets/plate.png' },
  { route: '/assets/smithplates.webp', source: 'assets/smithplates.webp' },
];
