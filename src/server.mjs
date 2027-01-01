import { readFile } from 'node:fs/promises';
import { createServer as httpServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const types = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
]);

export function createServer(root) {
  root = resolve(root);
  return httpServer(async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }

    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = resolve(root, `.${pathname}`);
    const type = types.get(extname(file));
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      if (type && file.startsWith(root + sep) && !file.includes('\0')) {
        const bytes = await readFile(file);
        const status = pathname === '/404.html' ? 404 : 200;
        response.writeHead(status, { 'Content-Type': type }).end(bytes);
        return;
      }
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) {
        response.writeHead(500).end();
        return;
      }
    }
    try {
      const missing = await readFile(join(root, '404.html'));
      response.writeHead(404, { 'Content-Type': types.get('.html') }).end(missing);
    } catch {
      response.writeHead(404).end('Page not found');
    }
  });
}

if (import.meta.main) {
  const server = createServer(resolve('dist'));
  server.listen(Number(process.env.PORT || 4173), '127.0.0.1', () => {
    console.log(`Preview: http://127.0.0.1:${server.address().port}/`);
  });
}
