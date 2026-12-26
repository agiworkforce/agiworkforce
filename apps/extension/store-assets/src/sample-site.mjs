import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

const PICTURES = new URL(
  '../../../../packages/ui/design-tokens/assets/example-stays/',
  import.meta.url,
);

function picture(name) {
  const photo = readFileSync(fileURLToPath(new URL(`${name}.webp`, PICTURES)));
  return `data:image/webp;base64,${photo.toString('base64')}`;
}

const NIGHTS = 4;
const CITY_TAX = 16;

/** An invented travel page: names, prices and details exist only in these pictures. */
export const STAYS = Object.freeze([
  {
    picture: 'river',
    name: 'Casa do Rio',
    place: 'Cais do Sodré, on the river',
    price: 164,
    facts: ['Breakfast included', 'balcony'],
  },
  {
    picture: 'garden',
    name: 'Jardim House',
    place: 'Príncipe Real, by the park',
    price: 189,
    facts: ['Pool', 'breakfast $14'],
  },
  {
    picture: 'terrace',
    name: 'Alfama Terrace',
    place: 'Alfama, on the hill',
    price: 128,
    facts: ['Roof terrace', 'no lift'],
  },
  {
    picture: 'loft',
    name: 'Loft Belém',
    place: 'Belém, by the sea',
    price: 142,
    facts: ['Kitchen', '12 min by tram'],
  },
]);

const ICONS = {
  pin: '<path d="M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  dates: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  people:
    '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4.2a4 4 0 0 1 0 7.6M19 15a7 7 0 0 1 3 6"/>',
  heart:
    '<path d="M12 20.5S3 15 3 8.8A4.8 4.8 0 0 1 12 6.4a4.8 4.8 0 0 1 9 2.4C21 15 12 20.5 12 20.5Z"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  coffee:
    '<path d="M4 9h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h2a2.5 2.5 0 0 1 0 5h-2M8 3v2M12 3v2"/>',
  wave: '<path d="M2 8q2.5-3 5 0t5 0 5 0 5 0M2 14q2.5-3 5 0t5 0 5 0 5 0"/>',
  lock: '<rect width="16" height="11" x="4" y="11" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
};

const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;

const STYLE = `
  * { box-sizing: border-box; margin: 0; }
  body { background: #ffffff; color: #16202e; font: 15px/1.45 'Mona Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; }
  svg { width: 17px; height: 17px; flex: none; }
  header { display: flex; align-items: center; gap: 28px; height: 60px; padding: 0 32px; border-bottom: 1px solid #e9ebef; }
  header b { display: flex; align-items: center; gap: 9px; font-size: 19px; font-weight: 700; letter-spacing: -0.03em; color: #0b4f5c; }
  header b i { width: 24px; height: 24px; border-radius: 50% 50% 50% 4px; background: linear-gradient(135deg, #f8a66a, #e4573d); }
  header nav { display: flex; gap: 22px; color: #56606f; font-size: 14.5px; }
  header > span { margin-left: auto; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: #0b4f5c; color: #fff; }
  .search { display: flex; margin: 18px 32px 0; border: 1px solid #d8dce3; border-radius: 16px; box-shadow: 0 8px 24px -16px rgb(16 32 48 / 0.35); }
  .search > span { flex: 1; display: flex; align-items: center; gap: 11px; padding: 10px 18px; font-weight: 600; }
  .search > span + span { border-left: 1px solid #e9ebef; }
  .search small { display: block; color: #6a7483; font-size: 12.5px; font-weight: 400; }
  .search svg { color: #e4573d; }
  .search > b { align-self: center; margin-right: 8px; padding: 11px 22px; border-radius: 11px; background: #0b4f5c; color: #fff; font-size: 14.5px; }
  .bar { display: flex; align-items: center; gap: 8px; margin: 18px 32px 14px; }
  .bar h1 { margin-right: auto; font-size: 25px; font-weight: 700; letter-spacing: -0.032em; }
  .chip { display: inline-flex; align-items: center; gap: 7px; height: 34px; padding: 0 13px; border: 1px solid #d8dce3; border-radius: 99px; font-size: 14px; font-weight: 500; }
  .chip.on { border-color: #0b4f5c; background: #eaf4f4; color: #0b4f5c; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; padding: 0 32px 40px; }
  article { position: relative; }
  article img { display: block; width: 100%; height: 186px; border-radius: 16px; object-fit: cover; }
  article > span { position: absolute; top: 12px; right: 12px; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; background: rgb(255 255 255 / 0.92); color: #16202e; }
  article h2 { display: flex; justify-content: space-between; margin-top: 11px; font-size: 17px; font-weight: 650; letter-spacing: -0.02em; }
  article h2 em { font-style: normal; font-size: 14px; font-weight: 400; color: #56606f; }
  article h2 em b { font-size: 17px; color: #16202e; }
  article p { color: #56606f; font-size: 14.5px; }
  article p + p { color: #0b6b5c; font-weight: 520; }
  .book { display: grid; grid-template-columns: minmax(0, 1fr) 316px; gap: 32px; padding: 30px 32px; }
  .book h1 { font-size: 30px; font-weight: 700; letter-spacing: -0.034em; }
  .book h1 + p { margin: 4px 0 22px; color: #56606f; font-size: 16px; }
  form { display: grid; grid-template-columns: 1fr 1fr; gap: 16px 14px; }
  label { display: grid; gap: 6px; font-size: 14px; font-weight: 600; }
  label.wide { grid-column: 1 / -1; }
  input, select, textarea { width: 100%; padding: 12px 14px; border: 1px solid #ccd2db; border-radius: 12px; background: #fff; color: #16202e; font: inherit; font-size: 15.5px; font-weight: 400; }
  ::placeholder { color: #8a93a1; }
  form button { grid-column: 1 / -1; display: flex; align-items: center; justify-content: center; gap: 9px; padding: 14px; border: 0; border-radius: 13px; background: #e4573d; color: #fff; font: inherit; font-size: 16px; font-weight: 650; }
  aside { align-self: start; overflow: hidden; border: 1px solid #e1e5eb; border-radius: 18px; box-shadow: 0 18px 40px -28px rgb(16 32 48 / 0.5); }
  aside img { display: block; width: 100%; height: 176px; object-fit: cover; }
  aside > div { padding: 16px 18px 18px; }
  aside h2 { font-size: 19px; font-weight: 680; letter-spacing: -0.025em; }
  aside p { color: #56606f; font-size: 14.5px; }
  dl { display: grid; grid-template-columns: 1fr auto; gap: 8px; margin-top: 14px; padding-top: 14px; border-top: 1px solid #e9ebef; }
  dd { text-align: right; }
  dl .sum { padding-top: 8px; font-size: 17px; font-weight: 680; }
`;

const FAVICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path d="M16 2a14 14 0 1 1 0 28H2V16A14 14 0 0 1 16 2" fill="#e4573d"/></svg>')}`;

const HEADER = `<header><b><i></i>Lisbon Stays</b><nav><span>Places</span><span>Map</span><span>Trips</span><span>Help</span></nav><span>${icon('user')}</span></header>`;

function document(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><link rel="icon" href="${FAVICON}"><style>${STYLE}</style></head><body>${HEADER}${body}</body></html>`;
}

function renderResults() {
  const cards = STAYS.map(
    (stay) =>
      `<article><img src="${picture(stay.picture)}" alt=""><span>${icon('heart')}</span><h2>${stay.name}<em><b>$${stay.price}</b> a night</em></h2><p>${stay.place}</p><p>${stay.facts.join(', ')}</p></article>`,
  ).join('');
  return document(
    'Stays in Lisbon, March 12 to 16',
    `<div class="search"><span>${icon('pin')}<span><small>Where</small>Lisbon</span></span><span>${icon('dates')}<span><small>When</small>March 12 to 16</span></span><span>${icon('people')}<span><small>Who</small>2 adults</span></span><b>Search</b></div>
<div class="bar"><h1>Stays in Lisbon</h1><span class="chip on">${icon('coffee')}Breakfast</span><span class="chip">${icon('wave')}Near the water</span><span class="chip">${icon('filter')}Filters</span></div>
<main class="grid">${cards}</main>`,
  );
}

function renderBooking() {
  const [stay] = STAYS;
  const nights = stay.price * NIGHTS;
  return document(
    `Book ${stay.name}`,
    `<main class="book"><section><h1>Who is coming?</h1><p>You pay when you arrive.</p>
<form onsubmit="return false">
  <label>First name<input placeholder="As in your passport" /></label>
  <label>Last name<input placeholder="As in your passport" /></label>
  <label class="wide">Email<input placeholder="For the confirmation" /></label>
  <label>Guests<select><option>2 adults</option><option>1 adult</option></select></label>
  <label>Arrival<select><option>After 18:00</option><option>Before 18:00</option></select></label>
  <label class="wide">Wishes<textarea rows="3" placeholder="Anything the house should know"></textarea></label>
  <button type="submit">${icon('lock')}Book ${stay.name}</button>
</form></section>
<aside><img src="${picture(stay.picture)}" alt=""><div><h2>${stay.name}</h2><p>${stay.place}</p>
<dl><dt>March 12 to 16</dt><dd>${NIGHTS} nights</dd><dt>$${stay.price} x ${NIGHTS}</dt><dd>$${nights}</dd><dt>City tax</dt><dd>$${CITY_TAX}</dd><dt class="sum">Total</dt><dd class="sum">$${nights + CITY_TAX}</dd></dl></div></aside></main>`,
  );
}

export const SAMPLE_SITE_PATHS = Object.freeze({
  results: '/lisbon',
  booking: '/book/casa-do-rio',
});

export function renderSamplePage(pathname) {
  if (pathname === SAMPLE_SITE_PATHS.results) return renderResults();
  if (pathname === SAMPLE_SITE_PATHS.booking) return renderBooking();
  return null;
}
