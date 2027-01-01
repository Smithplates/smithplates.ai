import { parse } from 'parse5';

// Inspect the final HTML so navigation, the skip link and page assets are checked too.
export function inspectPage(html, source) {
  const anchors = new Set();
  const links = [];
  function visit(node) {
    for (const { name, value } of node.attrs ?? []) {
      if (name === 'id') {
        if (!value || anchors.has(value)) throw new Error(`${source}: invalid or duplicate id "${value}"`);
        anchors.add(value);
      }
      if (name === 'href' || name === 'src') links.push({ tag: node.tagName, url: value });
    }
    node.childNodes?.forEach(visit);
  }
  visit(parse(html));
  return { anchors, links };
}

const origin = 'https://site.invalid';

export function checkLinks(inventory, assets) {
  for (const { source, route, links } of inventory.values()) {
    for (const { tag, url } of links) {
      const fail = reason => { throw new Error(`${source}: ${reason}: ${url}`); };
      const target = URL.parse(url, origin + route);
      if (!target) fail('invalid URL');
      if (tag === 'a' && /^(https?:\/\/|mailto:)/i.test(url)) continue;
      if (target.origin !== origin || URL.canParse(url) || /^[/\\]{2}/.test(url)) {
        fail('expected a local URL');
      }
      let path, fragment;
      try {
        path = decodeURIComponent(target.pathname);
        fragment = decodeURIComponent(target.hash.slice(1));
      } catch {
        fail('invalid URL');
      }
      if (tag === 'img' && (!assets.has(path) || !/\.(png|jpe?g|gif|webp)$/.test(path))) {
        fail('missing or unsupported image');
      }
      if (assets.has(path)) continue;
      if (tag !== 'a') fail('missing asset');
      const page = inventory.get(path);
      if (!page) fail('missing page');
      if (fragment && !page.anchors.has(fragment)) fail('missing fragment');
    }
  }
}
