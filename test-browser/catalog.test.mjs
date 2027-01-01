import assert from 'node:assert/strict';
import { once } from 'node:events';
import { join } from 'node:path';
import { test } from 'node:test';
import axe from 'axe-core';
import { chromium } from 'playwright';
import { build } from '../src/build.mjs';
import { readCatalog } from '../src/registry.mjs';
import { createServer } from '../src/server.mjs';
import { fixture, linux, mac, workspace } from '../test/fixtures/catalog.mjs';

test('filter registered releases by keyboard and read the same entries without scripts', async t => {
  const outputRoot = workspace(t);
  build({ catalog: readCatalog(fixture(t)), outputRoot });
  const server = createServer(join(outputRoot, 'dist'));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  t.after(async () => {
    await browser.close();
    server.close();
  });

  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    errors.push(`Unexpected remote request: ${url}`);
    return route.abort();
  });
  await page.goto(origin + '/plugins/');
  const filters = page.getByRole('search', { name: 'Registered packages' });
  const query = filters.getByRole('searchbox', { name: /package, plugin/i });
  const language = filters.getByRole('combobox', { name: 'Language' });
  const target = filters.getByRole('combobox', { name: 'Supported target' });
  const status = filters.getByRole('status');
  await filters.waitFor();
  assert.equal(await status.innerText(), '4 releases');
  await page.evaluate(axe.source);
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const violations = await page.evaluate(async () => {
      const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
      const results = await window.axe.run({ runOnly: { type: 'tag', values: tags } });
      return results.violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)]);
    });
    assert.deepEqual(violations, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }

  await query.focus();
  await page.keyboard.type('EXAMPLE/tools');
  assert.equal(await status.innerText(), '2 releases');
  await query.fill('Check-service');
  assert.equal(await status.innerText(), '3 releases');
  await page.keyboard.press('Tab');
  assert.ok(await language.evaluate(el => el === document.activeElement));
  await page.keyboard.press('ArrowDown');
  assert.equal(await language.inputValue(), 'python');
  assert.equal(await status.innerText(), '2 releases');
  await page.keyboard.press('Tab');
  assert.ok(await target.evaluate(el => el === document.activeElement));
  await page.keyboard.press('End');
  assert.equal(await target.inputValue(), linux);
  assert.match(await status.innerText(), /No releases match/);
  assert.equal(await page.locator('[data-package]:visible').count(), 0);
  await page.keyboard.press('ArrowUp');
  assert.equal(await target.inputValue(), mac);
  assert.equal(await status.innerText(), '2 releases');
  assert.equal(await page.locator('[data-plugin="report"]:visible').count(), 0);
  await page.keyboard.press('Tab');
  assert.ok(await filters.getByRole('button', { name: 'Clear filters' }).evaluate(el => el === document.activeElement));
  await page.keyboard.press('Enter');
  assert.ok(await query.evaluate(el => el === document.activeElement));
  assert.equal(await status.innerText(), '4 releases');
  await query.fill('Identifiers');
  assert.equal(await status.innerText(), '1 release');
  assert.ok(await page.getByText('Model-only package').isVisible());
  await query.fill('report 1.10.0');
  assert.equal(await status.innerText(), '1 release');
  assert.ok(await page.getByText('tool-bravo', { exact: true }).isVisible());

  await query.fill('1.10.0');
  await target.selectOption(linux);
  await page.goto(origin + '/guides/');
  await page.goBack();
  await status.filter({ hasText: /^1 release$/ }).waitFor();
  assert.equal(await query.inputValue(), '1.10.0');
  assert.equal(await target.inputValue(), linux);
  assert.equal(await page.locator('[data-release]:visible').getAttribute('id'), 'release-202');
  assert.equal(await page.locator('[data-plugin]:visible').getAttribute('data-plugin'), 'report');
  assert.deepEqual(errors, []);

  const plain = await browser.newPage({ javaScriptEnabled: false });
  await plain.goto(origin + '/plugins/');
  assert.equal(await plain.locator('[data-release]:visible').count(), 4);
  assert.ok(await plain.getByText('Incorrect output.', { exact: false }).isVisible());
  assert.equal(await plain.getByRole('searchbox').count(), 0);
});
