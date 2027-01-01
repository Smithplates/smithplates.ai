import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createServer } from '../src/server.mjs';
import { violations } from './axe.mjs';

const root = resolve('dist');
let server, origin, browser;

before(async () => {
  server = createServer(root);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
});

after(async () => {
  await browser?.close();
  server?.close();
});

async function open(t, path, width = 1280) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400 && response.request().resourceType() !== 'document') {
      errors.push(`${response.status()} ${response.url()}`);
    }
  });
  await page.route('**/*', route => {
    const target = new URL(route.request().url());
    if (target.origin === origin) return route.continue();
    errors.push(`Unexpected remote resource: ${target}`);
    return route.abort();
  });
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  const response = await page.goto(origin + path);
  assert.equal(response.status(), path === '/does-not-exist/' ? 404 : 200);
  assert.equal(await page.getByRole('main').count(), 1);
  assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1);
  return page;
}

test('preview contains only static pages, data and browser assets', async () => {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  assert.ok(entries.length);
  for (const entry of entries) {
    assert.ok(!entry.name.startsWith('.') && !entry.isSymbolicLink(), entry.name);
    if (entry.isDirectory()) continue;
    assert.ok(entry.isFile(), entry.name);
    assert.match(entry.name, /\.(html|css|m?js|json|png|jpe?g|gif|webp|svg|ico|woff2|txt|xml)$/);
  }
});

for (const path of ['/', '/get-started/', '/guides/', '/reference/', '/plugins/', '/blog/', '/does-not-exist/']) {
  test(`direct visit, accessibility and reflow: ${path}`, async t => {
    const page = await open(t, path);
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.deepEqual(await violations(page), [], `${path} at ${width}px`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  });
}

test('accessibility audit detects an unnamed button', async t => {
  const page = await open(t, '/');
  await page.evaluate(() => document.querySelector('main').prepend(document.createElement('button')));
  assert.ok((await violations(page)).some(([rule]) => rule === 'button-name'));
});

test('skip navigation using the keyboard', async t => {
  const page = await open(t, '/guides/');
  await page.keyboard.press('Tab');
  const skip = page.locator(':focus');
  assert.match(await skip.innerText(), /skip/i);
  await page.keyboard.press('Enter');
  assert.ok(await page.evaluate(() => document.querySelector('main').contains(document.activeElement)));
});

test('local search returns focus on dismissal and opens a result', async t => {
  const page = await open(t, '/');
  const trigger = page.getByRole('button', { name: 'Search', exact: true });
  const dialog = page.getByRole('dialog');
  const input = dialog.locator('input');
  await trigger.focus();
  await page.keyboard.press('Enter');
  await dialog.waitFor();
  assert.ok(await input.evaluate(node => node === document.activeElement));
  await input.fill('SQLite');
  const first = dialog.getByRole('link').first();
  await first.waitFor();
  assert.deepEqual(await violations(page), []);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(await trigger.evaluate(node => node === document.activeElement));
  await page.keyboard.press('Enter');
  await input.fill('SQLite');
  const target = await first.evaluate(node => node.href);
  assert.equal(new URL(target).origin, origin);
  await first.focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(target);
  assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1);
});

test('project guides load local artwork and keyboard-accessible diagram source', async t => {
  const page = await open(t, '/guides/project/', 320);
  const image = page.locator('main img[src="/assets/guides/smithplates.png"]');
  assert.ok(await image.evaluate(node => node.alt && node.complete && node.naturalWidth));
  await page.goto(origin + '/guides/architecture/');
  const disclosure = page.locator('main details').filter({ has: page.locator('code.language-mermaid') });
  const summary = disclosure.locator('summary');
  await summary.focus();
  await page.keyboard.press('Enter');
  assert.ok(await disclosure.locator('pre code').first().isVisible());
  assert.deepEqual(await violations(page), []);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
