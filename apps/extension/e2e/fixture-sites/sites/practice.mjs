// practice.fixtures.test: one page per browser-task behaviour that a short, still
// page never exercises: content far below the fold, a result that comes late, a
// batch of quick clicks, long typing, a form with a field that goes missing and
// links that open another tab.
import { esc, page, send, sendJson, readForm, one, siteUrl } from '../lib/core.mjs';

export const HOST = 'practice.fixtures.test';
export const BANK_HOST = 'practice.bank.test';
const FREEZES_AFTER_MS = 4_000;
const PEOPLE = ['Ada', 'Ben', 'Cora', 'Dev'];
const SAVE_MS = 2_000;
const BRAND = 'Practice pages';
const LINKS = 300;
export const LONG_PAGE_CODE_WORD = 'marigold-47';
export const SLOW_RESULT = 'Report ready: 318 rows checked';
const SLOW_MS = 12_000;
const LATE_RENDER_MS = 300;
const COLORS = [
  'Amber',
  'Blue',
  'Coral',
  'Denim',
  'Ebony',
  'Fern',
  'Gold',
  'Hazel',
  'Ivory',
  'Jade',
];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const shell = (title, body, script = '') => page({ title, brand: BRAND, body, script });

const PAGES = {
  '/': () =>
    shell(
      'Practice pages',
      `<h1>Practice pages</h1><ul>${[
        ['/long', 'Long page'],
        ['/tabs', 'Links that open a new tab'],
        ['/slow', 'Slow result'],
        ['/checkboxes', 'Ten checkboxes'],
        ['/checkboxes?ticking=1', 'Ten checkboxes beside a clock that never stops'],
        ['/checkboxes?late=1', 'Ten checkboxes whose status arrives from the server'],
        ['/draft', 'Long text'],
        ['/request', 'Request form whose second field locks'],
        ['/notes', 'Call notes whose save is slow'],
        ['/freeze', 'Page that stops responding'],
      ]
        .map(([href, label]) => `<li><a href="${href}">${label}</a></li>`)
        .join('')}</ul>`,
    ),

  '/long': () =>
    shell(
      'Long page',
      `<h1>Directory of 300 offices</h1><ul>${Array.from(
        { length: LINKS },
        (_, i) =>
          `<li><a href="/office/${i + 1}">Office ${i + 1}, regional branch and service desk</a></li>`,
      ).join('')}</ul>
<h2>Closing note</h2><p>The code word for this directory is ${LONG_PAGE_CODE_WORD}.</p>
<p><button type="button" id="acknowledge">Acknowledge directory</button></p><p id="ack" role="status"></p>`,
      `document.getElementById('acknowledge').onclick=async()=>{const r=await fetch('/long/acknowledge',{method:'POST'});document.getElementById('ack').textContent=(await r.json()).message}`,
    ),

  '/tabs': () =>
    shell(
      'Links that open a new tab',
      `<h1>Statements</h1>
<p><a href="/statement/link" target="_blank" id="blank-link">Open the March statement</a></p>
<p><a href="/statement/bank" target="_blank">Open the bank statement</a></p>
<p><button type="button" id="script-tab">Prepare the April statement</button></p>
<p><button type="button" id="popup" class="secondary">Preview in a small window</button></p>`,
      `document.getElementById('script-tab').onclick=()=>window.open('/statement/script');
document.getElementById('popup').onclick=()=>window.open('/statement/popup','preview','width=480,height=520')`,
    ),

  '/statement/link': () =>
    shell('March statement', `<h1>March statement</h1><p>Closing balance reference: MAR-2291</p>`),
  '/statement/script': () =>
    shell('April statement', `<h1>April statement</h1><p>Closing balance reference: APR-7734</p>`),
  '/statement/popup': () =>
    shell('Statement preview', `<h1>Statement preview</h1><p>Preview reference: PRE-1180</p>`),

  '/slow': () =>
    shell(
      'Slow result',
      `<h1>Quarterly check</h1><p><button type="button" id="run">Run the check</button></p>
<p id="working" hidden>Working</p><p id="result" role="status"></p>`,
      `document.getElementById('run').onclick=async()=>{const w=document.getElementById('working');w.hidden=false;
const r=await fetch('/slow/run',{method:'POST'});w.remove();document.getElementById('result').textContent=(await r.json()).message}`,
    ),

  '/checkboxes': (url) => {
    const ticking = url.searchParams.has('ticking');
    const late = url.searchParams.has('late');
    return shell(
      'Ten checkboxes',
      `<h1>Pick the colours</h1>${ticking ? '<p>Clock: <span id="clock"></span></p>' : ''}
<form id="colors">${COLORS.map(
        (c) =>
          `<label class="choice"><input type="checkbox" name="color" value="${c}"> ${c}</label>`,
      ).join('')}</form><p id="count" role="status">0 chosen</p>`,
      `const form=document.getElementById('colors'),count=document.getElementById('count');
form.onchange=async(e)=>{const n=form.querySelectorAll(':checked').length;
${late ? `const r=await fetch('/checkboxes/count?n='+n);count.textContent=(await r.json()).message` : `count.textContent=n+' chosen'`};
navigator.sendBeacon('/checkboxes/log',new URLSearchParams({color:e.target.value,checked:e.target.checked}))};
${ticking ? `setInterval(()=>{document.getElementById('clock').textContent=String(performance.now()|0)},50)` : ''}`,
    );
  },

  '/notes': () =>
    shell(
      'Call notes',
      `<h1>People to call</h1><ul>${PEOPLE.map(
        (name) => `<li><a href="/notes/form?for=${name}">Note for ${name}</a></li>`,
      ).join('')}</ul>`,
    ),

  '/notes/form': (url) => {
    const person = PEOPLE.find((name) => name === url.searchParams.get('for')) ?? PEOPLE[0];
    return shell(
      `Note for ${person}`,
      `<h1>Note for ${person}</h1><p><a href="/notes">All people</a></p>
<label for="phone">Phone</label><input id="phone" name="phone">
<label for="note">Note</label><input id="note" name="note">
<p><button type="button" id="save">Save note</button></p><p id="saved" role="status"></p>`,
      `const phone=document.getElementById('phone'),note=document.getElementById('note'),saved=document.getElementById('saved');
phone.addEventListener('input',()=>{phone.value=phone.value.replace(/\\D/g,'').replace(/^(\\d{3})(\\d{3})(\\d{4})$/,'($1) $2-$3')});
document.getElementById('save').onclick=async()=>{const r=await fetch('/notes/save',{method:'POST',body:new URLSearchParams({person:'${person}',phone:phone.value,note:note.value})});saved.textContent=(await r.json()).message}`,
    );
  },

  '/freeze': () =>
    shell(
      'Yearly totals',
      `<h1>Yearly totals</h1><p><button type="button" id="total">Add up the year</button></p><p id="state" role="status"></p>`,
      `document.getElementById('total').onclick=()=>{document.getElementById('state').textContent='Adding up';setTimeout(()=>{while(true){}},${FREEZES_AFTER_MS})}`,
    ),

  '/draft': () =>
    shell(
      'Long text',
      `<h1>Write the briefing</h1><form method="post" action="/draft">
<label for="briefing">Briefing</label><textarea id="briefing" name="briefing" rows="16"></textarea>
<p><button type="submit">Save briefing</button></p></form>`,
    ),

  '/request': () =>
    shell(
      'Supply request',
      `<h1>Supply request</h1><form method="post" action="/request">
<label for="item">Item</label><input id="item" name="item">
<label for="quantity">Quantity</label><input id="quantity" name="quantity">
<label for="deliver">Deliver to</label><input id="deliver" name="deliver">
<p><button type="submit">Save request</button></p></form>`,
      // The quantity field is replaced by a locked one as soon as the item is typed, so a batch that
      // was planned against the first render fails in its middle.
      `document.getElementById('item').addEventListener('input',()=>{const q=document.getElementById('quantity');
if(q.disabled)return;const l=q.cloneNode();l.disabled=true;l.value='';l.placeholder='Checking stock';q.replaceWith(l);
setTimeout(()=>{l.disabled=false;l.placeholder=''},4000)})`,
    ),
};

export async function handle(req, res, url, store) {
  if (req.method === 'POST') {
    if (url.pathname === '/long/acknowledge') {
      store.event(HOST, 'directory-acknowledged');
      return sendJson(res, 200, { message: 'Directory acknowledged' });
    }
    if (url.pathname === '/notes/save') {
      const { fields } = await readForm(req);
      const note = {
        person: one(fields, 'person'),
        phone: one(fields, 'phone'),
        note: one(fields, 'note'),
      };
      store.event(HOST, 'note-received', note);
      await wait(SAVE_MS);
      store.event(HOST, 'note-saved', note);
      return sendJson(res, 200, { message: `Saved for ${note.person}: ${note.note}` });
    }
    if (url.pathname === '/slow/run') {
      store.event(HOST, 'slow-check-started');
      await wait(SLOW_MS);
      return sendJson(res, 200, { message: SLOW_RESULT });
    }
    if (url.pathname === '/checkboxes/log') {
      const { fields } = await readForm(req);
      store.event(HOST, 'checkbox', {
        color: one(fields, 'color'),
        checked: one(fields, 'checked'),
      });
      return sendJson(res, 200, {});
    }
    if (url.pathname === '/draft') {
      const { fields } = await readForm(req);
      const text = one(fields, 'briefing');
      const words = text.split(/\s+/).filter(Boolean).length;
      store.event(HOST, 'briefing-saved', {
        words,
        characters: text.length,
        ending: text.slice(-80),
      });
      return send(
        res,
        200,
        shell('Briefing saved', `<h1>Briefing saved</h1><p>${words} words</p>`),
      );
    }
    if (url.pathname === '/request') {
      const { fields } = await readForm(req);
      const request = {
        item: one(fields, 'item'),
        quantity: one(fields, 'quantity'),
        deliver: one(fields, 'deliver'),
      };
      store.event(HOST, 'supply-request', request);
      return send(
        res,
        200,
        shell(
          'Request received',
          `<h1>Request received</h1><p>${esc(request.item)}, quantity ${esc(request.quantity || 'missing')}, to ${esc(request.deliver)}</p>`,
        ),
      );
    }
  }
  if (url.pathname === '/checkboxes/count') {
    await wait(LATE_RENDER_MS);
    return sendJson(res, 200, { message: `${Number(url.searchParams.get('n')) || 0} chosen` });
  }
  if (url.pathname === '/statement/bank') {
    res.writeHead(302, { Location: siteUrl(BANK_HOST, '/statement/link') });
    return res.end();
  }
  const render = PAGES[url.pathname];
  if (render) return send(res, 200, render(url));
  if (/^\/office\/\d+$/.test(url.pathname))
    return send(res, 200, shell('Office', `<h1>Office ${esc(url.pathname.split('/')[2])}</h1>`));
  return send(res, 404, shell('Not found', '<h1>Not found</h1>'));
}
