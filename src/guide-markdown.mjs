import MarkdownIt from 'markdown-it';

// Publisher metadata cannot select a renderer with a JSON property.
export const projectGuide = Symbol('project guide');

// Only the reviewed project sources use these standalone blocks. Keep HTML
// parsing off, including inside disclosures and fenced examples.
export const guideMarkdown = new MarkdownIt({ html: false });
const { escapeHtml } = guideMarkdown.utils;

guideMarkdown.block.ruler.before('paragraph', 'guide_block', (state, line, end, silent) => {
  const current = state.getLines(line, line + 1, state.blkIndent, false).trim();
  const anchor = /^<a (?:id|name)="([\w.-]+)"><\/a>$/.exec(current);
  let html, length = 1;
  if (anchor) {
    html = `<a id="${anchor[1]}"></a>`;
  } else if (current === '<details>' && line + 1 < end) {
    const next = state.getLines(line + 1, line + 2, state.blkIndent, false).trim();
    const summary = /^<summary>([^<>]+)<\/summary>$/.exec(next);
    if (!summary) return false;
    html = `<details>\n<summary>${escapeHtml(summary[1])}</summary>`;
    length = 2;
  } else if (current === '</details>') {
    html = current;
  } else if (/^<!-- [\w-]+\.mmd:(start|end) -->$/.test(current)) {
    html = '';
  } else {
    return false;
  }
  if (silent) return true;
  if (current === '<details>') state.env.disclosures++;
  if (current === '</details>' && --state.env.disclosures < 0) {
    throw new Error(`${state.env.source}:${line + 1}: unexpected </details>`);
  }
  const token = state.push('html_block', '', 0);
  token.content = html + '\n';
  state.line = line + length;
  token.map = [line, state.line];
  return true;
}, { alt: ['paragraph'] });

// Check the project's pipeline edges before displaying the labels in a tree.
function pipeline(content, source) {
  const labels = new Map();
  const edges = [];
  for (const line of content.trim().split('\n')) {
    if (line.startsWith('%%') || line === 'flowchart TD') continue;
    const node = /^(\w+)\["(.+)"\]$/.exec(line.trim());
    if (node) labels.set(node[1], node[2].replaceAll('<br/>', ' · '));
    else edges.push(line.trim());
  }
  const expected = ['inputs --> host --> ast', 'ast --> code', 'code --> sql',
    'code --> http', 'ast --> stage', 'stage -->|model.json| exportSpec'];
  const nodes = ['inputs', 'host', 'ast', 'code', 'sql', 'http', 'stage', 'exportSpec'];
  if (edges.join('\n') !== expected.join('\n') || labels.size !== nodes.length ||
      nodes.some(id => !labels.has(id))) {
    throw new Error(`${source}: review the changed pipeline diagram`);
  }
  const [inputs, host, ast, code, sql, http, stage, output] = nodes.map(id => labels.get(id));
  return `${inputs}
└─► ${host}
    └─► ${ast}
        ├─► ${code}
        │   ├─► ${sql}
        │   └─► ${http}
        └─► ${stage}
            └─ model.json ─► ${output}`;
}

const fence = guideMarkdown.renderer.rules.fence;
guideMarkdown.renderer.rules.fence = (tokens, index, options, env, renderer) => {
  const code = fence(tokens, index, options, env, renderer);
  const token = tokens[index];
  if (token.info.trim() !== 'mermaid' || !env.pipeline) return code;
  const tree = pipeline(token.content, env.source);
  return `<pre>${escapeHtml(tree)}</pre>\n<details><summary>Mermaid source</summary>\n${code}</details>\n`;
};
