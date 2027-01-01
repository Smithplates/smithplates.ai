import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderMarkdown } from '../src/markdown.mjs';

test('Markdown stays inert and preserves heading text, code and unique anchors', () => {
  const markdown = `# A *test* & \`code\`

<script>example()</script>

## Results

## Results

\`\`\`python
print("<test>")
\`\`\``;
  const { body, title, text } = renderMarkdown(markdown, { source: 'guide.md' });
  assert.equal(title, 'A test & code');
  assert.doesNotMatch(body, /<script>/);
  assert.match(body, /&lt;script&gt;example\(\)&lt;\/script&gt;/);
  assert.match(body, /<h2 id="results">/);
  assert.match(body, /<h2 id="results-1">/);
  assert.match(body, /<pre tabindex="0"><code class="language-python">/);
  assert.ok(text.includes('print("<test>")'));
});

test('relative links and images in tables can be resolved from the source row', () => {
  const markdown = `# Table

| Guide | Output |
| --- | --- |
| [Run](run.md) | ![Test chart](chart.png) |`;
  const seen = [];
  const { body } = renderMarkdown(markdown, {
    source: 'guide.md',
    rewriteLink(url, context) {
      seen.push({ url, ...context });
      return context.image ? `/assets/${url}` : '/run/';
    },
  });
  assert.deepEqual(seen, [
    { url: 'run.md', source: 'guide.md', image: false, line: 5 },
    { url: 'chart.png', source: 'guide.md', image: true, line: 5 },
  ]);
  assert.match(body, /href="\/run\/"/);
  assert.match(body, /src="\/assets\/chart.png" alt="Test chart"/);
});

test('a page must supply one title', () => {
  for (const input of ['## No title', '# First\n\n# Second', '# ']) {
    assert.throws(() => renderMarkdown(input, { source: 'example.md' }), /example\.md: expected exactly one/);
  }
});
