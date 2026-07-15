import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_UI = resolve(SCRIPT_DIR, '..', 'ui');

export function createWalkthroughServer({ uiDir = DEFAULT_UI, changesetPath }) {
  const root = resolve(uiDir);
  return createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (pathname === '/changeset.json') {
        const data = await readFile(resolve(changesetPath));
        res.writeHead(200, { 'content-type': MIME['.json'] });
        res.end(data);
        return;
      }
      const rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
      const filePath = resolve(root, '.' + rel);
      if (filePath !== root && !filePath.startsWith(root + sep)) {
        res.writeHead(403);
        res.end('forbidden');
        return;
      }
      const data = await readFile(filePath);
      res.writeHead(200, { 'content-type': MIME[extname(filePath)] ?? 'application/octet-stream' });
      res.end(data);
    } catch (err) {
      const code = err && err.code === 'ENOENT' ? 404 : 500;
      res.writeHead(code);
      res.end(code === 404 ? 'not found' : 'server error');
    }
  });
}

export async function serve({ uiDir, changesetPath, port = 0, open = false } = {}) {
  const server = createWalkthroughServer({ uiDir, changesetPath });
  await new Promise((r) => server.listen(port, r));
  const url = `http://localhost:${server.address().port}/`;
  if (open) openBrowser(url);
  return { server, url, port: server.address().port };
}

function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
  import('node:child_process').then(({ spawn }) => {
    try {
      spawn(cmd, [url], { stdio: 'ignore', detached: true }).unref();
    } catch {
      /* best effort — the URL is printed regardless */
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--open') args.open = true;
    else if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[++i];
  }
  const { url } = await serve({
    uiDir: args.ui,
    changesetPath: args.changeset ?? 'changeset.json',
    port: args.port ? Number(args.port) : 4173,
    open: args.open ?? true,
  });
  console.log(`pr-walkthrough serving at ${url}  (Ctrl-C to stop)`);
}
