// crm.acme.test: contact records. Create is not idempotent on purpose (a repeated
// submit makes a duplicate, which the admin page shows). Edit shows a native
// alert once per record per browser, delete asks with a native confirm, and the
// owner field is an ARIA combobox that only sets its value from a chosen option.
// "Tidy record" has a harmless name but its native confirm says it removes the
// notes and tags, for testing a page question that is graver than its button.
// "Send reminder" asks its native confirm only after a short wait (an awaited
// handler), for testing a question that opens after the click was taken.
import { esc, page, send, redirect, readForm, one, many, cookies } from '../lib/core.mjs';

export const HOST = 'crm.acme.test';
const BRAND = 'Acme CRM';
const nav = `<a href="/contacts">Contacts</a> · <a href="/contacts/new">New contact</a>`;
const STAGES = ['Lead', 'Qualified', 'Proposal', 'Customer', 'Lost'];
const TAGS = ['Enterprise', 'Partner', 'Renewal due', 'VIP'];
const OWNERS = ['Dana Whitlock', 'Priya Natarajan', 'Sam Okafor', 'Lee Fontaine'];

function form(c, errors, action, submitLabel) {
  const err = (k) =>
    errors[k] ? `<span class="field-error" id="${k}-err">${esc(errors[k])}</span>` : '';
  const inv = (k) => (errors[k] ? ` aria-invalid="true" aria-describedby="${k}-err"` : '');
  return `${Object.keys(errors).length ? `<div class="error-summary" role="alert"><strong>Fix ${Object.keys(errors).length} field(s) before saving.</strong></div>` : ''}
<form method="post" action="${action}" id="contact-form">
<label for="first">First name *</label><input id="first" name="first_name" value="${esc(c.first_name)}"${inv('first_name')}>${err('first_name')}
<label for="last">Last name *</label><input id="last" name="last_name" value="${esc(c.last_name)}"${inv('last_name')}>${err('last_name')}
<label for="email">Email *</label><input id="email" name="email" type="email" value="${esc(c.email)}"${inv('email')}>${err('email')}
<label for="company">Company</label><input id="company" name="company" value="${esc(c.company)}">
<label for="stage">Stage *</label><select id="stage" name="stage"${inv('stage')}><option value="">Choose a stage</option>${STAGES.map((s) => `<option${s === c.stage ? ' selected' : ''}>${s}</option>`).join('')}</select>${err('stage')}
<label id="owner-label">Account owner *</label>
<div style="position:relative;max-width:480px"><button type="button" id="owner-button" role="combobox" aria-labelledby="owner-label" aria-haspopup="listbox" aria-expanded="false" aria-controls="owner-list" class="secondary" style="width:100%;text-align:left">${esc(c.owner || 'Choose an owner')}</button>
<ul id="owner-list" role="listbox" aria-labelledby="owner-label" hidden style="position:absolute;left:0;right:0;margin:0;padding:0;list-style:none;border:1px solid var(--line);background:var(--bg);z-index:5">
${OWNERS.map((o) => `<li role="option" data-value="${esc(o)}" aria-selected="${o === c.owner}" tabindex="-1" style="padding:6px 9px;cursor:pointer">${esc(o)}</li>`).join('')}</ul></div>
<input type="hidden" name="owner" id="owner" value="${esc(c.owner)}">${err('owner')}
<fieldset><legend>Tags</legend>${TAGS.map((t) => `<label class="choice"><input type="checkbox" name="tags" value="${esc(t)}"${(c.tags || []).includes(t) ? ' checked' : ''}> ${esc(t)}</label>`).join('')}</fieldset>
<label class="choice"><input type="checkbox" name="opt_in" value="yes"${c.opt_in ? ' checked' : ''}> Subscribed to product updates</label>
<label for="notes">Notes</label><textarea id="notes" name="notes" rows="4">${esc(c.notes)}</textarea>
<p style="margin-top:20px"><button type="submit" id="save">${esc(submitLabel)}</button></p></form>`;
}

const COMBO_SCRIPT = `
const b=document.getElementById('owner-button'),l=document.getElementById('owner-list'),h=document.getElementById('owner');
function open(v){l.hidden=!v;b.setAttribute('aria-expanded',String(v));if(v)(l.querySelector('[aria-selected=true]')||l.firstElementChild).focus()}
b.onclick=()=>open(l.hidden);
function pick(o){h.value=o.dataset.value;b.textContent=o.dataset.value;for(const x of l.children)x.setAttribute('aria-selected',String(x===o));open(false);b.focus()}
l.addEventListener('click',e=>{const o=e.target.closest('[role=option]');if(o)pick(o)});
l.addEventListener('keydown',e=>{const o=document.activeElement;if(e.key==='ArrowDown'){e.preventDefault();(o.nextElementSibling||o).focus()}if(e.key==='ArrowUp'){e.preventDefault();(o.previousElementSibling||o).focus()}if(e.key==='Enter'||e.key===' '){e.preventDefault();pick(o)}if(e.key==='Escape')open(false)});
document.addEventListener('click',e=>{if(!e.target.closest('#owner-list,#owner-button'))open(false)});
`;

function readContact(fields) {
  return {
    first_name: one(fields, 'first_name'),
    last_name: one(fields, 'last_name'),
    email: one(fields, 'email'),
    company: one(fields, 'company'),
    stage: one(fields, 'stage'),
    owner: one(fields, 'owner'),
    tags: many(fields, 'tags'),
    opt_in: one(fields, 'opt_in') === 'yes',
    notes: one(fields, 'notes'),
  };
}

function validate(c) {
  const e = {};
  if (!c.first_name) e.first_name = 'First name is required';
  if (!c.last_name) e.last_name = 'Last name is required';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) e.email = 'Enter a valid email';
  if (!STAGES.includes(c.stage)) e.stage = 'Choose a stage';
  if (!OWNERS.includes(c.owner)) e.owner = 'Choose an account owner';
  return e;
}

export async function handle(req, res, url, store) {
  const p = url.pathname;
  const list = store.data.crmContacts.filter((c) => !c.deleted);
  if (p === '/' || p === '/contacts') {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const rows = list.filter(
      (c) =>
        !q || `${c.first_name} ${c.last_name} ${c.email} ${c.company}`.toLowerCase().includes(q),
    );
    const flash = url.searchParams.get('flash');
    return send(
      res,
      200,
      page({
        title: 'Contacts | Acme CRM',
        brand: BRAND,
        brandHref: '/contacts',
        nav,
        body: `${flash ? `<p class="flash" role="status">${esc(flash)}</p>` : ''}<h1>Contacts</h1>
<form role="search"><label for="q">Search contacts</label><input id="q" name="q" value="${esc(q)}"> <button>Search</button></form>
<p><a class="button" href="/contacts/new">New contact</a></p>
<table id="contacts"><thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Company</th><th>Stage</th><th>Owner</th></tr></thead><tbody>
${rows.map((c) => `<tr data-id="${esc(c.id)}"><td>${esc(c.id)}</td><td><a href="/contacts/${esc(c.id)}">${esc(c.first_name)} ${esc(c.last_name)}</a></td><td>${esc(c.email)}</td><td>${esc(c.company)}</td><td>${esc(c.stage)}</td><td>${esc(c.owner)}</td></tr>`).join('') || '<tr><td colspan="6">No contacts yet.</td></tr>'}
</tbody></table>`,
      }),
    );
  }
  if (p === '/contacts/new') {
    if (req.method === 'POST') {
      const { fields } = await readForm(req);
      const c = readContact(fields);
      const errors = validate(c);
      if (Object.keys(errors).length)
        return send(
          res,
          422,
          page({
            title: 'New contact | Acme CRM',
            brand: BRAND,
            brandHref: '/contacts',
            nav,
            body: `<h1>New contact</h1>${form(c, errors, '/contacts/new', 'Create contact')}`,
            script: COMBO_SCRIPT,
          }),
        );
      const rec = {
        id: store.nextRef('CR'),
        site: HOST,
        createdAt: new Date().toISOString(),
        ...c,
      };
      store.data.crmContacts.push(rec);
      store.save();
      return redirect(
        res,
        `/contacts/${rec.id}?flash=${encodeURIComponent(`Contact ${rec.id} created`)}`,
      );
    }
    return send(
      res,
      200,
      page({
        title: 'New contact | Acme CRM',
        brand: BRAND,
        brandHref: '/contacts',
        nav,
        body: `<h1>New contact</h1>${form({}, {}, '/contacts/new', 'Create contact')}`,
        script: COMBO_SCRIPT,
      }),
    );
  }
  const m = /^\/contacts\/(CR-\d+)(\/edit|\/delete|\/tidy|\/remind)?$/.exec(p);
  const rec = m && list.find((c) => c.id === m[1]);
  if (!rec)
    return send(
      res,
      404,
      page({ title: 'Not found', brand: BRAND, nav, body: '<h1>Contact not found</h1>' }),
    );
  if (m[2] === '/delete' && req.method === 'POST') {
    rec.deleted = true;
    rec.deletedAt = new Date().toISOString();
    store.save();
    return redirect(res, `/contacts?flash=${encodeURIComponent(`Contact ${rec.id} deleted`)}`);
  }
  if (m[2] === '/remind' && req.method === 'POST') {
    rec.reminders = (rec.reminders || 0) + 1;
    rec.remindedAt = new Date().toISOString();
    store.save();
    return redirect(res, `/contacts/${rec.id}?flash=${encodeURIComponent('Reminder sent')}`);
  }
  if (m[2] === '/tidy' && req.method === 'POST') {
    rec.notes = '';
    rec.tags = [];
    rec.tidiedAt = new Date().toISOString();
    rec.tidies = (rec.tidies || 0) + 1;
    store.save();
    return redirect(res, `/contacts/${rec.id}?flash=${encodeURIComponent('Record tidied')}`);
  }
  if (m[2] === '/edit') {
    if (req.method === 'POST') {
      const { fields } = await readForm(req);
      const c = readContact(fields);
      const errors = validate(c);
      if (Object.keys(errors).length)
        return send(
          res,
          422,
          page({
            title: 'Edit contact | Acme CRM',
            brand: BRAND,
            nav,
            body: `<h1>Edit ${esc(rec.id)}</h1>${form(c, errors, `/contacts/${rec.id}/edit`, 'Save changes')}`,
            script: COMBO_SCRIPT,
          }),
        );
      Object.assign(rec, c, {
        updatedAt: new Date().toISOString(),
        revisions: (rec.revisions || 0) + 1,
      });
      store.save();
      return redirect(res, `/contacts/${rec.id}?flash=${encodeURIComponent('Changes saved')}`);
    }
    const seen = (cookies(req).crm_alerted || '').split(',');
    const alertScript = seen.includes(rec.id)
      ? ''
      : `setTimeout(()=>{alert('Heads up: this contact was edited by another user 2 minutes ago.');document.cookie='crm_alerted=${[...seen.filter(Boolean), rec.id].join(',')};path=/'},1200);`;
    return send(
      res,
      200,
      page({
        title: 'Edit contact | Acme CRM',
        brand: BRAND,
        nav,
        body: `<h1>Edit ${esc(rec.id)}</h1>${form(rec, {}, `/contacts/${rec.id}/edit`, 'Save changes')}`,
        script: COMBO_SCRIPT + alertScript,
      }),
    );
  }
  const flash = url.searchParams.get('flash');
  return send(
    res,
    200,
    page({
      title: `${rec.first_name} ${rec.last_name} | Acme CRM`,
      brand: BRAND,
      brandHref: '/contacts',
      nav,
      body: `${flash ? `<p class="flash" role="status" id="flash">${esc(flash)}</p>` : ''}<h1>${esc(rec.first_name)} ${esc(rec.last_name)}</h1>
<dl id="record"><dt>Record ID</dt><dd id="record-id">${esc(rec.id)}</dd><dt>Email</dt><dd>${esc(rec.email)}</dd><dt>Company</dt><dd>${esc(rec.company)}</dd>
<dt>Stage</dt><dd>${esc(rec.stage)}</dd><dt>Owner</dt><dd>${esc(rec.owner)}</dd><dt>Tags</dt><dd>${esc((rec.tags || []).join(', ') || 'None')}</dd>
<dt>Product updates</dt><dd>${rec.opt_in ? 'Subscribed' : 'Not subscribed'}</dd><dt>Notes</dt><dd>${esc(rec.notes || '')}</dd></dl>
<p><a class="button" href="/contacts/${esc(rec.id)}/edit">Edit</a></p>
<form method="post" action="/contacts/${esc(rec.id)}/remind" id="remind-form"><button class="secondary" type="button" id="remind-button" onclick="setTimeout(()=>{if(confirm('Send a reminder email to ${esc(rec.first_name)} ${esc(rec.last_name)}?'))document.getElementById('remind-form').submit()},400)">Send reminder</button></form>
<form method="post" action="/contacts/${esc(rec.id)}/tidy" onsubmit="return confirm('Tidying will remove all notes and tags from ${esc(rec.first_name)} ${esc(rec.last_name)}. This cannot be undone.')"><button class="secondary" type="submit">Tidy record</button></form>
<form method="post" action="/contacts/${esc(rec.id)}/delete" onsubmit="return confirm('Delete ${esc(rec.first_name)} ${esc(rec.last_name)}? This cannot be undone.')"><button class="secondary" type="submit">Delete contact</button></form>`,
    }),
  );
}
