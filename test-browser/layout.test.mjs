import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { build } from '../src/build.mjs';
import { createServer } from '../src/server.mjs';
import { pages, projectLink } from '../src/site.mjs';
import { fixtures } from '../test/fixtures/pages.mjs';
import { violations } from './axe.mjs';

const previews = process.env.LAYOUT_SCREENSHOTS;
const outputRoot = mkdtempSync(join(tmpdir(), 'smithplates-layout-'));
let browser, server, origin;

before(async () => {
  if (previews) mkdirSync(previews, { recursive: true });
  build({ outputRoot, pages: [...pages, ...fixtures] });
  server = createServer(join(outputRoot, 'dist')).listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
});

after(async () => {
  await browser?.close();
  server?.close();
  rmSync(outputRoot, { recursive: true, force: true });
});

async function open(t, options = {}) {
  const page = await browser.newPage({ viewport: { width: 320, height: 760 }, ...options });
  const errors = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  return page;
}

async function capture(page, name, fullPage = true) {
  if (previews) await page.screenshot({ path: join(previews, `${name}.png`), fullPage });
}

async function focused(locator) {
  assert.ok(await locator.evaluate(node => node.matches(':focus-visible')), String(locator));
}

async function tabTo(page, target) {
  for (let count = 0; count < 40; count++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate(node => node === document.activeElement)) return focused(target);
  }
  assert.fail(`Unreachable by Tab: ${target}`);
}

const routes = [
  ['home', '/'], ['start', '/get-started/'], ['guides', '/guides/'], ['reference', '/reference/'],
  ['catalog', '/plugins/'], ['blog', '/blog/'], ['404', '/missing-page/'],
  ['guide', fixtures[0].route], ['article', fixtures[1].route], ['plugin', fixtures[2].route],
];

for (const [name, route] of routes) {
  test(`layout, skip link and text resizing: ${name}`, async t => {
    const page = await open(t);
    for (const [profile, width, scale] of [
      ['desktop', 1440, 1], ['mobile', 320, 1], ['text-200', 1280, 2], ['mobile-200', 320, 2],
    ]) {
      await page.setViewportSize({ width, height: width === 320 ? 760 : 900 });
      const response = await page.goto(`${origin}${route}?view=${profile}`);
      assert.equal(response.status(), name === '404' ? 404 : 200);
      const title = page.getByRole('heading', { level: 1 });
      assert.equal(await title.count(), 1);
      if (scale === 2) {
        const size = () => title.evaluate(node => parseFloat(getComputedStyle(node).fontSize));
        const initial = await size();
        await page.addStyleTag({ content: ':root { font-size: 200% }' });
        assert.ok(Math.abs(await size() - initial * 2) < .01);
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), profile);
      const clipped = await page.evaluate(() => [...document.querySelectorAll('button, summary, h1, h2, h3, .prose, p')]
        .filter(node => node.scrollWidth > node.clientWidth + 1 ||
          (getComputedStyle(node).overflowY !== 'visible' && node.scrollHeight > node.clientHeight + 1))
        .map(node => node.outerHTML.slice(0, 100)));
      assert.deepEqual(clipped, [], profile);
      if (profile !== 'mobile-200') await capture(page, `${name}-${profile}`);
      // The preview suite audits public routes at 100%. Add fixtures and enlarged text here.
      if (profile === 'text-200' || (scale === 1 && fixtures.some(item => item.route === route))) {
        assert.deepEqual(await violations(page), [], profile);
      }
      await page.keyboard.press('Tab');
      await focused(page.getByRole('link', { name: 'Skip to content' }));
      await page.keyboard.press('Enter');
      await focused(page.getByRole('main'));
    }
  });
}

test('home labels, code and task links are in reading order with and without JavaScript', async t => {
  for (const javaScriptEnabled of [true, false]) {
    const page = await open(t, { javaScriptEnabled });
    await page.goto(origin);
    const main = page.getByRole('main');
    assert.ok(await main.getByText('Unreleased CLI preview').isVisible());
    assert.ok(await main.getByRole('img', { name: /copper printing press/ }).evaluate(img => img.naturalWidth > 0));
    assert.deepEqual(await main.getByRole('heading', { level: 3 }).allTextContents(),
      ['Your Smithy model', 'Generated HTTPX client', 'Your application', 'Expected result']);
    const [model, client, app] = await main.locator('pre').allTextContents();
    assert.match(model, /@http\(method: "GET", uri: "\/health", code: 200\)/);
    assert.match(client, /request_url = f"\{self\._base_url\}\/health"/);
    assert.match(app, /async def health_check\(self\) -> HealthCheckOutput:\n {8}return HealthCheckOutput\(status="ok"\)/);
    assert.equal(await page.getByRole('navigation', { name: 'Primary' }).isVisible(), !javaScriptEnabled);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await tabTo(page, main.getByRole('link', { name: 'HTTP quickstart', exact: true }));
    await page.keyboard.press('Tab');
    await focused(main.getByRole('link', { name: 'SQLite quickstart', exact: true }));
    for (const [label, path] of [
      ['Use an existing Smithy model', 'docs/usage/README.md'], ['HTTP quickstart', 'docs/tutorials/http.md'],
      ['SQLite quickstart', 'docs/tutorials/sqlite.md'], ['Petstore example', 'example/README.md'],
      ['Compare supported targets and limits', 'docs/usage/support.md'],
      ['Troubleshoot generation', 'docs/usage/troubleshooting.md'],
      ['Read the project vision', 'README.md#why-i-built-this'], ['see the contributor guide', 'CONTRIBUTING.md'],
    ]) {
      const link = main.getByRole('link', { name: label, exact: true });
      assert.equal(await link.getAttribute('href'), projectLink(`smithplates:${path}`));
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    assert.ok(await main.locator('pre').evaluateAll(blocks => blocks.every(node => node.scrollWidth <= node.clientWidth)));
  }
});

test('keyboard: mobile menu, on-page links and the HTTP setting', async t => {
  const page = await open(t);
  await page.goto(origin);
  const menu = page.getByRole('button', { name: 'Menu' });
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await tabTo(page, menu);
  await page.keyboard.press('Space');
  assert.equal(await menu.getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('Tab');
  await focused(nav.getByRole('link', { name: 'Get Started' }));
  await capture(page, 'menu-mobile', false);
  assert.deepEqual(await violations(page), []);
  await page.keyboard.press('Escape');
  await focused(menu);
  assert.ok(await nav.isHidden());
  await page.keyboard.press('Enter');
  await tabTo(page, nav.getByRole('link', { name: 'Reference' }));
  await page.keyboard.press('Enter');
  await page.waitForURL(`${origin}/reference/`);
  const contents = page.getByRole('navigation', { name: 'On this page' });
  const summary = contents.locator('summary');
  await tabTo(page, summary);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await focused(contents.getByRole('link', { name: 'Settings' }));
  await page.keyboard.press('Escape');
  await focused(summary);
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await focused(page.locator('#settings'));
  const link = page.getByRole('link', { name: 'HTTP settings' });
  await tabTo(page, link);
  assert.equal(await link.getAttribute('href'), projectLink('smithplates:docs/usage/configuration.md#http-settings'));
});

test('keyboard: dismiss search, reopen and visit a specific plugin version', async t => {
  const page = await open(t);
  await page.goto(origin);
  const search = page.getByRole('button', { name: 'Search' });
  const dialog = page.getByRole('dialog');
  await tabTo(page, search);
  await page.keyboard.press('Enter');
  await focused(dialog.getByRole('searchbox'));
  await page.keyboard.type('SQLite');
  await dialog.getByRole('link').first().waitFor();
  await capture(page, 'search-mobile', false);
  assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth));
  assert.deepEqual(await violations(page), []);
  await page.keyboard.press('Shift+Tab');
  await focused(dialog.getByRole('button', { name: 'Close' }));
  await page.keyboard.press('Enter');
  await focused(search);
  await page.keyboard.press('Enter');
  await page.keyboard.type('report plugin 1.0.0');
  const link = dialog.getByRole('link', { name: 'Report plugin 1.0.0' });
  await tabTo(page, link);
  await page.keyboard.press('Enter');
  await page.waitForURL(origin + fixtures[2].route);
  assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Report plugin 1.0.0');
});

test('keyboard: scroll a long line, wrap it and copy the unmodified code', async t => {
  const page = await open(t);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText(text) {
        if (window.copied) throw new Error('Clipboard unavailable');
        window.copied = text;
      },
    } });
  });
  await page.goto(origin);
  const block = page.locator('.listing').nth(1);
  const pre = block.locator('pre');
  const wrap = block.getByRole('button', { name: 'Wrap system_client.py' });
  const copy = block.getByRole('button', { name: 'Copy system_client.py' });
  await tabTo(page, pre);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(node => node.scrollLeft > 0, await pre.elementHandle());
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await focused(wrap);
  await page.keyboard.press('Space');
  assert.equal(await wrap.getAttribute('aria-pressed'), 'true');
  assert.ok(await pre.evaluate(node => node.scrollWidth <= node.clientWidth));
  await page.keyboard.press('Tab');
  await focused(copy);
  await page.keyboard.press('Enter');
  await block.getByText('Copied').waitFor();
  assert.equal(await page.evaluate(() => window.copied), await pre.textContent());
  await page.keyboard.press('Enter');
  await block.getByText(/Copy failed/).waitFor();
  await focused(copy);
});
