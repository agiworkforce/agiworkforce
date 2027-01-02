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

  it('says when it was too long to read whole', () => {
    expect(mailHtmlText(`<p>${'x'.repeat(300_000)}</p>`).cut).toBe(true);
  });
});
