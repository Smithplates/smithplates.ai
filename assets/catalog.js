const form = document.querySelector('#catalog-filters');
const query = form.elements.namedItem('query');
const language = form.elements.namedItem('language');
const target = form.elements.namedItem('target');
const status = form.querySelector('[role="status"]');

function values(node, selector) {
  return [...node.querySelectorAll(selector)].map(item => item.textContent);
}

// Use the visible entries as the search index. Match a target and name on the same plugin.
const packages = [...document.querySelectorAll('[data-package]')].map(group => ({
  group,
  releases: [...group.querySelectorAll('[data-release]')].map(entry => ({
    entry,
    name: [group.querySelector('h3 a').textContent, ...values(entry, 'h4, [data-tag]')].join(' ').toLowerCase(),
    languages: values(entry, '[data-language]'),
    plugins: [...entry.querySelectorAll('[data-plugin]')].map(item => ({
      item, name: item.dataset.plugin.toLowerCase(), targets: values(item, '[data-target]'),
    })),
  })),
}));

function update() {
  const terms = query.value.trim().toLowerCase().split(/\s+/);
  let count = 0;
  for (const { group, releases } of packages) {
    let visible = 0;
    for (const { entry, name, languages, plugins } of releases) {
      const remaining = terms.filter(term => !name.includes(term));
      const matchesLanguage = !language.value || languages.includes(language.value);
      for (const plugin of plugins) {
        plugin.item.hidden = (target.value && !plugin.targets.includes(target.value)) ||
          !remaining.every(term => plugin.name.includes(term));
      }
      const matches = plugins.length ? plugins.some(p => !p.item.hidden) : !target.value && !remaining.length;
      entry.hidden = !matchesLanguage || !matches;
      if (!entry.hidden) visible++;
    }
    group.hidden = !visible;
    count += visible;
  }
  status.textContent = count ? `${count} ${count === 1 ? 'release' : 'releases'}`
    : 'No releases match. Try a different search or clear the filters.';
}

form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('input', update);
// History navigation can restore form values after pageshow without firing input.
window.addEventListener('pageshow', () => requestAnimationFrame(update));
form.querySelector('button').addEventListener('click', () => {
  form.reset();
  update();
  query.focus();
});
form.hidden = false;
update();
