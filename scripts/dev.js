// Local dev server: `npm run dev`, then http://localhost:3000 (host password: jingle)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const root = join(import.meta.dirname, '../public');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

const api = Object.fromEntries(
  await Promise.all(
    ['state', 'play', 'host', 'login', 'import'].map(async (n) => [n, await import(`../api/${n}.js`)]),
  ),
);

const port = process.env.PORT || 3000;

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const fn = url.pathname.match(/^\/api\/(\w+)$/)?.[1];
    if (fn) {
      const handler = api[fn]?.[req.method];
      if (!handler) return res.writeHead(405).end();
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const out = await handler(
        new Request(url, {
          method: req.method,
          headers: req.headers,
          body: chunks.length && req.method !== 'GET' ? Buffer.concat(chunks) : undefined,
        }),
      );
      res.writeHead(out.status, Object.fromEntries(out.headers));
      const arr = Buffer.from(await out.arrayBuffer());
      return res.end(arr);
    }
    let path = normalize(url.pathname).replace(/^\/demo(?=\/|$)/, '') || '/';
    if (path === '/') path = '/index.html';
    if (!extname(path)) path += '.html';
    try {
      const data = await readFile(join(root, path));
      res
        .writeHead(200, {
          'Content-Type': types[extname(path)] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        })
        .end(data);
    } catch {
      res.writeHead(404).end('Not found');
    }
  })
  .listen(port, () => console.log(`Christmas Trivia Live running at http://localhost:${port}`));
