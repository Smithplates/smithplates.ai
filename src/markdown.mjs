import GithubSlugger from 'github-slugger';
import MarkdownIt from 'markdown-it';
import { guideMarkdown, projectGuide } from './guide-markdown.mjs';

const plain = new MarkdownIt({ html: false });
export const escapeHtml = plain.utils.escapeHtml;

export function renderMarkdown(markdown, { source, rewriteLink, onHeading, [projectGuide]: guide }, parser = plain) {
  const md = guide ? guideMarkdown : parser;
  const env = { source, disclosures: 0, pipeline: guide?.path === 'docs/contributing/architecture.md' };
  const tokens = md.parse(markdown, env);
  if (env.disclosures) throw new Error(`${source}: unclosed <details>`);
  const slugs = new GithubSlugger();
  const text = [];
  const titles = [];
  const headings = [];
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
      const id = slugs.slug(label);
      onHeading?.(id, line);
      previous.attrSet('id', id);
      if (previous.tag === 'h1') titles.push(label);
      else headings.push(label);
    }

    if (!rewriteLink) continue;
    for (const child of token.children) {
      if (child.type !== 'link_open' && child.type !== 'image') continue;
      const image = child.type === 'image';
      const attr = image ? 'src' : 'href';
      const context = { source, image, line: child.sourceLine ?? line };
      child.attrSet(attr, rewriteLink(child.attrGet(attr), context));
    }
  }
  if (titles.length !== 1 || !titles[0].trim()) {
    throw new Error(`${source}: expected exactly one nonempty level-one heading`);
  }
  let body = md.renderer.render(tokens, md.options, env);
  if (guide) {
    const label = `${guide.repository} · ${guide.path} at ${guide.commit.slice(0, 12)}`;
    body += `<p>Source: <a href="${escapeHtml(guide.url)}">${escapeHtml(label)}</a></p>\n`;
    if (guide.license) {
      body += `<details><summary>MIT license</summary><pre>${escapeHtml(guide.license)}</pre></details>\n`;
    }
  }
  return {
    title: titles[0],
    headings,
    body: body.replaceAll('<pre>', '<pre tabindex="0">'),
    text: text.join(' ').replace(/\s+/g, ' ').trim(),
  };
}
