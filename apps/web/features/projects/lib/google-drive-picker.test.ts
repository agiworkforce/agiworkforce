// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { createGoogleApiScript } from './google-drive-picker';

afterEach(() => {
  document.head.innerHTML = '';
});

describe('createGoogleApiScript', () => {
  it('carries the nonce of a script the server rendered', () => {
    const rendered = document.createElement('script');
    rendered.setAttribute('nonce', 'abc123');
    document.head.appendChild(rendered);

    const script = createGoogleApiScript(document);

    expect(script.src).toBe('https://apis.google.com/js/api.js');
    expect(script.async).toBe(true);
    expect(script.nonce).toBe('abc123');
  });

  it('loads without a nonce when the page rendered no nonced script', () => {
    expect(createGoogleApiScript(document).nonce).toBe('');
  });
});
