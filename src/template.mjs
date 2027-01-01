import { readFileSync } from 'node:fs';
import { parseFragment, serializeOuter } from 'parse5';
import { projectGuide } from './guide-markdown.mjs';
import { githubLink } from './guides.mjs';
import { escapeHtml } from './markdown.mjs';

const license = readFileSync(new URL('../assets/smithplates.LICENSE', import.meta.url), 'utf8');
const preview = '<span class="edition">Unreleased CLI preview</span>';

function groups(nodes, heading) {
  const parts = [[]];
  for (const node of nodes) {
    if (node.tagName === heading) parts.push([]);
    parts.at(-1).push(node);
  }
  return parts;
}

function markup(nodes) {
  return nodes.map(node => serializeOuter(node)).join('');
}

function specimen(node) {
  const html = serializeOuter(node);
  if (node.tagName !== 'pre') return html;
  // Trace the same path, method and return type through the three excerpts.
  return html.replace(/\/health|\b(?:GET|ok|health_check)\b/g, '<mark>$&</mark>')
    .replace(/\b(?:HealthCheck|HealthCheckOutput|SystemApi)\b/g, '<span>$&</span>');
}

function homePage(body) {
  const [intro, links, example, ...notes] = groups(parseFragment(body).childNodes, 'h2');
  if (!example) throw new Error('Home layout needs level-two headings for quickstarts and the example');
  const [lead, ...steps] = groups(example, 'h3');
  return `<div class="hero">
      <div>${preview}${markup(intro)}</div>
      <div class="print">
        <img src="/assets/smithplates.webp" width="1600" height="440"
          alt="A copper printing press makes matching leaf prints from a single plate.">
      </div>
    </div>
    <section class="quickstarts">${markup(links)}</section>
    <section class="example">
      ${markup(lead)}
      <div class="spread">
        ${steps.map(step => `<section>${step.map(specimen).join('')}</section>`).join('\n')}
      </div>
    </section>
    <div class="notes spread">
      ${notes.map(note => `<section>${markup(note)}</section>`).join('\n')}
    </div>`;
}

function text(node) {
  return node.value ?? node.childNodes?.map(text).join('') ?? '';
}

function contents(nodes) {
  const items = [];
  for (const node of nodes) {
    if (node.tagName !== 'h2') continue;
    const id = node.attrs.find(attr => attr.name === 'id')?.value;
    const label = text(node).trim();
    if (id && label) {
      items.push(`<li><a href="#${escapeHtml(encodeURIComponent(id))}">${escapeHtml(label)}</a></li>`);
    }
  }
  if (!items.length) return '';
  return `<nav class="contents" aria-label="On this page">
        <details open>
          <summary>On this page</summary>
          <ul>${items.join('\n')}</ul>
        </details>
      </nav>`;
}

function byline({ author, date } = {}) {
  const parts = [];
  if (author) parts.push(`By ${escapeHtml(author)}`);
  if (date) {
    const day = new Date(`${date}T00:00:00Z`);
    if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== date) {
      throw new Error('Expected article.date in YYYY-MM-DD format');
    }
    const stamp = day.toLocaleDateString('en', { dateStyle: 'long', timeZone: 'UTC' });
    parts.push(`<time datetime="${escapeHtml(date)}">${stamp}</time>`);
  }
  return parts.length ? `<p class="byline">${parts.join(' · ')}</p>` : '';
}

function providerCheckout(guide) {
  if (!guide?.checkout) return '';
  const label = `${guide.repository} at ${guide.commit.slice(0, 12)}`;
  const link = `<a href="${escapeHtml(guide.checkout)}">${escapeHtml(label)}</a>`;
  return `<p class="byline">Check out <strong>${link}</strong> and run the commands below from the repository root.</p>`;
}

function documentPage({ route, body, article, [projectGuide]: guide }, section) {
  const nodes = parseFragment(body, { sourceCodeLocationInfo: true }).childNodes;
  // Keep the Markdown renderer’s HTML intact, including any anchors before the title.
  const end = nodes.find(node => node.tagName === 'h1')?.sourceCodeLocation.endOffset ?? 0;
  const toc = contents(nodes);
  const blog = route.startsWith('/blog/') || article;
  const kind = blog ? 'story' : route === '/plugins/' ? 'catalog-page' : 'guide';
  const parent = section && section.route !== route
    ? `<a href="${escapeHtml(section.route)}">${escapeHtml(section.title)}</a>` : '';
  return `<article class="document ${kind}${toc ? ' indexed' : ''}">
      <header class="heading">
        <div class="context">${parent}${blog ? '' : preview}</div>
        ${body.slice(0, end)}${byline(article)}${providerCheckout(guide)}
      </header>
      ${toc}
      <div class="prose">${body.slice(end)}</div>
    </article>`;
}

function credits(project) {
  const source = path => escapeHtml(githubLink(project, path));
  return `<details class="credits">
      <summary>Artwork and code credits</summary>
      <p><a href="${source('docs/art/smithplates.png')}">Copper printing press</a> and
        <a href="${source('docs/tutorials/http.md')}">HTTP example</a> from Smithplates.
        The illustration is compressed for the web.</p>
      <p class="license">${escapeHtml(license)}</p>
    </details>`;
}

export function renderPage(page, navigation, project) {
  const { route, title, article } = page;
  const home = page.layout === 'home';
  const section = navigation.find(item => route.startsWith(item.route));
  const links = navigation.map(item => {
    const state = item.route === route ? 'page' : 'location';
    const current = section === item ? ` aria-current="${state}"` : '';
    return `<a href="${escapeHtml(item.route)}"${current}>${escapeHtml(item.title)}</a>`;
  });
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} · Smithplates</title>
  ${article?.description ? `<meta name="description" content="${escapeHtml(article.description)}">` : ''}
  <link rel="icon" type="image/png" href="/assets/plate.png">
  <link rel="stylesheet" href="/assets/site.css">
  <script type="module" src="/assets/layout.js"></script>
  <script type="module" src="/assets/search.js"></script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="masthead" id="masthead" tabindex="-1">
    <a class="brand" href="/"${route === '/' ? ' aria-current="page"' : ''}>
      <img src="/assets/plate.png" width="40" height="40" alt="">Smithplates
    </a>
    <button type="button" class="menu" aria-expanded="false" aria-controls="primary-nav" hidden>Menu</button>
    <nav id="primary-nav" aria-label="Primary">
      ${links.join('\n      ')}
      <a href="https://github.com/${escapeHtml(project.repository)}">GitHub<span aria-hidden="true"> ↗</span></a>
    </nav>
    <button type="button" class="search" aria-label="Search" aria-haspopup="dialog" aria-controls="site-search" hidden>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="8" cy="8" r="6"></circle><path d="M12.5 12.5L18 18"></path>
      </svg>
      <span>Search</span>
    </button>
  </header>
  <main id="main" tabindex="-1">
    ${home ? homePage(page.body) : documentPage(page, section)}
  </main>
  <footer>
    <div>${preview}
      <a href="${escapeHtml(project.source)}">Smithplates source at ${escapeHtml(project.commit.slice(0, 7))}</a>
      <a href="#masthead">Back to top</a>
    </div>
    ${home ? credits(project) : ''}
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
