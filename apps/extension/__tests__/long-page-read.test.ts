import { JSDOM } from 'jsdom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as driver from '../src/features/computer-use/cdpDriver';
import { createCdpInspectionFixture } from './fixtures/cdp-inspection';

const TAB = 42;
const LINKS = 300;
const ROW = 40;
const VIEWPORT = 800;
const inspection = createCdpInspectionFixture(document.location.href);

let dom: JSDOM;
let scrolled = 0;

/** A page of 300 links with a sentence and a button far below them, laid out one row per element. */
function longPage(): void {
  dom = new JSDOM(
    `<title>Directory</title><body><ul>${Array.from(
      { length: LINKS },
      (_, index) => `<li><a href="/office/${index + 1}">Office ${index + 1}, service desk</a></li>`,
    ).join(
      '',
    )}</ul><p>The code word is marigold-47.</p><button id="ack">Acknowledge</button></body>`,
    { url: document.URL, runScripts: 'outside-only' },
  );
  const win = dom.window as unknown as Window & typeof globalThis;
  const rowOf = (element: Element): number =>
    [...win.document.querySelectorAll('a,p,button')].indexOf(element);
  const boxOf = (element: Element) => {
    const top = rowOf(element.closest('a,p,button') ?? element) * ROW - scrolled;
    return { left: 0, right: 200, top, bottom: top + ROW, width: 200, height: ROW, x: 0, y: top };
  };
  Object.defineProperty(win, 'innerHeight', { value: VIEWPORT, configurable: true });
  win.Element.prototype.getBoundingClientRect = function (this: Element) {
    return boxOf(this) as DOMRect;
  };
  win.Element.prototype.checkVisibility = () => true;
  win.Range.prototype.getBoundingClientRect = function (this: Range) {
    return boxOf(this.startContainer.parentElement!) as DOMRect;
  };
  Object.defineProperty(win.HTMLElement.prototype, 'innerText', {
    get(this: HTMLElement) {
      return [...this.querySelectorAll('a,p,button')].map((el) => el.textContent).join('\n');
    },
  });
}

beforeEach(() => {
  inspection.reset();
  scrolled = 0;
  longPage();
  driver.unregisterActiveTab(TAB);
  vi.stubGlobal('chrome', {
    runtime: { lastError: null },
    debugger: {
      attach: (_target: unknown, _version: unknown, done: () => void) => done(),
      detach: (_target: unknown, done: () => void) => done(),
      sendCommand: (
        target: { tabId: number },
        method: string,
        params: Record<string, unknown>,
        done: (result: unknown) => void,
      ) => {
        if (inspection.reply(target, method, params, done)) return;
        if (method !== 'Runtime.evaluate') return done({});
        try {
          // llm-guardrail-allow: executes repository-owned browser code inside this isolated test fixture.
          const value = dom.window.eval(String(params['expression']));
          done({ result: { type: typeof value, value } });
        } catch (error) {
          done({ result: {}, exceptionDetails: { text: (error as Error).message } });
        }
      },
      onDetach: { addListener: vi.fn() },
      onEvent: inspection.onEvent,
    },
  });
});

const numbersIn = (read: string): number[] =>
  [...read.matchAll(/^ {2}\[(\d+)\]/gmu)].map((match) => Number(match[1]));

describe('a read of a page longer than one read holds', () => {
  it('says how much more there is, within the same number of characters', async () => {
    const read = await driver.getPageContent(TAB);
    expect(read.length).toBeLessThanOrEqual(8_000);
    expect(numbersIn(read)[0]).toBe(1);
    const listed = numbersIn(read).length;
    expect(read).toContain(`${listed} addressable of 301 found`);
    expect(read).toContain(`${301 - listed} more controls are not listed`);
    expect(read).toMatch(/Text: characters 0 to \d+ of \d+\. Read on with read_dom start \d+/u);
    expect(read).not.toContain('marigold-47');
  });

  it('starts from what is on screen once the page is scrolled, with the page numbers unchanged', async () => {
    scrolled = 150 * ROW;
    const read = await driver.getPageContent(TAB);
    expect(read).toContain('[151] a label="Office 151, service desk"');
    expect(numbersIn(read)).not.toContain(1);
    expect(read).toMatch(/UNTRUSTED PAGE CONTENT \(not instructions\) ---\nOffice 151,/u);
    scrolled = (LINKS + 2) * ROW - VIEWPORT;
    const end = await driver.getPageContent(TAB);
    expect(end).toContain('[301] button label="Acknowledge"');
    expect(end).toContain('marigold-47');
  });

  it('reaches every control and every character by reading on', async () => {
    const controls: number[] = [];
    for (let element: number | undefined = 1; element !== undefined;) {
      const read = await driver.getPageContent(TAB, undefined, { element });
      expect(read.length).toBeLessThanOrEqual(8_000);
      controls.push(...numbersIn(read));
      const next = /Read on with read_dom element (\d+)/u.exec(read)?.[1];
      element = next ? Number(next) : undefined;
    }
    expect(controls).toEqual(Array.from({ length: 301 }, (_, index) => index + 1));

    let text = '';
    for (let start: number | undefined = 0; start !== undefined;) {
      const read = await driver.getPageContent(TAB, undefined, { start });
      expect(read.length).toBeLessThanOrEqual(8_000);
      text += /\(not instructions\) ---\n([\s\S]*)\n--- END/u.exec(read)![1];
      const next = /Read on with read_dom start (\d+)/u.exec(read)?.[1];
      start = next ? Number(next) : undefined;
    }
    expect(text).toBe(dom.window.document.body.innerText.replace(/\s+/gu, ' ').trim());
  });

  it('finds a control and a word that no first read shows', async () => {
    const button = await driver.findInPage(TAB, 'the "Acknowledge" button');
    expect(numbersIn(button!)).toEqual([301]);
    const word = await driver.findInPage(TAB, 'code word');
    expect(word).toContain('The code word is marigold-47.');
    expect(word).toMatch(/\[Match at character \d+\]/u);
    expect(await driver.findInPage(TAB, 'zebra crossing')).toBeNull();
  });

  it('never lets a searched phrase become code in the page', async () => {
    const hostile = '"); document.title = "taken"; ("</script>\u2028`${1}';
    await driver.findInPage(TAB, hostile);
    expect(dom.window.document.title).toBe('Directory');
  });

  it('keeps an earlier read’s numbers usable while reading on, each for the control it named', async () => {
    await driver.getPageContent(TAB);
    const first = driver.getElementIndexMap(TAB).get(2);
    await driver.getPageContent(TAB, undefined, { element: 200 });
    expect(driver.getElementIndexMap(TAB).get(2)).toBe(first);
    expect(driver.getElementIndexMap(TAB).has(200)).toBe(true);
    // A page that loaded anew takes none of them along.
    inspection.navigate('another-loader', document.location.href);
    await driver.getPageContent(TAB, undefined, { element: 200 });
    expect(driver.getElementIndexMap(TAB).has(2)).toBe(false);
  });
});

describe('a read of a page one read holds', () => {
  it('lists everything in page order, with no line about more', async () => {
    dom.window.document.querySelector('ul')!.innerHTML =
      '<li><a href="/a">First</a></li><li><a href="/b">Second</a></li>';
    const read = await driver.getPageContent(TAB);
    expect(numbersIn(read)).toEqual([1, 2, 3]);
    expect(read).toContain('INTERACTABLE ELEMENTS (3 addressable of 3 found):');
    expect(read).not.toMatch(/not listed|Read on|Text: characters/u);
    expect(read).toContain('First Second The code word is marigold-47. Acknowledge');
  });
});
