// Studio Office server. Node.js standard library only.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEngine } from './engine-config.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(HERE, 'public');
const PROJECT_ROOT = path.dirname(HERE);
const PORT = Number(process.env.PORT) || 4000;
const HOST = '127.0.0.1'; // this computer only; nothing is exposed to the network

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  res.end(body);
}

/** Resolves a URL path to a file inside public/, or null if it escapes. */
function resolvePublicFile(pathname) {
  const file = path.join(PUBLIC_DIR, path.normalize(pathname === '/' ? '/index.html' : pathname));
  return file.startsWith(PUBLIC_DIR + path.sep) ? file : null;
}

async function handle(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    return send(res, 400, 'Bad request');
  }
  if (pathname.includes('\0')) return send(res, 400, 'Bad request');

  if (pathname === '/api/engine') {
    return send(res, 200, JSON.stringify(await readEngine(PROJECT_ROOT)), MIME['.json']);
  }

  const file = resolvePublicFile(pathname);
  const info = file && (await stat(file).catch(() => null));
  if (!info?.isFile()) return send(res, 404, 'Not found');

  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': 'no-cache',
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

const server = createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error(error);
    if (!res.headersSent) send(res, 500, 'Internal server error');
    else res.destroy();
  });
});

server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`Port ${PORT} is already in use. Stop the other program, or run: PORT=4001 npm start`);
  process.exit(1);
});

server.listen(PORT, HOST, () => console.log(`Studio Office: http://localhost:${PORT}`));
