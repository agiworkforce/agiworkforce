import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

import { signRequest } from '../../lib/object-store.mjs';

export const STORE_BUCKET = 'downloads';
export const STORE_CREDENTIALS = { accessKeyId: 'fixture-id', secretAccessKey: 'fixture-secret' };

/** An S3 stand-in that checks every signature and honours the conditional writes. */
export async function startObjectServer(t) {
  const objects = new Map();
  const writes = [];
  const hooks = { beforePut: () => undefined };
  const server = createServer((request, response) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      const body = Buffer.concat(chunks);
      const url = new URL(request.url, `http://${request.headers.host}`);
      const names = /SignedHeaders=([^,]+)/.exec(request.headers.authorization ?? '')?.[1];
      const headers = Object.fromEntries(
        (names ?? '')
          .split(';')
          .filter((name) => name && name !== 'host' && !name.startsWith('x-amz-'))
          .map((name) => [name, request.headers[name]]),
      );
      const stamp = request.headers['x-amz-date'] ?? '';
      const expected = signRequest({
        method: request.method,
        url,
        headers,
        body,
        ...STORE_CREDENTIALS,
        region: 'auto',
        now: new Date(
          stamp.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'),
        ),
      });
      const answer = (status, content = '', extra = {}) => {
        response.writeHead(status, extra);
        response.end(content);
      };
      if (request.headers.authorization !== expected.authorization) return answer(403);
      if (!url.pathname.startsWith(`/${STORE_BUCKET}/`)) return answer(404);
      const key = decodeURIComponent(url.pathname).replace(`/${STORE_BUCKET}/`, '');
      const existing = objects.get(key);
      if (request.method === 'GET') {
        return existing ? answer(200, existing.body, { etag: existing.etag }) : answer(404);
      }
      if (request.method === 'DELETE') {
        objects.delete(key);
        writes.push(`DELETE ${key}`);
        return answer(204);
      }
      const forced = hooks.beforePut(key, objects);
      if (forced) return answer(forced);
      const now = objects.get(key);
      if (request.headers['if-none-match'] === '*' && now) return answer(412);
      if (request.headers['if-match'] && request.headers['if-match'] !== now?.etag) {
        return answer(412);
      }
      objects.set(key, {
        body,
        etag: `"${createHash('sha256').update(body).digest('hex')}"`,
        headers: request.headers,
      });
      writes.push(`PUT ${key}`);
      return answer(200);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return { objects, writes, hooks, endpoint: `http://127.0.0.1:${server.address().port}` };
}
