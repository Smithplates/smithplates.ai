import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderMarkdown } from '../src/markdown.mjs';
import { project } from '../src/site.mjs';
import { renderPage } from '../src/template.mjs';
import { fixtures } from './fixtures/pages.mjs';

const post = fixtures.find(page => page.article);

function articlePage(article) {
  const content = renderMarkdown('# A report\n\n## Use `--help` & [read](#a-report)\n', post);
  return renderPage({ route: post.route, ...content, article }, [{ route: '/blog/', title: 'Blog' }], project);
}

test('article metadata is optional, escaped and independent of the body and local timezone', () => {
  assert.doesNotMatch(articlePage(), /class="byline"|<time|name="description"/);
  const html = articlePage({ ...post.article, author: 'A & B', description: '"><i>Example</i>' });
  assert.match(html, /By A &amp; B · <time datetime="2026-03-01">March 1, 2026<\/time>/);
  assert.match(html, /content="&quot;&gt;&lt;i&gt;Example&lt;\/i&gt;"/);
  assert.throws(() => articlePage({ date: '2026-02-29' }), /article.date/);
});

test('on-page links preserve heading labels without duplicating inline links', () => {
  const html = articlePage();
  assert.match(html, /href="\/blog\/" aria-current="location"/);
  assert.match(html, /href="#use---help--read">Use --help &amp; read<\/a>/);
  assert.equal(html.match(/href="#a-report"/g).length, 1);
});
