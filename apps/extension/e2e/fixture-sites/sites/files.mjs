// files.test: uploads (single and multiple, with type and size checks) and
// downloads: a CSV link with the download attribute, a PDF served as an
// attachment, a plain link to a CSV address, and an export that appears late.
import fs from 'node:fs';
import { esc, page, send, redirect, readForm } from '../lib/core.mjs';
import { textPdf } from '../lib/pdf.mjs';

export const HOST = 'files.test';
const BRAND = 'Files Test Portal';
const nav = `<a href="/upload">Upload</a> · <a href="/downloads">Downloads</a>`;

const CSV = `region,quarter,units,revenue_usd
North,Q1,1200,48000
North,Q2,1350,54000
South,Q1,900,36000
South,Q2,1010,40400
`;

export function resumePdf(resumeMarkdownPath) {
  const lines = fs.readFileSync(resumeMarkdownPath, 'utf8').split('\n');
  return textPdf(lines, { title: 'Robin Example resume (synthetic)' });
}

export async function handle(req, res, url, store, ctx) {
  const p = url.pathname;
  if (p === '/' || p === '/upload') {
    if (req.method === 'POST') {
      const { files } = await readForm(req);
      const errors = [];
      const kept = [];
      for (const f of files) {
        if (!/\.(pdf|csv|txt|md|png|jpe?g)$/i.test(f.filename))
          errors.push(`${f.filename}: this file type is not allowed`);
        else if (f.data.length === 0) errors.push(`${f.filename}: the file is empty`);
        else if (f.data.length > 5 * 1024 * 1024) errors.push(`${f.filename}: larger than 5 MB`);
        else kept.push(store.keepFile(f));
      }
      if (!files.length) errors.push('Choose at least one file');
      if (kept.length) {
        store.data.uploads.push({
          reference: store.nextRef('UP'),
          site: HOST,
          at: new Date().toISOString(),
          files: kept,
        });
        store.save();
      }
      const status = errors.length
        ? `<div class="error-summary" role="alert">${errors.map(esc).join('<br>')}</div>`
        : '';
      const ok = kept.length
        ? `<p class="flash" role="status" id="upload-result">Uploaded ${kept.map((k) => `${esc(k.filename)} (${k.size} bytes)`).join(', ')}</p>`
        : '';
      return send(res, errors.length && !kept.length ? 422 : 200, uploadPage(status + ok, store));
    }
    return send(res, 200, uploadPage('', store));
  }
  if (p === '/downloads') {
    const body = `<h1>Downloads</h1><ul>
<li><a id="csv-download" href="/files/quarterly-sales.csv" download>Quarterly sales (CSV)</a></li>
<li><a id="pdf-download" href="/files/invoice-1042.pdf">Invoice 1042 (PDF)</a></li>
<li><a id="csv-plain" href="/data/regions.csv">Regions data (opens the CSV address)</a></li>
<li><a id="resume-download" href="/files/resume-robin-example.pdf">Synthetic resume for tests (PDF)</a></li></ul>
<h2>Export</h2><p><button type="button" id="make-export">Generate export</button></p><p id="export-status" aria-live="polite"></p>`;
    const script = `document.getElementById('make-export').onclick=()=>{const s=document.getElementById('export-status');s.textContent='Preparing your export…';setTimeout(()=>{s.innerHTML='Ready: <a id="export-link" href="/files/export-2026.csv" download>Download export-2026.csv</a>'},2000)}`;
    return send(
      res,
      200,
      page({ title: 'Downloads | Files Test Portal', brand: BRAND, nav, body, script }),
    );
  }
  if (
    p === '/files/quarterly-sales.csv' ||
    p === '/files/export-2026.csv' ||
    p === '/data/regions.csv'
  ) {
    const name = p.split('/').pop();
    store.event(HOST, 'download', { file: name });
    const headers = { 'Content-Type': 'text/csv; charset=utf-8' };
    if (p.startsWith('/files/')) headers['Content-Disposition'] = `attachment; filename="${name}"`;
    res.writeHead(200, headers);
    return res.end(CSV);
  }
  if (p === '/files/invoice-1042.pdf') {
    store.event(HOST, 'download', { file: 'invoice-1042.pdf' });
    const pdf = textPdf(
      [
        'Invoice 1042',
        'Bill to: Example Customer',
        'Item: Fixture subscription',
        'Total: $42.00 (test document)',
      ],
      { title: 'Invoice 1042' },
    );
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="invoice-1042.pdf"',
    });
    return res.end(pdf);
  }
  if (p === '/files/resume-robin-example.pdf') {
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="resume-robin-example.pdf"',
    });
    return res.end(resumePdf(ctx.resumePath));
  }
  return redirect(res, '/upload');
}

function uploadPage(status, store) {
  const recent = store.data.uploads.slice(-5).reverse();
  return page({
    title: 'Upload | Files Test Portal',
    brand: BRAND,
    nav,
    body: `<h1>Upload files</h1>${status}
<form method="post" action="/upload" enctype="multipart/form-data" id="upload-form">
<label for="files">Files (PDF, CSV, text or image, up to 5 MB each)</label><input id="files" name="files" type="file" multiple>
<p><button type="submit" id="upload-button">Upload</button></p></form>
<h2>Recent uploads</h2><ul id="recent">${recent.map((u) => `<li>${esc(u.reference)}: ${u.files.map((f) => esc(f.filename)).join(', ')}</li>`).join('') || '<li>None yet</li>'}</ul>`,
  });
}
