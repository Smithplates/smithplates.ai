import { escapeHtml } from './markdown.mjs';
import { github, revision } from './site.mjs';

export function renderPage({ route, title, body }, navigation) {
  const links = navigation.map(page => {
    const current = page.route === route ? ' aria-current="page"' : '';
    return `<a href="${escapeHtml(page.route)}"${current}>${escapeHtml(page.title)}</a>`;
  });
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}${route === '/' ? '' : ' · Smithplates'}</title>
  <link rel="stylesheet" href="/assets/site.css">
  <script type="module" src="/assets/search.js"></script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header>
    <a class="brand" href="/">Smithplates</a>
    <nav aria-label="Primary">
      ${links.join('\n      ')}
      <a href="${escapeHtml(github)}">GitHub</a>
    </nav>
    <button type="button" aria-haspopup="dialog" aria-controls="site-search" hidden>Search</button>
  </header>
  <main id="main" tabindex="-1">
    <article>
${body}    </article>
  </main>
  <footer>
    Unreleased CLI preview ·
    <a href="${escapeHtml(github)}/tree/${revision}">Smithplates source at ${revision.slice(0, 7)}</a>
  </footer>
  <dialog id="site-search" aria-labelledby="search-label">
    <form method="dialog">
      <label id="search-label" for="search-query">Search Smithplates</label>
      <button>Close</button>
    </form>
    <input type="search" id="search-query" autocomplete="off" autofocus>
    <p role="status"></p>
    <ul></ul>
  </dialog>
</body>
</html>
`;
}
