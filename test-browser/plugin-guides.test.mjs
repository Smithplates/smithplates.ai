import assert from 'node:assert/strict';
import { once } from 'node:events';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { build } from '../src/build.mjs';
import { createServer } from '../src/server.mjs';
import { check, current, guideFixture, latest, other, prior } from '../test/fixtures/plugin-guides.mjs';
import { violations } from './axe.mjs';

async function tabTo(page, target) {
  for (let i = 0; i < 35; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate(el => el === document.activeElement)) {
      assert.ok(await target.evaluate(el => el.matches(':focus-visible')));
      return;
    }
  }
  assert.fail(`Unreachable by Tab: ${target}`);
}

test('keyboard navigation, reflow, search and historical versions on publisher pages', async t => {
  const options = guideFixture(t, files => {
    files['index.md'] += '\n<script>window.publisherRan = true</script>\n<img src="https://example.org/tracker">\n';
  });
  build(options);
  const server = createServer(join(options.outputRoot, 'dist')).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 760 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    errors.push(`Unexpected request: ${url}`);
    return route.abort();
  });

  await page.goto(origin + latest);
  assert.equal(await page.evaluate(() => window.publisherRan), undefined);
  assert.ok(await page.getByRole('img', { name: 'Sample' }).evaluate(img => img.complete && img.naturalWidth > 0));
  const versions = page.getByRole('navigation', { name: 'Guide versions' });
  const summary = versions.locator('summary');
  const guides = page.getByRole('navigation', { name: 'Guide pages' });
  await tabTo(page, summary);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').getAttribute('href'), current);
  await page.keyboard.press('Escape');
  assert.ok(await summary.evaluate(el => el === document.activeElement));
  await tabTo(page, guides.locator('summary'));
  await page.keyboard.press('Space');
  await tabTo(page, guides.getByRole('link', { name: /guides\/setup/ }));
  await page.keyboard.press('Enter');
  await page.waitForURL(`${origin}${current}guides/setup/`);
  await tabTo(page, summary);
  await page.keyboard.press('Space');
  await tabTo(page, versions.getByRole('link', { name: '1.9.0 · Active' }));
  await page.keyboard.press('Enter');
  await page.waitForURL(`${origin}${prior}guides/setup/`);
  assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), 'Setup');
  assert.match(await page.title(), /report 1\.9\.0 · Example\/Tools/);
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.deepEqual(await violations(page), []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }

  await page.goto(origin + '/plugins/');
  await tabTo(page, page.getByRole('button', { name: 'Search' }));
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await page.keyboard.type('report 1.9.0 introduction');
  await dialog.getByRole('link', { name: /Example\/Tools/ }).waitFor();
  await tabTo(page, dialog.getByRole('link', { name: /Other\/Tools/ }));
  await page.keyboard.press('Enter');
  await page.waitForURL(origin + other);
  assert.match(await page.title(), /Other\/Tools/);

  const [newer, older] = options.catalog.packages[0].releases;
  newer.status = older.status = 'withdrawn';
  newer.advisory = older.advisory = 'Invalid reports.';
  build(options);
  assert.equal((await page.goto(origin + latest)).status(), 404);
  for (const route of [current, check]) {
    assert.equal((await page.goto(origin + route)).status(), 200);
    assert.ok(await page.getByText(/Withdrawn — Do not install/).isVisible());
    assert.ok(await page.getByText(/Invalid reports/).isVisible());
    assert.ok(await page.getByText(/No latest guide/).isVisible());
    assert.deepEqual(await violations(page), []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  assert.deepEqual(errors, []);

  const plain = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 320, height: 760 } });
  await plain.goto(origin + current);
  const selector = plain.getByRole('navigation', { name: 'Guide versions' });
  await selector.locator('summary').press('Enter');
  await selector.getByRole('link', { name: '1.9.0 · Withdrawn' }).press('Enter');
  await plain.waitForURL(origin + prior);
});
