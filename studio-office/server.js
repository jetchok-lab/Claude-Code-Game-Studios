// Studio Office server. Node.js standard library only.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, realpath, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardState } from './privacy/installed.js';
import { rackForEngine, readEngine } from './engine-config.js';
import { isNavMap } from './public/js/navigation.js';
import { EVIDENCE_DIR, IMAGE_TYPES } from './status/board.js';
import { readGameEngine } from './status/game-project.js';
import { StatusStore } from './status/store.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(HERE, 'public');
const PORT = Number(process.env.PORT) || 4000;
const DATA_FILES = { '/api/org': path.join(HERE, 'org.json'), '/api/nav': path.join(HERE, 'nav.json') };
const MAX_NAV_BYTES = 200_000;
const HOST = '127.0.0.1'; // this computer only; nothing is exposed to the network
const OWN_HOSTS = [`localhost:${PORT}`, `${HOST}:${PORT}`];
const DATA_DIR = process.env.STUDIO_OFFICE_DATA || path.join(HERE, 'data');
const HEARTBEAT_MS = 5000;
const MAX_UNSENT = 4_000_000;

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

/** True when the request comes from the office page itself, not from another website. */
function isOwnPage(req) {
  return OWN_HOSTS.includes(req.headers.host) && OWN_HOSTS.some((host) => req.headers.origin === `http://${host}`);
}

/** Saves the walking map that the page measured from the furniture. Nothing else can be written. */
async function saveNav(req, res) {
  if (!isOwnPage(req)) return send(res, 403, 'Forbidden');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_NAV_BYTES) return send(res, 413, 'Too large');
    chunks.push(chunk);
  }
  let nav = null;
  try { nav = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* reported below */ }
  if (!isNavMap(nav)) return send(res, 400, 'Not a walking map');
  await writeFile(DATA_FILES['/api/nav'], `${JSON.stringify(nav, null, 1)}\n`);
  return send(res, 200, 'Saved');
}

/** Keeps the connection open and sends the full status once, then after every real change. */
function streamStatus(req, res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const push = (status) => {
    if (res.writableLength > MAX_UNSENT) return res.destroy(); // a reader that stopped reading; it can reconnect
    res.write(`event: status\ndata: ${JSON.stringify(status)}\n\n`);
  };
  res.write('retry: 2000\n\n');
  push(store.status());
  store.on('change', push);
  const heartbeat = setInterval(() => res.write(`event: alive\ndata: ${JSON.stringify(store.alive())}\n\n`), HEARTBEAT_MS);
  const stop = () => {
    clearInterval(heartbeat);
    store.off('change', push);
  };
  res.on('close', stop);
  res.on('error', stop);
}

/** Resolves an evidence URL to a picture that really lies inside the evidence folder, or null. */
async function resolveEvidence(name) {
  if (!store.projectRoot || !Object.hasOwn(IMAGE_TYPES, path.extname(name).toLowerCase())) return null;
  try {
    const folder = await realpath(path.join(store.projectRoot, EVIDENCE_DIR));
    const file = await realpath(path.join(folder, name)); // follows links, so a link cannot lead out
    return file.startsWith(folder + path.sep) && Object.hasOwn(IMAGE_TYPES, path.extname(file).toLowerCase()) ? file : null;
  } catch {
    return null;
  }
}

/** The engine whose rack is lit: what the game itself was made with, else what this studio is set to. */
async function projectEngine() {
  const game = store.projectRoot && (await readGameEngine(store.projectRoot));
  return game ? { name: game.name, source: game.source, rack: rackForEngine(game.name) } : readEngine(path.dirname(HERE));
}

async function handle(req, res) {
  if (req.method === 'PUT' && req.url === '/api/nav') return saveNav(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    return send(res, 400, 'Bad request');
  }
  if (pathname.includes('\0')) return send(res, 400, 'Bad request');

  if (pathname === '/api/engine') {
    return send(res, 200, JSON.stringify(await projectEngine()), MIME['.json']);
  }

  const isEvidence = pathname.startsWith('/evidence/');
  if (isEvidence || pathname === '/status.json' || pathname === '/events') {
    // Another website must not be able to read the activity by pointing its name at this computer.
    if (!OWN_HOSTS.includes(req.headers.host)) return send(res, 403, 'Forbidden');
  }
  if (pathname === '/events') return req.method === 'GET' ? streamStatus(req, res) : send(res, 405, 'Method not allowed');
  if (pathname === '/status.json') {
    const session = new URL(req.url, 'http://localhost').searchParams.get('session');
    if (session !== null && !store.hasSession(session)) return send(res, 404, 'Unknown session');
    return send(res, 200, JSON.stringify(store.status(session), null, 2), MIME['.json']);
  }

  const file = isEvidence ? await resolveEvidence(pathname.slice('/evidence/'.length)) : DATA_FILES[pathname] ?? resolvePublicFile(pathname);
  const info = file && (await stat(file).catch(() => null));
  if (!info?.isFile()) return send(res, 404, 'Not found');

  res.writeHead(200, {
    'Content-Type': (isEvidence ? IMAGE_TYPES : MIME)[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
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

const { agents } = JSON.parse(await readFile(DATA_FILES['/api/org'], 'utf8'));
const store = new StatusStore({ dataDir: DATA_DIR, office: HERE, roster: agents });
process.on('exit', () => store.release());
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));
server.listen(PORT, HOST, async () => {
  await store.start(); // after the port is ours, so a failed start writes nothing
  console.log(`Studio Office: http://localhost:${PORT}`);
  const { name, hint } = store.project.project;
  console.log(store.projectRoot ? `Game project: ${name ?? 'no title found'} (${store.projectRoot})` : `Game project: ${hint}. Choose it with: npm run project -- /path/to/the/game`);
  const guard = guardState(HERE);
  if (guard !== 'installed') console.log(`The Git privacy check is ${guard}. Run: npm run protect`);
  if (!store.recording) console.log('Another Studio Office server is already recording, so this one only shows the status.');
});
