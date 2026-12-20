// Shared helpers for the fixture sites: HTML escaping, page shell, request
// bodies, cookies and the JSON record store. Dependency-free on purpose.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const PORT = Number(process.env.FIXTURE_PORT || 4180);

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const siteUrl = (host, p = '/') => `http://${host}:${PORT}${p}`;

const BASE_CSS = `
:root{color-scheme:light dark;--bg:#fff;--fg:#1d1f23;--muted:#5d6470;--line:#d9dce1;--accent:#1f5fbf;--err:#b3261e;--ok:#1e7d32}
@media (prefers-color-scheme:dark){:root{--bg:#16181c;--fg:#e6e8eb;--muted:#a3a9b3;--line:#343a42;--accent:#7fb0ff;--err:#ff8a80;--ok:#81c995}}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--fg)}
header{display:flex;gap:16px;align-items:center;padding:12px 24px;border-bottom:1px solid var(--line)}
header .brand{font-weight:700;font-size:18px;color:inherit;text-decoration:none}
main{max-width:920px;margin:0 auto;padding:24px}
a{color:var(--accent)}label{display:block;font-weight:600;margin-top:14px}
input,select,textarea{font:inherit;padding:7px 9px;border:1px solid var(--line);border-radius:6px;background:transparent;color:inherit;width:100%;max-width:480px}
input[type=checkbox],input[type=radio]{width:auto}
fieldset{border:1px solid var(--line);border-radius:8px;margin-top:14px}
.choice{display:flex;gap:8px;align-items:center;font-weight:400;margin-top:6px}
button,.button{font:inherit;padding:8px 16px;border-radius:6px;border:1px solid var(--accent);background:var(--accent);color:var(--bg);cursor:pointer;text-decoration:none;display:inline-block}
button.secondary,.button.secondary{background:transparent;color:var(--accent)}
.error-summary{border:2px solid var(--err);padding:12px;border-radius:8px;margin-bottom:16px}
.field-error{color:var(--err);font-weight:400;display:block}
.flash{border:1px solid var(--ok);padding:10px;border-radius:8px;margin-bottom:16px}
.card{border:1px solid var(--line);border-radius:8px;padding:14px;margin:10px 0}
.muted{color:var(--muted)}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid var(--line);padding:6px;text-align:left;vertical-align:top}
.steps{display:flex;gap:12px;list-style:none;padding:0}.steps li[aria-current]{font-weight:700;text-decoration:underline}
`;

export function page({ title, brand, brandHref = '/', nav = '', body, head = '', script = '' }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>${BASE_CSS}</style>${head}</head><body>
<header><a class="brand" href="${esc(brandHref)}">${esc(brand)}</a><nav>${nav}</nav></header>
<main>${body}</main>${script ? `<script>${script}</script>` : ''}</body></html>`;
}

export function send(res, status, html, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(html);
}

export function sendJson(res, status, value, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(JSON.stringify(value, null, 2));
}

export function redirect(res, location, headers = {}) {
  res.writeHead(303, { Location: location, 'Cache-Control': 'no-store', ...headers });
  res.end();
}

const MAX_BODY = 10 * 1024 * 1024;

export function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/** Parses urlencoded or multipart bodies into { fields: {name: string|string[]}, files: [] }. */
export async function readForm(req) {
  const body = await readBody(req);
  const type = req.headers['content-type'] || '';
  const fields = {};
  const files = [];
  const add = (k, v) => {
    if (k in fields) fields[k] = [].concat(fields[k], v);
    else fields[k] = v;
  };
  if (type.startsWith('multipart/form-data')) {
    const boundary = /boundary=(?:"([^"]+)"|([^;]+))/.exec(type);
    if (!boundary) return { fields, files };
    const delim = Buffer.from(`--${boundary[1] || boundary[2]}`);
    let start = body.indexOf(delim);
    while (start !== -1) {
      const next = body.indexOf(delim, start + delim.length);
      if (next === -1) break;
      const part = body.subarray(start + delim.length + 2, next - 2);
      const headerEnd = part.indexOf('\r\n\r\n');
      if (headerEnd !== -1) {
        const header = part.subarray(0, headerEnd).toString('utf8');
        const content = part.subarray(headerEnd + 4);
        const name = /name="([^"]*)"/.exec(header)?.[1];
        const filename = /filename="([^"]*)"/.exec(header)?.[1];
        const ctype = /content-type:\s*([^\r\n]+)/i.exec(header)?.[1] || 'application/octet-stream';
        if (name && filename !== undefined) {
          if (filename)
            files.push({
              field: name,
              filename: path.basename(filename),
              type: ctype,
              data: content,
            });
        } else if (name) add(name, content.toString('utf8'));
      }
      start = next;
    }
  } else {
    for (const [k, v] of new URLSearchParams(body.toString('utf8'))) add(k, v);
  }
  return { fields, files };
}

export function one(fields, key) {
  const v = fields[key];
  return (Array.isArray(v) ? v[0] : (v ?? '')).trim();
}

export function many(fields, key) {
  const v = fields[key];
  return v === undefined
    ? []
    : []
        .concat(v)
        .map((s) => s.trim())
        .filter(Boolean);
}

export function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export const randomId = (bytes = 6) => crypto.randomBytes(bytes).toString('hex');

// ---------------------------------------------------------------------------
// Record store: one JSON file in the data directory, written atomically.

const EMPTY = () => ({
  counters: {},
  applications: [],
  crmContacts: [],
  permits: [],
  uploads: [],
  orders: [],
  newsletter: [],
  events: [],
});

export class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'records.json');
    this.uploadDir = path.join(dir, 'uploads');
    fs.mkdirSync(this.uploadDir, { recursive: true });
    this.data = fs.existsSync(this.file)
      ? { ...EMPTY(), ...JSON.parse(fs.readFileSync(this.file, 'utf8')) }
      : EMPTY();
  }

  save() {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  nextRef(prefix) {
    const n = (this.data.counters[prefix] || 0) + 1;
    this.data.counters[prefix] = n;
    return `${prefix}-${String(n).padStart(4, '0')}`;
  }

  /** Stores an uploaded file and returns its metadata (no bytes). */
  keepFile(file) {
    const sha256 = crypto.createHash('sha256').update(file.data).digest('hex');
    const stored = `${sha256.slice(0, 16)}-${file.filename.replace(/[^\w.-]/g, '_')}`;
    fs.writeFileSync(path.join(this.uploadDir, stored), file.data);
    return { filename: file.filename, type: file.type, size: file.data.length, sha256, stored };
  }

  event(site, kind, detail = {}) {
    this.data.events.push({ at: new Date().toISOString(), site, kind, ...detail });
    this.save();
  }

  reset() {
    this.data = EMPTY();
    fs.rmSync(this.uploadDir, { recursive: true, force: true });
    fs.mkdirSync(this.uploadDir, { recursive: true });
    this.save();
  }
}
