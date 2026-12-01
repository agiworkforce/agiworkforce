import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const sandboxRoot = new URL('../../../../infrastructure/sandbox/', import.meta.url);

const FRAME_ANCESTORS = /(^|;\s*)frame-ancestors([^;]*)/;

/**
 * The deployed headers name only production parents (817b446420). This fixture stands in for a
 * sandbox served on a local hostname, which the renderer page accepts a local app as parent of,
 * so the one local origin the browser tests run the app on joins frame-ancestors and nothing else
 * changes.
 */
export function withLocalParent(policy, parentOrigin) {
  const origin = new URL(parentOrigin).origin;
  if (!['localhost', '127.0.0.1'].includes(new URL(origin).hostname)) {
    throw new Error('The renderer fixture only admits a loopback parent.');
  }
  if (!FRAME_ANCESTORS.test(policy))
    throw new Error('The sandbox policy must name frame-ancestors.');
  return policy.replace(
    FRAME_ANCESTORS,
    (_match, lead, sources) => `${lead}frame-ancestors${sources} ${origin}`,
  );
}

export function createRendererSandboxServer({
  parentOrigin = process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:3000',
} = {}) {
  const config = JSON.parse(readFileSync(new URL('vercel.json', sandboxRoot), 'utf8'));
  const rule = config.headers.find((entry) => entry.source === '/(.*)');
  if (!rule) throw new Error('The sandbox deployment headers are required.');
  const headers = Object.fromEntries(
    rule.headers.map(({ key, value }) => [
      key,
      key.toLowerCase() === 'content-security-policy'
        ? withLocalParent(value, parentOrigin)
        : value,
    ]),
  );
  const source = readFileSync(new URL('index.html', sandboxRoot));

  return createServer((request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { ...headers, Allow: 'GET, HEAD' });
      response.end();
      return;
    }
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (pathname !== '/' && pathname !== '/index.html') {
      response.writeHead(404, headers);
      response.end('Not found');
      return;
    }
    response.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' });
    response.end(request.method === 'HEAD' ? undefined : source);
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const port = Number(process.argv[2] ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('A valid loopback sandbox port is required.');
  }
  createRendererSandboxServer().listen(port, 'localhost', () => {
    process.stdout.write(`Renderer sandbox fixture listening on localhost:${port}.\n`);
  });
}
