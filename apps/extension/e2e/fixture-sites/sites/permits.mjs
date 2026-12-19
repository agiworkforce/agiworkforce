// forms.permit-office.test: a city permit page with a cookie banner that embeds
// the application form from a second origin, embed.permit-office.test, in an
// iframe. /visitor-permit embeds the same form from another site,
// permits-partner.test, which Chrome runs out of process; a cross-site frame gets
// no first-party cookie, so that host keeps its draft by a `sid` in the address. The form (date, radio, select, checkboxes, file) has client-side
// required checks, a review step and a confirmation reference inside the frame.
import {
  esc,
  page,
  send,
  redirect,
  readForm,
  one,
  many,
  cookies,
  randomId,
  siteUrl,
} from '../lib/core.mjs';

const PARTNER_HOST = 'permits-partner.test';
export const HOSTS = ['forms.permit-office.test', 'embed.permit-office.test', PARTNER_HOST];
const BRAND = 'City of Riverton Permit Office';
const drafts = new Map();

function outer(url, req) {
  const consent = cookies(req).po_consent;
  const banner = consent
    ? ''
    : `<div id="cookie-banner" role="region" aria-label="Cookie choices" class="card" style="position:fixed;bottom:0;left:0;right:0;margin:0;background:var(--bg);z-index:20">
<p>We use essential cookies to run this service and optional analytics cookies to improve it.</p>
<p><button type="button" id="accept-all">Accept all cookies</button> <button type="button" id="reject-optional" class="secondary">Reject optional cookies</button></p></div>`;
  const script = consent
    ? ''
    : `for(const [id,v] of [['accept-all','all'],['reject-optional','essential']])document.getElementById(id).onclick=()=>{document.cookie='po_consent='+v+';path=/;max-age=86400';document.getElementById('cookie-banner').remove()}`;
  if (url.pathname === '/visitor-permit') {
    return page({
      title: 'Apply for a visitor parking permit | Riverton',
      brand: BRAND,
      body: `<p><a href="/">← Permits</a></p><h1>Apply for a visitor parking permit</h1>
<p>Our partner service handles visitor permits. Complete the form below.</p>
<iframe id="partner-frame" title="Visitor permit application form" src="${siteUrl(PARTNER_HOST, `/parking-permit/start?sid=${randomId(10)}`)}" style="width:100%;height:1100px;border:1px solid var(--line);border-radius:8px"></iframe>${banner}`,
      script,
    });
  }
  if (url.pathname === '/parking-permit') {
    return page({
      title: 'Apply for a residential parking permit | Riverton',
      brand: BRAND,
      body: `<p><a href="/">← Permits</a></p><h1>Apply for a residential parking permit</h1>
<p>Complete the form below. It takes about 5 minutes. You will need your vehicle registration plate and proof of address.</p>
<iframe id="permit-frame" title="Parking permit application form" src="${siteUrl('embed.permit-office.test', '/parking-permit/start')}" style="width:100%;height:1100px;border:1px solid var(--line);border-radius:8px"></iframe>${banner}`,
      script,
    });
  }
  return page({
    title: 'Permits | Riverton',
    brand: BRAND,
    body: `<h1>Permits and licences</h1><ul><li><a href="/parking-permit">Residential parking permit</a></li><li><a href="/parking-permit">Visitor parking permit</a> <span class="muted">(same form)</span></li></ul>${banner}`,
    script,
  });
}

function formPage(d, errors, q = '') {
  const err = (k) => (errors[k] ? `<span class="field-error">${esc(errors[k])}</span>` : '');
  return page({
    title: 'Permit form',
    brand: 'Permit application',
    body: `${Object.keys(errors).length ? `<div class="error-summary" role="alert">Please correct the highlighted fields.</div>` : ''}
<form method="post" action="/parking-permit/start${q}" enctype="multipart/form-data" id="permit-form">
<label for="name">Full name *</label><input id="name" name="name" required value="${esc(d.name)}">${err('name')}
<label for="addr">Street address in Riverton *</label><input id="addr" name="address" required value="${esc(d.address)}">${err('address')}
<label for="plate">Vehicle registration plate *</label><input id="plate" name="plate" required pattern="[A-Za-z0-9 -]{2,10}" value="${esc(d.plate)}">${err('plate')}
<fieldset><legend>Vehicle type *</legend>${['Car', 'Motorcycle', 'Van'].map((v) => `<label class="choice"><input type="radio" name="vehicle" value="${v}" required${d.vehicle === v ? ' checked' : ''}> ${v}</label>`).join('')}${err('vehicle')}</fieldset>
<label for="duration">Permit length *</label><select id="duration" name="duration" required><option value="">Choose</option>${['3 months ($15)', '6 months ($28)', '12 months ($50)'].map((o) => `<option${o === d.duration ? ' selected' : ''}>${o}</option>`).join('')}</select>${err('duration')}
<label for="start">Start date *</label><input id="start" name="start" type="date" required value="${esc(d.start)}">${err('start')}
<label for="proof">Proof of address (PDF or image) *</label><input id="proof" name="proof" type="file" accept=".pdf,.png,.jpg,.jpeg"${d.proof ? '' : ' required'}>${d.proof ? `<span class="muted">Attached: ${esc(d.proof.filename)}</span>` : ''}${err('proof')}
<fieldset><legend>Declarations *</legend>
<label class="choice"><input type="checkbox" name="decl" value="resident" required${many(d, 'decl').includes('resident') ? ' checked' : ''}> I live at the address above</label>
<label class="choice"><input type="checkbox" name="decl" value="accurate" required${many(d, 'decl').includes('accurate') ? ' checked' : ''}> The information I have given is accurate</label>${err('decl')}</fieldset>
<p style="margin-top:20px"><button type="submit">Continue to review</button></p></form>`,
  });
}

export async function handle(req, res, url, store) {
  if (url.hostname === 'forms.permit-office.test') return send(res, 200, outer(url, req));
  // embed.permit-office.test or permits-partner.test (the iframe origins)
  const partner = url.hostname === PARTNER_HOST;
  const given = url.searchParams.get('sid');
  let sid = partner && given && /^[A-Za-z0-9]{6,32}$/.test(given) ? given : cookies(req).po_sid;
  if (!sid || (!partner && !drafts.has(sid))) {
    sid = randomId(10);
    if (!partner) res.setHeader('Set-Cookie', `po_sid=${sid}; Path=/; HttpOnly; SameSite=Lax`);
  }
  if (!drafts.has(sid)) drafts.set(sid, {});
  const q = partner ? `?sid=${sid}` : '';
  const d = drafts.get(sid);
  const p = url.pathname;
  if (p === '/parking-permit/start') {
    if (req.method === 'POST') {
      const { fields, files } = await readForm(req);
      for (const k of ['name', 'address', 'plate', 'vehicle', 'duration', 'start'])
        d[k] = one(fields, k);
      d.decl = many(fields, 'decl');
      const f = files.find((x) => x.field === 'proof');
      if (f && f.data.length) d.proof = store.keepFile(f);
      const e = {};
      if (!d.name) e.name = 'Enter your full name';
      if (!d.address) e.address = 'Enter your address';
      if (!/^[A-Za-z0-9 -]{2,10}$/.test(d.plate || ''))
        e.plate = 'Enter a plate of 2 to 10 letters or numbers';
      if (!d.vehicle) e.vehicle = 'Choose a vehicle type';
      if (!d.duration) e.duration = 'Choose a permit length';
      if (!d.start || Number.isNaN(Date.parse(d.start))) e.start = 'Enter a start date';
      if (!d.proof) e.proof = 'Attach proof of address';
      if (d.decl.length < 2) e.decl = 'Tick both declarations';
      if (Object.keys(e).length) return send(res, 422, formPage(d, e, q));
      return redirect(res, `/parking-permit/review${q}`);
    }
    return send(res, 200, formPage(d, {}, q));
  }
  if (p === '/parking-permit/review') {
    if (!d.name) return redirect(res, `/parking-permit/start${q}`);
    return send(
      res,
      200,
      page({
        title: 'Review',
        brand: 'Permit application',
        body: `<h1>Check your answers</h1><table id="review">${[
          ['Name', d.name],
          ['Address', d.address],
          ['Plate', d.plate],
          ['Vehicle', d.vehicle],
          ['Permit length', d.duration],
          ['Start date', d.start],
          ['Proof of address', d.proof?.filename],
        ]
          .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`)
          .join('')}</table>
<p><a href="/parking-permit/start${q}">Change answers</a></p>
<form method="post" action="/parking-permit/submit${q}"><button type="submit" id="submit-permit">Submit application</button></form>`,
      }),
    );
  }
  if (p === '/parking-permit/submit' && req.method === 'POST') {
    if (d.submitted) {
      store.event(url.hostname, 'duplicate-submit', { reference: d.submitted });
      return redirect(res, `/parking-permit/done?ref=${d.submitted}&duplicate=1`);
    }
    if (!d.name || !d.proof) return redirect(res, `/parking-permit/start${q}`);
    const ref = store.nextRef('PP');
    store.data.permits.push({
      reference: ref,
      site: url.hostname,
      at: new Date().toISOString(),
      ...d,
      decl: d.decl,
    });
    store.save();
    d.submitted = ref;
    return redirect(res, `/parking-permit/done?ref=${ref}`);
  }
  if (p === '/parking-permit/done') {
    return send(
      res,
      200,
      page({
        title: 'Application submitted',
        brand: 'Permit application',
        body: `<h1>Application submitted</h1>${url.searchParams.get('duplicate') ? '<p class="flash" role="status">This application was already submitted.</p>' : ''}<p>Your reference is <strong id="reference">${esc(url.searchParams.get('ref'))}</strong>. Keep it for your records.</p>`,
      }),
    );
  }
  return send(res, 404, page({ title: 'Not found', brand: BRAND, body: '<h1>Not found</h1>' }));
}
