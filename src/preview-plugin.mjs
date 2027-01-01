import { lstatSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildPreview } from './build.mjs';
import { guidePath, readDocs, requireGuide } from './plugin-files.mjs';
import { renderPluginDocs } from './plugin-markdown.mjs';
import { createServer } from './server.mjs';

// Check every component; a symlink in the middle could leave the checkout.
function checkPath(root, path, directory, fail) {
  let file = root;
  const target = join(root, path);
  for (const part of path.split('/')) {
    file = join(file, part);
    const info = lstatSync(file, { throwIfNoEntry: false });
    const expectFile = file === target && !directory;
    if (expectFile && info?.isDirectory()) fail('repository directory link must end with /');
    if (!(expectFile ? info?.isFile() : info?.isDirectory())) fail('missing or unsafe repository path');
  }
  return file;
}

export function previewPlugin(root, value) {
  const docsDir = guidePath(value, 'docsDir', true);
  requireGuide(lstatSync(root).isDirectory(), root, 'expected a publisher checkout');
  const folder = checkPath(root, docsDir, true, reason => { throw new Error(`${docsDir}: ${reason}`); });
  const files = readDocs(folder, docsDir);
  return renderPluginDocs({
    route: '/preview/', docsDir, files,
    outside(path, directory, suffix, fail) {
      checkPath(root, path, directory, fail);
      return '/#repository-files';
    },
  });
}

if (import.meta.main) {
  const [, , root, docsDir, mode] = process.argv;
  if (!docsDir || process.argv.length > 5 || (mode && mode !== '--serve')) {
    console.error('Usage: node src/preview-plugin.mjs REPOSITORY_ROOT DOCS_DIR [--serve]');
    process.exitCode = 2;
  } else {
    const preview = previewPlugin(resolve(root), docsDir);
    const output = mkdtempSync(join(tmpdir(), 'plugin-preview-'));
    process.on('exit', () => rmSync(output, { recursive: true, force: true }));
    buildPreview(preview, output);
    for (const page of preview.pages.values()) console.log(`${page.source}: ${page.title}`);
    console.log(`Checked ${preview.pages.size} pages and ${preview.assets.length} images.`);
    if (mode === '--serve') {
      const server = createServer(join(output, 'dist'));
      server.listen(Number(process.env.PORT || 4173), '127.0.0.1', () => {
        console.log(`Preview: http://127.0.0.1:${server.address().port}/preview/`);
      });
      for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
    }
  }
}
