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
      const summary = disclosure.querySelector('summary');
      summary.click();
      summary.focus();
    }
  }
});

const contents = document.querySelector('.contents');
if (contents) {
  const details = contents.querySelector('details');
  const summary = details.querySelector('summary');
  const observer = new ResizeObserver(() => {
    const sidebar = getComputedStyle(contents).position === 'sticky';
    if (!sidebar && details.contains(document.activeElement)) summary.focus();
    details.open = sidebar;
  });
  observer.observe(summary);
  summary.addEventListener('click', () => observer.disconnect(), { once: true });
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
  wrap.hidden = true;
  pre.tabIndex = -1;
  const copy = navigator.clipboard?.writeText ? button('Copy') : null;
  function update() {
    if (!pre.clientWidth) return;
    // Measure the original lines. An empty inline style follows the CSS default.
    const choice = pre.style.whiteSpace;
    const wrapped = getComputedStyle(pre).whiteSpace === 'pre-wrap';
    if (wrapped) pre.style.whiteSpace = 'pre';
    const overflow = pre.scrollWidth > pre.clientWidth;
    if (wrapped) pre.style.whiteSpace = choice;

    pre.tabIndex = overflow && !wrapped ? 0 : -1;
    wrap.ariaPressed = String(wrapped);
    if (!overflow && document.activeElement === wrap) (copy ?? pre).focus();
    wrap.hidden = !overflow;
  }
  new ResizeObserver(update).observe(pre);
  wrap.addEventListener('click', () => {
    pre.style.whiteSpace = wrap.ariaPressed === 'true' ? 'pre' : 'pre-wrap';
    update();
  });

  if (!copy) return;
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
