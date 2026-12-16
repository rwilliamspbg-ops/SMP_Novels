import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname, join, normalize, resolve} from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8'
};

/**
 * Tiny static server with no cache, correct JS/CSS MIME types (module workers
 * and ES imports depend on them), and path-traversal protection.
 */
export function startServer({root, port = Number(process.env.PORT || 4173), host = '127.0.0.1'} = {}) {
  const base = resolve(root);

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      let pathname = decodeURIComponent(url.pathname);
      if (pathname.endsWith('/')) pathname += 'index.html';

      const file = resolve(base, '.' + normalize(pathname));
      if (!file.startsWith(base)) {
        res.writeHead(403, {'content-type': 'text/plain'});
        res.end('forbidden');
        return;
      }

      const body = await readFile(file);
      res.writeHead(200, {
        'content-type': MIME[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-store'
      });
      res.end(body);
    } catch {
      res.writeHead(404, {'content-type': 'text/plain; charset=utf-8'});
      res.end('Not found');
    }
  });

  return new Promise((resolvePromise) => {
    server.listen(port, host, () => {
      resolvePromise({
        server,
        url: `http://${host}:${server.address().port}`,
        port: server.address().port,
        close: () => new Promise((done) => server.close(done))
      });
    });
  });
}

// Allow `node scripts/serve.mjs` for manual poking.
if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  const {url, close} = await startServer({root: new URL('..', import.meta.url).pathname});
  console.log(`Serving editor spike at ${url}  (Ctrl+C to stop)`);
  process.on('SIGINT', () => {
    close().then(() => process.exit(0));
  });
}
