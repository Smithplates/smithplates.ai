import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildPreview } from '../src/build.mjs';
import { previewPlugin } from '../src/preview-plugin.mjs';
import { workspace } from './fixtures/catalog.mjs';
import { png, write } from './fixtures/plugin-guides.mjs';

function preview(t, body, files = {}) {
  const root = workspace(t);
  write(join(root, 'docs/index.md'), `# Guide\n\n${body}`);
  write(join(root, 'docs/chart.png'), png);
  for (const [path, data] of Object.entries(files)) write(join(root, path), data);
  return previewPlugin(root, 'docs/');
}

for (const [input, line, label] of [
  ['Read [the next\nsection][setup]', 3, 'setup'],
  ['`two\nlines` [Setup][another\npage]', 4, 'another page'],
  ['[Missing\npage][]', 3, 'Missing page'],
  ['![][chart]', 3, 'chart'],
  ['![Missing\nchart]', 3, 'Missing chart'],
  ['![Plot `a[b]`][chart\\]id]', 3, 'chart\\]id'],
  ['[Home](\nindex.md\n) ![Chart][missing\nimage]', 5, 'missing image'],
  ['[![Chart](chart.png)][details]', 3, 'details'],
  ['[See\n![Chart][missing]](index.md)', 4, 'missing'],
  ['![See [the\nchart][details]](chart.png)', 3, 'details'],
]) {
  test(`missing reference reports the opening line: ${JSON.stringify(input)}`, t => {
    assert.throws(() => preview(t, input), { message: `docs/index.md:${line}: missing reference [${label}]` });
  });
}

test('prose and code stay literal alongside multiline references and linked images', t => {
  const guide = preview(t, `Use [optional] or [see][Guide](index.md).
[Note][Guide][guide page] and [prose][[nested brackets]].
\`![example][missing]\` and \\[literal][missing].

\`\`\`md
[a
link][missing]
![][missing]
\`\`\`

[Read the
guide][guide
page] and [note][![A [nested](index.md) label][chart]][guide page].
![Outer ![Inner](chart.png)](chart.png) and ![chart].

[guide page]: index.md#guide
[chart]: chart.png`);
  const { body } = guide.pages.get('');
  assert.match(body, /Use \[optional\] or \[see\]<a href="\/preview\/">Guide<\/a>/);
  assert.ok(body.includes('[Note]<a href="/preview/#guide">Guide</a> and [prose][[nested brackets]].'));
  assert.match(body, /<code>!\[example\]\[missing\]<\/code> and \[literal\]\[missing\]/);
  assert.match(body, /<code class="language-md">\[a\nlink\]\[missing\]\n!\[\]\[missing\]/);
  assert.match(body, /<a href="\/preview\/#guide">Read the\nguide<\/a>/);
  assert.ok(body.includes('<a href="/preview/#guide"><img src="/preview/chart.png" alt="A nested label"></a>'));
  assert.match(body, /alt="Outer Inner".*alt="chart"/);
});

test('image-only links need an accessible name even with whitespace or formatting', t => {
  for (const input of [
    '[![](chart.png)](index.md)',
    '[  ![   ](chart.png)  ](index.md)',
    '[\n**![&nbsp;][chart]**\n][home]\n\n[chart]: chart.png\n[home]: index.md',
    '[![](chart.png) ![](chart.png)](index.md)',
  ]) {
    assert.throws(() => preview(t, `Introduction\n${input}`), /docs\/index\.md:4: .*alt text/, input);
  }
});

test('link text or another image can name a link containing a decorative image', t => {
  const guide = preview(t, '[![](chart.png) **Home**](index.md) [![Chart](chart.png) ![](chart.png)](index.md)');
  const { body } = guide.pages.get('');
  assert.match(body, /alt=""> <strong>Home<\/strong><\/a>/);
  assert.match(body, /alt="Chart"> <img src="\/preview\/chart.png" alt=""><\/a>/);
});

test('preview index shows literal directory and file names', t => {
  const guide = preview(t, '[Start](_API_/__start__.md)', { 'docs/_API_/__start__.md': '# Start' });
  const pages = buildPreview(guide, workspace(t));
  assert.ok(pages.get('/').body.includes('<a href="/preview/_API_/__start__/">docs/_API_/__start__.md</a>'));
});

test('preview requires a trailing slash for repository directories and accepts files and guide routes', t => {
  const files = { 'examples/demo.md': '# Demo', 'docs/setup/index.md': '# Setup' };
  assert.throws(() => preview(t, '[Examples](../examples?mode=full)', files),
    /docs\/index\.md:3: .*directory.*\/.*: \.\.\/examples\?mode=full/);
  const guide = preview(t, `[Examples](../examples/?mode=full) [Demo](../examples/demo.md#demo)
[Root](../) [Guide](./) [Setup](setup/) [Details](setup/index.md#setup)`, files);
  const { body } = guide.pages.get('');
  assert.equal(body.match(/href="\/#repository-files"/g).length, 3);
  assert.match(body, /href="\/preview\/">Guide/);
  assert.match(body, /href="\/preview\/setup\/">Setup/);
  assert.match(body, /href="\/preview\/setup\/#setup">Details/);
});
