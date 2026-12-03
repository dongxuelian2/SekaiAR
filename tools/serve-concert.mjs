import { createReadStream, readFileSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer as http } from 'node:http';
import { createServer as https } from 'node:https';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.png': 'image/png',
  '.mp3': 'audio/mpeg', '.wasm': 'application/wasm', '.mind': 'application/octet-stream',
};

function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start <= end ? { start, end } : null;
}

export async function createConcertServer(directory, tls) {
  const root = await realpath(directory);
  async function respond(request, response) {
    response.setHeader('Permissions-Policy', 'camera=(self), microphone=(), gyroscope=(self), accelerometer=(self)');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD'].includes(request.method)) return response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    const pathname = decodeURIComponent(new URL(request.url, 'https://localhost').pathname);
    const path = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
    if (!path.startsWith(root + sep)) return response.writeHead(404).end();
    const file = await realpath(path).catch(() => undefined);
    if (!file?.startsWith(root + sep)) return response.writeHead(404).end();
    const fileStat = await stat(file);
    if (!fileStat.isFile() || !mime[extname(file)]) return response.writeHead(404).end();
    const range = request.headers.range && parseRange(request.headers.range, fileStat.size);
    if (request.headers.range && !range) return response.writeHead(416, { 'Content-Range': `bytes */${fileStat.size}` }).end();
    const version = `"${fileStat.size}-${Math.trunc(fileStat.mtimeMs)}"`;
    response.setHeader('ETag', version);
    response.setHeader('Cache-Control', pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' :
      pathname.startsWith('/concert-assets/') ? 'private, max-age=86400' : 'no-cache');
    if (!range && request.headers['if-none-match'] === version) return response.writeHead(304).end();
    response.setHeader('Accept-Ranges', 'bytes');
    response.setHeader('Content-Type', mime[extname(file)]);
    response.setHeader('Content-Length', range ? range.end - range.start + 1 : fileStat.size);
    if (range) response.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${fileStat.size}`);
    response.writeHead(range ? 206 : 200);
    if (request.method === 'HEAD') return response.end();
    const stream = createReadStream(file, range || undefined);
    response.on('close', () => stream.destroy());
    stream.on('error', error => response.destroy(error));
    stream.pipe(response);
  }

  const handle = (request, response) => void respond(request, response).catch(error => {
    if (response.headersSent) response.destroy(error);
    else response.writeHead(error instanceof URIError ? 400 : 500).end();
  });
  return tls ? https(tls, handle) : http(handle);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: {
    host: { type: 'string', default: '127.0.0.1' }, port: { type: 'string', default: '4173' },
    cert: { type: 'string' }, key: { type: 'string' }, dir: { type: 'string', default: 'dist' },
  } });
  if (Boolean(values.cert) !== Boolean(values.key)) throw new Error('Provide both --cert and --key for HTTPS.');
  if (!values.cert && !['127.0.0.1', 'localhost', '::1'].includes(values.host)) throw new Error('LAN camera access needs HTTPS. Provide --cert and --key.');
  const tls = values.cert && { cert: readFileSync(values.cert), key: readFileSync(values.key) };
  const server = await createConcertServer(values.dir, tls);
  server.listen(Number(values.port), values.host, () => console.log(`${tls ? 'https' : 'http'}://${values.host}:${server.address().port}/`));
}
