// admin.fixtures.test: every stored record, a reset and a session-expiry control.
// /__admin/records.json on any fixture host returns the same data as JSON.
import { esc, page, send, sendJson, redirect, siteUrl } from '../lib/core.mjs';
import { expireAllSessions } from './careers.mjs';

export const HOST = 'admin.fixtures.test';

const SITES = [
  ['careers.northwind.test', '/jobs', 'Job board and three-step application'],
  ['crm.acme.test', '/contacts', 'Contact records: create, edit, delete'],
  ['shop-a.test', '/products', 'Store A: hover menu, cart, place order'],
  ['shop-b.test', '/products', 'Store B: same products, other prices'],
  ['forms.permit-office.test', '/parking-permit', 'Permit form in a cross-origin iframe'],
  ['files.test', '/upload', 'Uploads'],
  ['files.test', '/downloads', 'Downloads'],
  ['practice.fixtures.test', '/', 'Long page, new tabs, slow result, quick batches, long text'],
];

function table(title, rows) {
  if (!rows.length) return `<h2>${esc(title)}</h2><p class="muted">None</p>`;
  return `<h2>${esc(title)} (${rows.length})</h2><table><tbody>${rows
    .map(
      (r) =>
        `<tr><td><pre style="white-space:pre-wrap;margin:0">${esc(JSON.stringify(r, null, 2))}</pre></td></tr>`,
    )
    .join('')}</tbody></table>`;
}

export async function handle(req, res, url, store) {
  if (url.pathname === '/__admin/records.json') return sendJson(res, 200, store.data);
  if (url.pathname === '/__admin/reset' && req.method === 'POST') {
    store.reset();
    expireAllSessions();
    return redirect(res, '/?flash=reset');
  }
  if (url.pathname === '/__admin/expire-sessions' && req.method === 'POST') {
    const n = expireAllSessions();
    return redirect(res, `/?flash=${n}-sessions-expired`);
  }
  const d = store.data;
  const flash = url.searchParams.get('flash');
  const body = `${flash ? `<p class="flash" role="status">${esc(flash)}</p>` : ''}<h1>Fixture sites</h1>
<table><tbody>${SITES.map(([h, p, what]) => `<tr><td><a href="${siteUrl(h, p)}">${esc(siteUrl(h, p))}</a></td><td>${esc(what)}</td></tr>`).join('')}</tbody></table>
<p class="muted">Data directory: ${esc(store.dir)}</p>
<form method="post" action="/__admin/reset" style="display:inline"><button type="submit">Reset all records</button></form>
<form method="post" action="/__admin/expire-sessions" style="display:inline"><button type="submit" class="secondary">Expire application sessions</button></form>
<p><a href="/__admin/records.json">records.json</a></p>
${table('Job applications', d.applications)}${table('CRM contacts', d.crmContacts)}${table('Permit applications', d.permits)}
${table('Uploads', d.uploads)}${table('Orders', d.orders)}${table('Newsletter sign-ups', d.newsletter)}${table('Events', d.events.slice(-50))}`;
  return send(res, 200, page({ title: 'Fixture admin', brand: 'Fixture admin', body }));
}
