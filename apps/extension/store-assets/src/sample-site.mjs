const STYLE = `
  * { box-sizing: border-box; }
  body { margin: 0; background: #ffffff; color: #4b4b4f; font: 16px/1.55 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; }
  header { display: flex; align-items: center; gap: 32px; padding: 0 48px; height: 60px; border-bottom: 1px solid #e6e6e8; }
  header strong { color: #0b0b0c; font-size: 17px; font-weight: 650; letter-spacing: -0.01em; }
  header nav { display: flex; gap: 24px; font-size: 15px; }
  main { max-width: 860px; padding: 48px 48px 80px; }
  h1 { margin: 0; color: #0b0b0c; font-size: 42px; font-weight: 650; line-height: 1.1; letter-spacing: -0.03em; }
  h2 { margin: 0 0 4px; color: #0b0b0c; font-size: 17px; font-weight: 650; line-height: 1.35; }
  p { margin: 0; }
  .lede { margin: 14px 0 32px; font-size: 19px; }
  .facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px; margin: 0; padding: 0; overflow: hidden; border: 1px solid #e6e6e8; border-radius: 16px; background: #e6e6e8; list-style: none; }
  .facts li { padding: 22px 24px 24px; background: #ffffff; }
  .facts strong { display: block; margin-bottom: 6px; color: #0b0b0c; font-size: 32px; font-weight: 620; line-height: 1.15; letter-spacing: -0.03em; }
  .rules { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px 1px; margin-top: 32px; }
  .rules section { padding: 0 24px; }
  form { display: grid; gap: 18px; max-width: 480px; }
  label { display: grid; gap: 7px; color: #0b0b0c; font-size: 15px; font-weight: 600; }
  input, select, textarea { font: inherit; font-weight: 400; padding: 11px 14px; border: 1px solid #c9c9cd; border-radius: 12px; background: #ffffff; color: #0b0b0c; }
  button { justify-self: start; font: inherit; font-weight: 600; padding: 12px 22px; border: 0; border-radius: 999px; background: #0b0b0c; color: #ffffff; }
`;

const NAV = `<header><strong>Employee handbook</strong><nav><span>Policies</span><span>Benefits</span><span>IT help</span><span>People</span></nav></header>`;

function document(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${STYLE}</style></head><body>${NAV}<main>${body}</main></body></html>`;
}

const TRAVEL_EXPENSES = document(
  'Travel and expense policy',
  `<h1>Travel and expense policy</h1>
<p class="lede">What the company pays for on a work trip, and how to claim it.</p>
<ul class="facts">
  <li><strong>14 days</strong>Book flights and hotels in the travel portal at least this far ahead.</li>
  <li><strong>$220</strong>For a hotel night in a major city. Up to $160 elsewhere.</li>
  <li><strong>$70</strong>For meals on each day of travel. Alcohol is not reimbursed.</li>
  <li><strong>30 days</strong>To send your claim after you return, with an itemised receipt for anything over $25.</li>
</ul>
<div class="rules">
  <section><h2 id="flights">Flights</h2><p>Economy on flights shorter than 6 hours. Premium economy is allowed on longer ones.</p></section>
  <section><h2 id="exceptions">Exceptions</h2><p>If you need something outside these rules, ask your manager before you book.</p></section>
  <section><h2 id="approval">Approval</h2><p>Your manager approves claims under $500 within 5 business days. Larger claims also need the finance team.</p></section>
</div>`,
);

const EXPENSE_CLAIM = document(
  'New expense claim',
  `<h1>New expense claim</h1>
<p class="lede">Add the details of your trip and attach your receipts.</p>
<form onsubmit="return false">
  <label>Trip name<input value="Customer visit, March" /></label>
  <label>Category<select><option>Travel</option><option>Meals</option><option>Lodging</option></select></label>
  <label>Amount<input value="$184.50" /></label>
  <label>Notes<textarea rows="3">Return train fare and one hotel night.</textarea></label>
  <button type="submit">Submit claim</button>
</form>`,
);

export const SAMPLE_SITE_PATHS = Object.freeze({
  policy: '/travel-expenses',
  claim: '/expense-claim',
});

export function renderSamplePage(pathname) {
  if (pathname === SAMPLE_SITE_PATHS.policy) return TRAVEL_EXPENSES;
  if (pathname === SAMPLE_SITE_PATHS.claim) return EXPENSE_CLAIM;
  return null;
}
