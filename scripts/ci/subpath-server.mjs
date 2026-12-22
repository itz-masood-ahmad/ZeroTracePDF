import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
};

export async function startSubpathServer({
  distDir = path.resolve('apps/web/dist'),
  rawBase = process.env.VITE_BASE_PATH || '/zerotracepdf-ci-check/',
  port = Number(process.env.PORT || 4173),
} = {}) {
  const base = rawBase.startsWith('/') ? rawBase : `/${rawBase}`;
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (!urlPath.startsWith(normalizedBase)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found outside GitHub Pages subpath');
      return;
    }

    let relPath = urlPath.slice(normalizedBase.length);
    if (!relPath || relPath.endsWith('/')) {
      relPath += 'index.html';
    }

    const filePath = path.resolve(distDir, relPath);
    if (!filePath.startsWith(distDir)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      const fallback404 = path.join(distDir, '404.html');
      if (fs.existsSync(fallback404)) {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        fs.createReadStream(fallback404).pipe(res);
        return;
      }
      res.writeHead(404);
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  server.keepAliveTimeout = 50;
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));

  const url = `http://127.0.0.1:${port}${normalizedBase}`;
  const close = () => {
    server.closeAllConnections?.();
    server.close();
  };

  return { server, url, close };
}
