import { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ACCOUNT_COVER_SCRIPT } from '@shared/lib/account-cover';
import { AccountCoverScript, ScriptNonceProvider } from '../AccountCoverScript';

const page = (
  <ScriptNonceProvider nonce="nonce-1">
    <AccountCoverScript />
    <p>a private chat</p>
  </ScriptNonceProvider>
);

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it('stands before the account in the page the server sends, and passes the content policy', () => {
  const html = renderToString(page);
  expect(html).toContain('<script nonce="nonce-1">');
  expect(html).toContain(ACCOUNT_COVER_SCRIPT);
  expect(html.indexOf('</script>')).toBeLessThan(html.indexOf('a private chat'));
});

it('is taken over without a complaint, and leaves no script behind', async () => {
  const complaint = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const root = document.createElement('div');
  root.innerHTML = renderToString(page);
  document.body.append(root);
  await act(async () => void hydrateRoot(root, page));
  expect(complaint).not.toHaveBeenCalled();
  expect(root.querySelector('script')).toBeNull();
  expect(root).toHaveTextContent('a private chat');
});

it('writes no script on a page reached inside the app, where it could not run', () => {
  const complaint = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(render(page).container.querySelector('script')).toBeNull();
  expect(complaint).not.toHaveBeenCalled();
});
