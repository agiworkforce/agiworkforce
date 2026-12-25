import { describe, expect, it } from 'vitest';
import { newAccountDestination, postAuthDestination } from '../postAuthDestination';

describe('the destination after authentication', () => {
  it.each([
    undefined,
    '/',
    '/login',
    '/signup/',
    '/signup/complete?redirectTo=%2F',
    '/login/complete',
    '/auth/sso-callback',
    '/register',
    '//elsewhere.example',
    'https://elsewhere.example/login',
  ])('finishes at chat for %s', (value) => {
    expect(postAuthDestination(value)).toBe('/chat');
  });
  it.each([
    '/chat/projects?from=share',
    '/auth/device?user_code=fixture',
    '/login/verify?handoff=fixture',
    '/settings',
    '/welcome',
  ])('preserves the requested destination %s', (value) => {
    expect(postAuthDestination(value)).toBe(value);
  });
  it('keeps a chat action on the home alias', () =>
    expect(postAuthDestination('/?q=hello#composer')).toBe('/chat?q=hello#composer'));
});

describe('where a new account goes first', () => {
  it('leads to the welcome steps only when nothing else was asked for', () => {
    expect(newAccountDestination(postAuthDestination(undefined))).toBe('/welcome');
    expect(newAccountDestination('/chat?q=hello')).toBe('/chat?q=hello');
    expect(newAccountDestination('/pricing')).toBe('/pricing');
  });
});
