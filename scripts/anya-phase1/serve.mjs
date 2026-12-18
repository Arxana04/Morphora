import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';

const port = Number(process.env.PHASE1_PORT || 5180);
const reviewDir = resolve(new URL('../../review/anya-phase1/', import.meta.url).pathname);
const threeRoot = resolve(dirname(createRequire(import.meta.url).resolve('three')), '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.obj': 'text/plain; charset=utf-8',
  '.png': 'image/png',
};

const server = http.createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url || '/', `http://localhost:${port}`).pathname;
    let filePath;
    if (pathname.startsWith('/three/')) {
      filePath = resolve(threeRoot, pathname.slice('/three/'.length));
      if (!filePath.startsWith(threeRoot)) return res.writeHead(403).end();
    } else {
      const rel = pathname === '/' ? 'index.html' : pathname.slice(1);
      filePath = resolve(reviewDir, rel);
      if (!filePath.startsWith(reviewDir)) return res.writeHead(403).end();
    }
    const data = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  } catch {
    res.writeHead(404).end('Not found');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Anya Phase 1 standalone viewer running at http://localhost:${port}/`);
});
