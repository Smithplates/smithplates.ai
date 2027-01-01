import GithubSlugger from 'github-slugger';
import MarkdownIt from 'markdown-it';

const md = new MarkdownIt({ html: false });
export const escapeHtml = md.utils.escapeHtml;

export function renderMarkdown(markdown, { source, rewriteLink }) {
  const env = {};
  const tokens = md.parse(markdown, env);
  const slugs = new GithubSlugger();
  const text = [];
  const titles = [];
  let line = 1;

  for (const [i, token] of tokens.entries()) {
    // Table cells inherit the row's source position.
    if (token.map) line = token.map[0] + 1;
    if (token.type === 'table_open') token.attrSet('tabindex', '0');
    if (token.type === 'fence' || token.type === 'code_block') text.push(token.content);
    if (token.type !== 'inline') continue;

    const label = md.renderer.renderInlineAsText(token.children, md.options, env);
    text.push(label);
    const previous = tokens[i - 1];
    if (previous?.type === 'heading_open') {
      previous.attrSet('id', slugs.slug(label));
      if (previous.tag === 'h1') titles.push(label);
    }

    if (!rewriteLink) continue;
    for (const child of token.children) {
      if (child.type !== 'link_open' && child.type !== 'image') continue;
      const image = child.type === 'image';
      const attr = image ? 'src' : 'href';
      const context = { source, image, line };
      child.attrSet(attr, rewriteLink(child.attrGet(attr), context));
    }
  }
  if (titles.length !== 1 || !titles[0].trim()) {
    throw new Error(`${source}: expected exactly one nonempty level-one heading`);
  }
  return {
    title: titles[0],
    body: md.renderer.render(tokens, md.options, env).replaceAll('<pre>', '<pre tabindex="0">'),
    text: text.join(' ').replace(/\s+/g, ' ').trim(),
  };
}
