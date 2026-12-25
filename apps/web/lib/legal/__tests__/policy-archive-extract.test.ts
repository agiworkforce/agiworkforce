import { describe, expect, it } from 'vitest';

import { extract, plain } from '../../../../../scripts/lib/policy-archive-extract.mjs';

function blocksOf(html: string) {
  const main = document.createElement('main');
  main.innerHTML = html;
  return extract(main);
}

describe('policy archive extractor', () => {
  it('keeps the label of a button that opens a sentence, as plain text with no control', () => {
    expect(
      blocksOf(
        `<p class="agi-ds-prose">
          <button type="button" class="underline underline-offset-2">Change your cookie preferences</button>
          at any time: analytics stays off until you turn it on. For data export or deletion, see the
          <a href="/privacy" class="agi-ds-link">privacy policy</a>.
        </p>`,
      ),
    ).toEqual([
      {
        type: 'paragraph',
        content: [
          {
            text: 'Change your cookie preferences at any time: analytics stays off until you turn it on. For data export or deletion, see the ',
          },
          { text: 'privacy policy', href: '/privacy' },
          { text: '.' },
        ],
      },
    ]);
  });

  it('keeps a button label in the middle of a sentence, a list item and a table cell without a link target', () => {
    const blocks = blocksOf(
      `<p>Open <a href="/settings"><button type="button">your settings</button></a> to switch it off.</p>
       <ul><li>Press <button type="button">Reject all</button> to refuse analytics.</li></ul>
       <table>
         <tr><th>Control</th><th>Effect</th></tr>
         <tr><td>Use <button type="button">Withdraw</button> here.</td><td>Stops loading.</td></tr>
       </table>`,
    );

    expect(blocks).toEqual([
      { type: 'paragraph', content: [{ text: 'Open your settings to switch it off.' }] },
      { type: 'list', items: [[{ text: 'Press Reject all to refuse analytics.' }]] },
      {
        type: 'table',
        header: ['Control', 'Effect'],
        rows: [[[{ text: 'Use Withdraw here.' }], [{ text: 'Stops loading.' }]]],
      },
    ]);
  });

  it('reads a header row inside a table head as the header and every body row as data', () => {
    expect(
      blocksOf(
        `<table>
          <thead><tr><th scope="col" colspan="2">Purpose</th><th scope="col">Legal basis</th></tr></thead>
          <tbody>
            <tr><th scope="row">Taking payment</th><td>Data used: plan.</td><td>Basis: contract.</td></tr>
            <tr><th scope="row">Security</th><td>Data used: logs.</td><td>Basis: legitimate interests.</td></tr>
          </tbody>
        </table>`,
      ),
    ).toEqual([
      {
        type: 'table',
        header: ['Purpose', '', 'Legal basis'],
        rows: [
          [
            [{ text: 'Taking payment' }],
            [{ text: 'Data used: plan.' }],
            [{ text: 'Basis: contract.' }],
          ],
          [
            [{ text: 'Security' }],
            [{ text: 'Data used: logs.' }],
            [{ text: 'Basis: legitimate interests.' }],
          ],
        ],
      },
    ]);
  });

  it('keeps the first row as data when a table has no header row', () => {
    expect(
      blocksOf(
        `<table>
          <tr><th scope="row">Taking payment</th><td>Plan.</td></tr>
          <tr><th scope="row">Security</th><td>Logs.</td></tr>
        </table>`,
      ),
    ).toEqual([
      {
        type: 'table',
        header: [],
        rows: [
          [[{ text: 'Taking payment' }], [{ text: 'Plan.' }]],
          [[{ text: 'Security' }], [{ text: 'Logs.' }]],
        ],
      },
    ]);
  });

  it('turns a row of link buttons into a list that keeps every label and target', () => {
    expect(
      blocksOf(
        `<section id="related">
          <div class="agi-ds-stack">
            <h2 class="agi-ds-h2" id="agi-trust-more-title">Go deeper on any of it.</h2>
            <div class="agi-ds-btn-row">
              <a class="agi-ds-btn" data-variant="primary" href="/security">Security mechanisms</a>
              <a class="agi-ds-btn" data-variant="secondary" href="/status">Live status</a>
              <a class="agi-ds-btn" data-variant="secondary" href="/dpa">
                Data processing <strong>addendum</strong>
              </a>
            </div>
          </div>
        </section>`,
      ),
    ).toEqual([
      {
        type: 'heading',
        level: 2,
        anchor: 'related',
        content: [{ text: 'Go deeper on any of it.' }],
      },
      {
        type: 'list',
        items: [
          [{ text: 'Security mechanisms', href: '/security' }],
          [{ text: 'Live status', href: '/status' }],
          [{ text: 'Data processing addendum', href: '/dpa' }],
        ],
      },
    ]);
  });

  it('keeps a link row that is the only thing inside its wrapper', () => {
    expect(
      blocksOf(
        `<h2>Related.</h2>
         <div class="wrapper">
           <div class="agi-ds-btn-row"><a class="agi-ds-btn" href="/privacy">Privacy</a></div>
         </div>`,
      ),
    ).toEqual([
      { type: 'heading', level: 2, content: [{ text: 'Related.' }] },
      { type: 'list', items: [[{ text: 'Privacy', href: '/privacy' }]] },
    ]);
  });

  it('keeps the calls to action in a page hero out, because the archive page has its own', () => {
    expect(
      blocksOf(
        `<section class="agi-ds-pagehead" aria-labelledby="agi-trust-title">
          <div class="agi-ds-container">
            <div class="agi-ds-stack agi-ds-pagehead-copy">
              <div>
                <span class="agi-ds-pagehead-label">Trust</span>
                <h1 class="agi-ds-pagehead-title" id="agi-trust-title">Claims with <span class="agi-ds-pagehead-em">dates.</span></h1>
              </div>
              <p class="agi-ds-prose agi-ds-pagehead-lede">A posture ledger, not a badge wall.</p>
              <div class="agi-ds-btn-row">
                <a class="agi-ds-btn" href="/security">Read the mechanisms</a>
                <a class="agi-ds-btn" data-variant="secondary" href="#verify">Verify us yourself</a>
              </div>
            </div>
          </div>
        </section>`,
      ),
    ).toEqual([
      { type: 'eyebrow', content: [{ text: 'Trust' }] },
      {
        type: 'heading',
        level: 1,
        anchor: 'agi-trust-title',
        content: [{ text: 'Claims with dates.' }],
      },
      { type: 'paragraph', content: [{ text: 'A posture ledger, not a badge wall.' }] },
    ]);
  });

  it('reads a page of the document layout: head, contents, numbered clause, rows and links', () => {
    expect(
      blocksOf(
        `<section data-paper-head="" aria-labelledby="agi-terms-title">
          <p data-paper-label="">Legal</p>
          <div>
            <h1 id="agi-terms-title">Terms of service.</h1>
            <p>These terms govern your use.</p>
            <div class="s-actions" data-paper-actions=""><a class="s-btn" href="/report">Report</a></div>
          </div>
        </section>
        <div>
          <div>
            <nav aria-label="Contents"><p>Contents</p><ol><li><a href="#s-01">01 · Parties</a></li></ol></nav>
            <div><button type="button">Print</button></div>
          </div>
          <div>
            <section id="s-01">
              <h2 id="agi-terms-s01"><span>01<span> · </span></span>Parties</h2>
              <p class="s-small">Between you and us.</p>
              <ul role="list" aria-label="Definitions" data-rows="">
                <li><div data-row-label="">You</div><div data-row-value="">The person who <strong>accepts</strong>.</div></li>
              </ul>
              <nav aria-label="Related legal pages" data-paper-actions=""><a class="s-btn" href="/privacy">Privacy</a></nav>
            </section>
          </div>
        </div>`,
      ),
    ).toEqual([
      { type: 'eyebrow', content: [{ text: 'Legal' }] },
      {
        type: 'heading',
        level: 1,
        anchor: 'agi-terms-title',
        content: [{ text: 'Terms of service.' }],
      },
      { type: 'paragraph', content: [{ text: 'These terms govern your use.' }] },
      { type: 'heading', level: 2, anchor: 's-01', content: [{ text: '01 · Parties' }] },
      { type: 'paragraph', content: [{ text: 'Between you and us.' }] },
      {
        type: 'rows',
        caption: 'Definitions',
        rows: [
          {
            label: [{ text: 'You' }],
            value: [{ text: 'The person who ' }, { text: 'accepts', strong: true }, { text: '.' }],
          },
        ],
      },
      { type: 'list', items: [[{ text: 'Privacy', href: '/privacy' }]] },
    ]);
  });

  it('leaves block-level buttons, forms, navigation and concealed content out', () => {
    const blocks = blocksOf(
      `<h2>Your choices.</h2>
       <button type="button">Accept all</button>
       <div><button type="button">Copy link</button></div>
       <p><button type="button">Subscribe</button></p>
       <ul><li><button type="button">Tab one</button></li></ul>
       <form><p>Email address</p><button type="submit">Join</button></form>
       <nav><p>On this page</p><a href="#s-01">Cookies we set</a></nav>
       <p aria-hidden="true">Decorative text</p>
       <p hidden>Collapsed text</p>
       <p>
         Analytics is opt-in.
         <button type="button" hidden>Hidden control</button>
         <button type="button" aria-hidden="true">Silent control</button>
         <button type="button" class="agi-ds-btn">Get started</button>
         <span aria-hidden="true">decoration</span>
       </p>
       <a class="agi-ds-btn" href="/signup">Start free</a>
       <div class="agi-ds-btn-row"><button type="button" class="agi-ds-btn">Open the app</button></div>
       <div class="agi-ds-btn-row" aria-hidden="true"><a class="agi-ds-btn" href="/hidden">Hidden</a></div>
       <div class="agi-ds-btn-row">
         <a class="agi-ds-btn" href="/shown">Shown</a>
         <span hidden><a class="agi-ds-btn" href="/concealed">Concealed</a></span>
         <a class="agi-ds-btn">No target</a>
       </div>`,
    );

    expect(blocks).toEqual([
      { type: 'heading', level: 2, content: [{ text: 'Your choices.' }] },
      { type: 'paragraph', content: [{ text: 'Analytics is opt-in.' }] },
      { type: 'list', items: [[{ text: 'Shown', href: '/shown' }]] },
    ]);
  });

  it('reads a block back as the sentence a visitor saw', () => {
    const [paragraph] = blocksOf(
      '<p><button type="button">Change your cookie preferences</button> at any time.</p>',
    );

    expect(plain(paragraph.content)).toBe('Change your cookie preferences at any time.');
  });
});
