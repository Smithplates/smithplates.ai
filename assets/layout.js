const menu = document.querySelector('.menu');
const navigation = document.getElementById(menu.getAttribute('aria-controls'));
menu.hidden = false;
menu.addEventListener('click', () => {
  menu.ariaExpanded = menu.ariaExpanded === 'true' ? 'false' : 'true';
});
function dismiss(event) {
  if (event.target !== menu && !navigation.contains(event.target)) menu.ariaExpanded = 'false';
}
document.addEventListener('click', dismiss);
document.addEventListener('focusin', dismiss);
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.isComposing) return;
  if (menu.ariaExpanded === 'true') {
    menu.ariaExpanded = 'false';
    menu.focus();
  } else {
    const disclosure = event.target.closest('details[open]');
    if (disclosure) {
      disclosure.open = false;
      disclosure.querySelector('summary').focus();
    }
  }
});

const contents = document.querySelector('.contents');
if (contents && getComputedStyle(contents).position === 'static') {
  contents.querySelector('details').open = false;
}
for (const heading of document.querySelectorAll('main h2[id]')) heading.tabIndex = -1;

function codeTools(code) {
  const pre = code.parentElement;
  const filename = pre.closest('main > .example') && pre.previousElementSibling?.querySelector('code:only-child');
  const name = filename?.textContent || code.className.replace(/^language-/, '') || 'code';
  const block = document.createElement('div');
  block.className = 'listing';
  const bar = document.createElement('div');
  bar.className = 'code-bar';
  const label = document.createElement('span');
  label.textContent = name;
  bar.append(label);
  filename?.parentElement.remove();
  pre.before(block);
  block.append(bar, pre);

  function button(action) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = action;
    control.setAttribute('aria-label', `${action} ${name}`);
    bar.append(control);
    return control;
  }
  const wrap = button('Wrap');
  wrap.ariaPressed = 'false';
  wrap.addEventListener('click', () => {
    wrap.ariaPressed = String(pre.classList.toggle('wrapped'));
  });

  if (!navigator.clipboard?.writeText) return;
  const copy = button('Copy');
  const status = document.createElement('span');
  status.role = 'status';
  bar.append(status);
  let timer;
  copy.addEventListener('click', async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(code.textContent);
      status.textContent = 'Copied';
      timer = setTimeout(() => { status.textContent = ''; }, 2500);
    } catch {
      status.textContent = 'Copy failed. Select and copy the code manually.';
    }
  });
}

document.querySelectorAll('main pre > code:only-child').forEach(codeTools);
