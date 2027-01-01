export function search(pages, query, currentRoute) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = pages.filter(page => {
    const text = page.text.toLowerCase();
    return terms.every(term => text.includes(term));
  });
  function score(page) {
    const titleMatch = terms.every(term => page.title.toLowerCase().includes(term));
    return (titleMatch ? 2 : 0) + (page.route === currentRoute ? 0 : 1);
  }
  return matches.sort((a, b) => score(b) - score(a));
}

function excerpt(text, term) {
  const hit = text.toLowerCase().indexOf(term);
  const start = text.lastIndexOf(' ', hit - 30) + 1;
  const end = text.indexOf(' ', hit + 80);
  return (start ? '…' : '') + (end === -1 ? text.slice(start) : text.slice(start, end) + '…');
}

function setup() {
  const trigger = document.querySelector('[aria-controls="site-search"]');
  const dialog = document.querySelector('#site-search');
  const input = dialog.querySelector('input');
  const status = dialog.querySelector('[role="status"]');
  const results = dialog.querySelector('ul');
  let pages;

  function update() {
    if (!pages) return;
    const matches = search(pages, input.value, location.pathname);
    const term = input.value.trim().toLowerCase().split(/\s+/)[0];
    status.textContent = matches.length
      ? `${matches.length} ${matches.length === 1 ? 'result' : 'results'}`
      : 'No results. Try a different search.';
    results.replaceChildren();
    for (const page of matches) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = page.route;
      link.textContent = page.title;
      item.append(link);
      if (term) item.append(excerpt(page.text, term));
      results.append(item);
    }
  }

  trigger.hidden = false;
  trigger.addEventListener('click', async () => {
    input.value = '';
    dialog.showModal();
    if (!pages) {
      status.textContent = 'Loading search…';
      try {
        const response = await fetch('/search-index.json');
        if (!response.ok) throw new Error(response.statusText);
        pages = await response.json();
      } catch {
        status.textContent = 'Could not load search. Close and reopen to retry.';
        return;
      }
    }
    update();
  });
  input.addEventListener('input', update);
  results.addEventListener('click', event => {
    if (event.target.closest('a')) dialog.close();
  });
  dialog.addEventListener('keydown', event => {
    // A populated search field can consume Escape to clear its value.
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault();
      dialog.close();
    }
  });
  dialog.addEventListener('close', () => trigger.focus());
}

if (typeof document !== 'undefined') setup();
