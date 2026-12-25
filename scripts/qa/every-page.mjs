#!/usr/bin/env node
/**
 * Visits every address of the website's own sitemap, in both themes, at the width of a desktop, a
 * tablet and a phone, and takes one picture of each. It names what a machine can see (not found,
 * empty, wider than the window, cut off at its edge, broken pictures, script errors, dead links)
 * and lays the pictures out on sheets, so that a person or an agent can look at all of them in a
 * few minutes.
 *
 *   scripts/dev/heavy-job.sh node scripts/qa/every-page.mjs                everything
 *   ... every-page.mjs --looks light-1280,dark-390                         only these
 *   ... every-page.mjs --from 0 --to 60 --out /tmp/first                   a part of the list
 *
 * Needs a release build at --base: on the development server each page is built when it is asked
 * for. Requests to any other address are refused, so a run never reaches the live site.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HEIGHTS = { 320: 700, 390: 844, 768: 1024, 900: 1200, 1280: 800, 1440: 900, 1920: 1080 };
const LOOKS = ['light-1280', 'dark-1280', 'light-900', 'light-390', 'dark-390'];
const PAGES_AT_ONCE = 4;
const LEAST_WORDS = 200;
const LONGEST_VISIT_MS = 120_000;
const NOT_FOUND = '/a-page-that-does-not-exist';
/** Reached from the site, but in no sitemap: sign-in, and the page for a wrong address. */
const BESIDE_THE_SITEMAP = ['/login', '/signup', NOT_FOUND];

export function lookOf(name) {
  const [theme, width] = name.split('-');
  if (!['light', 'dark'].includes(theme) || !HEIGHTS[width])
    throw new Error(`${name} is not a look. Use light or dark, and ${Object.keys(HEIGHTS)}`);
  return { name, theme, width: Number(width), height: HEIGHTS[width] };
}

/** The addresses of a sitemap without the site's name, which may be the live one. */
export function pathsOf(xml) {
  return [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => new URL(match[1]).pathname);
}

/** What is wrong with a page, in words a tester can write down. */
export function verdict(address, theme, facts) {
  const found = [];
  const wanted = address === NOT_FOUND ? 404 : 200;
  if (facts.status !== wanted) found.push(`status ${facts.status}`);
  if (facts.headings !== 1) found.push(`${facts.headings} main headings`);
  if (!facts.title) found.push('no title');
  if (address !== NOT_FOUND && facts.words < LEAST_WORDS) found.push('nearly empty');
  if (facts.over > 1) found.push(`wider than the window by ${facts.over}`);
  if (facts.cut.length > 0) found.push(`cut off at the edge: ${facts.cut.join(', ')}`);
  if (facts.spilled.length > 0)
    found.push(`words wider than their place: ${facts.spilled.join(', ')}`);
  if (facts.broken.length > 0) found.push(`broken pictures ${facts.broken.join(' ')}`);
  if (facts.dark !== (theme === 'dark')) found.push('wrong theme');
  for (const problem of new Set(facts.problems)) found.push(problem);
  return found;
}

const escaped = (text) =>
  text.replace(
    /[&<>"]/g,
    (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character],
  );

export function sheet(rows) {
  const cards = rows.map(
    ({ number, address, picture, found }) =>
      `<figure><a href="${picture}"><img src="${picture}" loading="lazy" alt=""></a>` +
      `<figcaption>${number} ${escaped(address)}<br><b>${escaped(found.join('; '))}</b></figcaption></figure>`,
  );
  return (
    '<!doctype html><meta charset="utf-8"><title>Every page</title><style>' +
    'body{display:flex;flex-wrap:wrap;gap:12px;font:12px system-ui}figure{margin:0;width:240px}' +
    'img{width:240px;height:360px;object-fit:cover;object-position:top;border:1px solid #888}' +
    `b{color:#c00}</style>${cards.join('')}`
  );
}

function readPage() {
  const edge = window.innerWidth;
  const past = (box) => box.width > 2 && box.height > 2 && (box.right > edge + 2 || box.left < -2);
  const repeats = (band) =>
    [...(band.parentElement?.children ?? [])].some(
      (other) =>
        other !== band &&
        other.getAttribute('aria-hidden') === 'true' &&
        other.textContent === band.textContent,
    );
  // A strip that scrolls, a frame that crops its own content and a band that repeats itself are
  // meant to hide some of it.
  const meant = (element) => {
    for (let up = element; up && up.tagName !== 'BODY'; up = up.parentElement) {
      const style = getComputedStyle(up);
      if (style.visibility === 'hidden' || style.opacity === '0') return true;
      if (up !== element && up.getAttribute('aria-hidden') === 'true') return true;
      if (up !== element && repeats(up)) return true;
      if (['auto', 'scroll'].includes(style.overflowX) && up.scrollWidth > up.clientWidth + 1)
        return true;
      const box = up.getBoundingClientRect();
      if (up !== element && style.overflowX !== 'visible' && !past(box) && box.width < edge - 2)
        return true;
    }
    return false;
  };
  const cut = [...document.body.querySelectorAll('*')]
    .filter((element) => past(element.getBoundingClientRect()))
    .filter(
      (element) =>
        element.matches('figure, img, table, pre, input, button') ||
        [...element.childNodes].some((node) => node.nodeType === 3 && node.data.trim()),
    )
    .filter((element) => !meant(element))
    .map((element) =>
      (element.getAttribute('aria-label') ?? element.textContent).trim().slice(0, 40),
    );
  // Measured on the words themselves: a button's larger touch area is not a fault.
  const spills = (element) => {
    const place = element.getBoundingClientRect();
    return [...element.childNodes].some((node) => {
      if (node.nodeType !== 3 || !node.data.trim()) return false;
      const words = document.createRange();
      words.selectNodeContents(node);
      return place.width > 2 && words.getBoundingClientRect().right > place.right + 2;
    });
  };
  const spilled = [...document.body.querySelectorAll('*')]
    .filter(spills)
    .filter((element) => getComputedStyle(element).overflowX === 'visible')
    .filter((element) => !element.closest('[aria-hidden="true"]') && !meant(element))
    .map((element) => element.textContent.trim().slice(0, 40));
  return {
    spilled: [...new Set(spilled)].slice(0, 3),
    cut: [...new Set(cut)].slice(0, 3),
    title: document.title,
    headings: document.querySelectorAll('h1').length,
    words: (document.querySelector('main') ?? document.body).innerText.trim().length,
    over: document.documentElement.scrollWidth - window.innerWidth,
    broken: [...document.images]
      .filter((image) => image.complete && !image.naturalWidth)
      .map((image) => new URL(image.src, location.href).pathname),
    dark: document.documentElement.classList.contains('dark'),
    links: [...document.querySelectorAll('a[href]')]
      .map((link) => new URL(link.href, location.href))
      .filter((url) => url.origin === location.origin)
      .map((url) => url.pathname),
  };
}

/** One page that never answers must not hold up the others. */
async function visit(context, options) {
  const page = await context.newPage();
  let clock;
  const late = new Promise((resolve) => {
    clock = setTimeout(
      () => resolve({ found: [`no picture after ${LONGEST_VISIT_MS / 1000} s`], links: [] }),
      LONGEST_VISIT_MS,
    );
  });
  try {
    return await Promise.race([readAt(page, options), late]);
  } finally {
    clearTimeout(clock);
    await page.close();
  }
}

async function readAt(page, { base, address, look, file }) {
  const problems = [];
  page.on('pageerror', (error) => problems.push(`script error ${error.message.slice(0, 160)}`));
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (response.status() >= 400 && url.pathname !== address)
      problems.push(`${response.status()} for ${url.pathname}`);
  });
  try {
    const answer = await page.goto(base + address, { waitUntil: 'load', timeout: 60_000 });
    const consent = page.getByRole('button', { name: 'Necessary only' });
    if (await consent.isVisible()) await consent.click();
    // Parts that load on the way down are drawn only once they have been scrolled to.
    for (let top = 0; top < 60_000; top += look.height) {
      await page.evaluate((y) => window.scrollTo(0, y), top);
      await page.waitForTimeout(60);
      if (top > (await page.evaluate(() => document.body.scrollHeight))) break;
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    const facts = await page.evaluate(readPage);
    await page.screenshot({ path: file, fullPage: true, type: 'jpeg', quality: 60 });
    return {
      found: verdict(address, look.theme, { ...facts, status: answer?.status() ?? 0, problems }),
      links: facts.links,
    };
  } catch (error) {
    return { found: [`did not load: ${error.message.split('\n')[0]}`], links: [] };
  }
}

async function runLook(browser, { base, addresses, look, out }) {
  fs.mkdirSync(path.join(out, look.name), { recursive: true });
  const context = await browser.newContext({
    viewport: { width: look.width, height: look.height },
    colorScheme: look.theme,
    reducedMotion: 'reduce',
    isMobile: look.width < 800,
    hasTouch: look.width < 800,
  });
  await context.addInitScript((theme) => localStorage.setItem('theme', theme), look.theme);
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const own = url.origin === new URL(base).origin || ['data:', 'blob:'].includes(url.protocol);
    return own ? route.continue() : route.abort();
  });
  const queue = [...addresses];
  const rows = [];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { number, address } = next;
      const picture = `${look.name}/${String(number).padStart(3, '0')}.jpg`;
      const { found, links } = await visit(context, {
        base,
        address,
        look,
        file: path.join(out, picture),
      });
      rows.push({ look: look.name, number, address, picture, found, links });
    }
  };
  await Promise.all(Array.from({ length: PAGES_AT_ONCE }, worker));
  await context.close();
  rows.sort((one, other) => one.number - other.number);
  fs.writeFileSync(path.join(out, `${look.name}.html`), sheet(rows));
  const wrong = rows.filter((row) => row.found.length > 0).length;
  console.log(`${look.name}: ${rows.length} pages, ${wrong} flagged`);
  return rows;
}

/** Every address the pages link to, asked once. */
async function deadLinks(base, rows) {
  const from = new Map();
  for (const row of rows)
    for (const link of row.links) if (!from.has(link)) from.set(link, row.address);
  const queue = [...from.keys()];
  const dead = [];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const answer = await fetch(base + next, { redirect: 'manual' }).catch(() => null);
      await answer?.body?.cancel();
      if (!answer || answer.status >= 400)
        dead.push(`link ${next} on ${from.get(next)}: ${answer?.status ?? 'no answer'}`);
    }
  };
  await Promise.all(Array.from({ length: PAGES_AT_ONCE }, worker));
  return { asked: from.size, dead: dead.sort() };
}

async function main() {
  const { values } = parseArgs({
    options: {
      base: { type: 'string', default: 'http://localhost:3000' },
      out: { type: 'string', default: path.join(os.homedir(), 'agi-qa-runs/every-page') },
      looks: { type: 'string', default: LOOKS.join(',') },
      from: { type: 'string', default: '0' },
      to: { type: 'string' },
    },
  });
  const looks = values.looks.split(',').map(lookOf);
  const answer = await fetch(`${values.base}/sitemap.xml`);
  if (!answer.ok) throw new Error(`${values.base}/sitemap.xml answers ${answer.status}`);
  const all = [...pathsOf(await answer.text()), ...BESIDE_THE_SITEMAP];
  const addresses = all
    .map((address, index) => ({ number: index + 1, address }))
    .slice(Number(values.from), values.to ? Number(values.to) : undefined);

  const { chromium } = createRequire(path.join(ROOT, 'apps/web/package.json'))('@playwright/test');
  const browser = await chromium.launch(process.platform === 'darwin' ? { channel: 'chrome' } : {});
  fs.mkdirSync(values.out, { recursive: true });
  const rows = [];
  for (const look of looks)
    rows.push(...(await runLook(browser, { base: values.base, addresses, look, out: values.out })));
  await browser.close();

  const { asked, dead } = await deadLinks(values.base, rows);
  const flagged = [
    ...rows
      .filter((row) => row.found.length > 0)
      .map((row) => `${row.look}  ${row.address}  ${row.found.join('; ')}`),
    ...dead,
  ];
  fs.writeFileSync(
    path.join(values.out, 'flagged.txt'),
    flagged.map((line) => `${line}\n`).join(''),
  );
  console.log(`addresses ${addresses.length}, links ${asked}, flagged ${flagged.length}`);
  if (flagged.length > 0) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await main();
