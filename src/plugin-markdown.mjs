import { posix } from 'node:path';
import MarkdownIt from 'markdown-it';
import { renderMarkdown } from './markdown.mjs';
import { pagePath } from './plugin-files.mjs';

const publisher = new MarkdownIt({ html: false });

// Record block positions before Markdown discards reference definitions and
// silently resolves duplicates to the first one. Table cells inherit their row.
publisher.core.ruler.before('strip_references', 'publisher_positions', ({ tokens, env }) => {
  env.lines = new WeakMap();
  const definitions = new Map();
  let line = 1;
  for (const token of tokens) {
    if (token.map) line = token.map[0] + 1;
    if (token.type === 'inline') env.lines.set(token.children, line);
    if (token.type !== 'reference_definition') continue;
    const { label } = token.meta;
    if (definitions.has(label)) {
      throw new Error(`${env.source}:${line}: duplicate reference [${label}] (first on line ${definitions.get(label)})`);
    }
    definitions.set(label, line);
  }
});

// Count original line breaks, including those inside multiline code and link
// titles that disappear during inline parsing. Scan each block only once.
publisher.inline.State = class extends publisher.inline.State {
  cursor = 0;
  line = this.env.lines.get(this.tokens);

  sourceLine() {
    while (this.cursor < this.pos) if (this.src[this.cursor++] === '\n') this.line++;
    return this.line;
  }

  push(type, tag, nesting) {
    const token = super.push(type, tag, nesting);
    if (type === 'link_open' || type === 'image') token.sourceLine = this.sourceLine();
    return token;
  }
};

// An unresolved explicit reference would otherwise render as literal text.
publisher.inline.ruler.after('link', 'missing_reference', (state, silent) => {
  if (silent || state.src[state.pos] !== '[') return false;
  const syntax = /\[([^[\]\\\n]+)\]\[([^[\]\\\n]*)\](?!\()/y;
  syntax.lastIndex = state.pos;
  const match = syntax.exec(state.src);
  if (match && syntax.lastIndex <= state.posMax) {
    throw new Error(`${state.env.source}:${state.sourceLine()}: missing reference [${match[2] || match[1]}]`);
  }
  return false;
});

function decode(value, fail) {
  try {
    return decodeURIComponent(value);
  } catch {
    fail('invalid URL encoding');
  }
}

// Resolve links in the publisher's tree. Only the reviewed docs directory
// maps to local URLs. Other files stay at the immutable source revision.
function resolveLink(url, { image, source, line }, from, guide, routes, pending) {
  const fail = reason => { throw new Error(`${source}:${line}: ${reason}: ${url}`); };
  const { docsDir, files, route, outside } = guide;
  if (/^https:\/\//i.test(url)) {
    const target = URL.parse(url);
    if (image) fail('expected a local image');
    if (!target || target.username || target.password || !/^https:\/\/[^/]/i.test(url)) fail('invalid external link');
    return guide.external?.(target) ?? url;
  }
  const [, raw, suffix, hash] = /^([^?#]*)((?:\?[^#]*)?(?:#(.*))?)$/.exec(url);
  const relative = decode(raw, fail);
  if (/^[\\/]|[\\:\x00-\x1f\x7f]|%[0-9a-f]{2}/i.test(relative)) fail('expected a relative path or HTTPS link');
  const directory = /(?:^|\/)\.{1,2}$|\/$/.test(relative);
  const path = (relative ? posix.join(docsDir, posix.dirname(from), relative) : `${docsDir}/${from}`)
    .replace(/\/$/, '');
  if (path === '..' || path.startsWith('../')) fail('link leaves the publisher repository');
  if (path !== docsDir && !path.startsWith(`${docsDir}/`)) {
    if (image) fail('image outside the documentation directory');
    return outside(path === '.' ? '' : path, directory, suffix, fail);
  }

  const local = path.slice(docsDir.length + 1);
  const file = !directory && files.get(local);
  const fragment = hash && decode(hash, fail);
  if (file && file.markdown === undefined) return route + local + suffix;
  if (image) fail('missing or unsupported image');
  const target = file ? pagePath(local) : local ? `${local}/` : '';
  if (!routes.has(target)) fail('missing guide page');
  if (fragment) pending.push({ target, fragment, fail });
  return route + target + suffix;
}

export function renderPluginDocs(guide) {
  const routes = new Map();
  const assets = [];
  const pending = [];
  for (const path of [...guide.files.keys()].sort()) {
    const file = guide.files.get(path);
    if (file.markdown === undefined) {
      assets.push({ route: guide.route + path, source: file.source, bytes: file.bytes });
    } else {
      routes.set(pagePath(path), file);
    }
  }

  const pages = new Map();
  // The overview comes first, including for equally ranked search results.
  for (const relative of [...routes.keys()].sort()) {
    const { path, source, markdown } = routes.get(relative);
    const anchors = new Set();
    const content = renderMarkdown(markdown, {
      source,
      rewriteLink: (url, context) => resolveLink(url, context, path, guide, routes, pending),
      onHeading(id, line) {
        if (!id || ['main', 'masthead', 'primary-nav', 'site-search', 'search-label', 'search-query'].includes(id)) {
          throw new Error(`${source}:${line}: invalid or conflicting heading id "${id}"`);
        }
        anchors.add(id);
      },
    }, publisher);
    pages.set(relative, { route: guide.route + relative, source, anchors, ...content });
  }
  for (const { target, fragment, fail } of pending) {
    if (!pages.get(target).anchors.has(fragment)) fail('missing guide fragment');
  }
  return { pages, assets };
}
