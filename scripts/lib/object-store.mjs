import { createHash, createHmac } from 'node:crypto';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const hmac = (key, value) => createHmac('sha256', key).update(value).digest();
const encodeSegment = (value) =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/** AWS Signature Version 4, the scheme every S3-compatible store accepts. */
export function signRequest({
  method,
  url,
  headers = {},
  body = Buffer.alloc(0),
  accessKeyId,
  secretAccessKey,
  region,
  now = new Date(),
}) {
  const target = new URL(url);
  const timestamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = timestamp.slice(0, 8);
  const payloadHash = sha256(body);
  const signed = {
    ...Object.fromEntries(
      Object.entries(headers).map(([name, value]) => [name.toLowerCase(), String(value).trim()]),
    ),
    host: target.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': timestamp,
  };
  const names = Object.keys(signed).sort();
  const query = [...target.searchParams]
    .map(([name, value]) => `${encodeSegment(name)}=${encodeSegment(value)}`)
    .sort()
    .join('&');
  const canonical = [
    method,
    target.pathname,
    query,
    ...names.map((name) => `${name}:${signed[name]}`),
    '',
    names.join(';'),
    payloadHash,
  ].join('\n');
  const scope = `${day}/${region}/s3/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', timestamp, scope, sha256(canonical)].join('\n');
  const key = [day, region, 's3', 'aws4_request'].reduce(hmac, `AWS4${secretAccessKey}`);
  const { host: _host, ...sent } = signed;
  return {
    ...sent,
    authorization:
      `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, ` +
      `Signature=${createHmac('sha256', key).update(toSign).digest('hex')}`,
  };
}

export function createObjectStore({
  endpoint,
  bucket,
  accessKeyId,
  secretAccessKey,
  region = 'auto',
  fetchImpl = globalThis.fetch,
  timeoutMs = 600_000,
}) {
  const base = new URL(endpoint);
  const local = base.hostname === '127.0.0.1';
  if ((base.protocol !== 'https:' && !local) || base.username || base.search || base.hash) {
    throw new Error('The object store endpoint must be a plain https address');
  }
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket ?? '')) {
    throw new Error('The object store bucket name is not valid');
  }
  if (!accessKeyId || !secretAccessKey) {
    throw new Error('The object store access key and secret are both required');
  }
  const request = async (method, key, { headers = {}, body, query } = {}) => {
    const pathname = [bucket, ...(key ? key.split('/') : [])].map(encodeSegment).join('/');
    const url = `${base.origin}/${pathname}${query ? `?${new URLSearchParams(query)}` : ''}`;
    return fetchImpl(url, {
      method,
      headers: signRequest({
        method,
        url,
        headers,
        body,
        accessKeyId,
        secretAccessKey,
        region,
      }),
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
  };
  const refuse = async (response, method, key) => {
    await response.arrayBuffer().catch(() => undefined);
    throw new Error(`The object store answered ${response.status} to ${method} ${key}`);
  };
  return {
    async get(key) {
      const response = await request('GET', key);
      if (response.status === 404) return null;
      if (!response.ok) return refuse(response, 'GET', key);
      return {
        body: Buffer.from(await response.arrayBuffer()),
        etag: response.headers.get('etag'),
      };
    },
    /** Returns false when `condition` refused the write, so nothing changed. */
    async put(key, body, { contentType, cacheControl, condition }) {
      const response = await request('PUT', key, {
        body,
        headers: { 'content-type': contentType, 'cache-control': cacheControl, ...condition },
      });
      if (response.status === 412) return false;
      if (!response.ok) return refuse(response, 'PUT', key);
      await response.arrayBuffer();
      return true;
    },
    /**
     * Key and size of what is under a prefix. One answer holds a thousand at most; `complete` is
     * false unless the store says that this was everything.
     */
    async list(prefix) {
      const response = await request('GET', '', { query: { 'list-type': '2', prefix } });
      if (!response.ok) return refuse(response, 'LIST', prefix);
      const answer = await response.text();
      const objects = answer
        .split('<Contents>')
        .slice(1)
        .map((part) => ({
          key: /<Key>([^<]+)<\/Key>/.exec(part)?.[1],
          size: Number(/<Size>(\d+)<\/Size>/.exec(part)?.[1] ?? Number.NaN),
        }));
      const readable = objects.every(({ key, size }) => key && Number.isSafeInteger(size));
      return { objects, complete: readable && answer.includes('<IsTruncated>false</IsTruncated>') };
    },
    async delete(key) {
      const response = await request('DELETE', key);
      if (!response.ok && response.status !== 404) return refuse(response, 'DELETE', key);
      await response.arrayBuffer();
    },
  };
}
