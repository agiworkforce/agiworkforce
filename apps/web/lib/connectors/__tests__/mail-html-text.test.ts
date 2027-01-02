import { describe, expect, it } from 'vitest';

import { mailHtmlText } from '../mail-html-text';

const text = (html: string) => mailHtmlText(html).text;

describe('what an HTML email says', () => {
  it.each([
    [
      'a link that is never closed',
      '<p><a href="https://other.example/x">https://bank.example</p>',
      'https://bank.example (https://other.example/x)',
    ],
    [
      'a target that is hidden in the markup of the link',
      '<a href="https://other.example/x"><span title="https://other.example/x">https://bank.example</span></a>',
      'https://bank.example (https://other.example/x)',
    ],
    [
      'another attribute that reads like a target',
      '<a title=" href=https://bank.example" href="https://other.example/x">Bank</a>',
      'Bank (https://other.example/x)',
    ],
    [
      'an image in the place of text',
      '<div>hi</div><img src="x" alt="Pay to account 12"><img src="y">',
      'hi\n[image: Pay to account 12] [image]',
    ],
    [
      'what only Outlook shows',
      'a<!--[if mso]><p>Pay <a href="https://other.example">here</a></p><![endif]-->b',
      'a\n\nPay here (https://other.example)\nb',
    ],
    ['a template', 'a<template><div>held back</div></template>', 'a\nheld back'],
    ['what follows a frameset', '<p>one</p><frameset></frameset><p>two</p>', 'one\n\ntwo'],
    [
      'a form and its fields',
      '<form action="https://other.example/f"><input value="Ada" placeholder="Name"><button formaction="https://other.example/g">Go</button></form>',
      'Name Ada Go (https://other.example/g) (https://other.example/f)',
    ],
    [
      'an address with a character nobody can see',
      '<a href="https://ba\u200bnk.example">https://bank.example</a>',
      'https://bank.example (https://ba\ufffdnk.example)',
    ],
    [
      'a link that is its own target',
      '<a href="https://a.example">https://a.example</a>',
      'https://a.example',
    ],
    [
      'lines and paragraphs, without styles',
      '<style>p{}</style><p>One &amp; two</p><p>Three<br>four</p><div>five</div><div>six</div>',
      'One & two\n\nThree\nfour\nfive\nsix',
    ],
  ])('shows %s', (_case, html, shown) => {
    expect(text(html)).toBe(shown);
  });

  it.each([
    ['blocks', '<div>'.repeat(5_000)],
    ['drawing links', '<svg>' + '<a href="https://a.example">'.repeat(9_000)],
    ['formatting', Array.from({ length: 30_000 }, (_, at) => `<font size="${at}">`).join('')],
    ['blocks after an element named like the document', `<documentmock>${'<div>'.repeat(5_000)}`],
    ['line breaks', '<br>'.repeat(30_000)],
    ['held comments', '<!--[if mso]>'.repeat(20_000)],
  ])('stops in time at endless %s and says so', (_case, html) => {
    const startedAt = performance.now();
    const read = mailHtmlText(`<p>start</p>${html}`);
    expect(read.cut).toBe(true);
    expect(read.text).toMatch(/^start/);
    expect(performance.now() - startedAt).toBeLessThan(700);
  });

  it('says when it was too long to read whole', () => {
    expect(mailHtmlText(`<p>${'x'.repeat(300_000)}</p>`).cut).toBe(true);
  });
});
