import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CACHE_SCOPE_STORAGE_KEY } from '@shared/stores/kept-unsent-work';
import {
  noteSessionEndExplained,
  noteSessionEndedWhileShown,
  noteSignedInAccount,
  takeSessionEndedWhileShown,
} from '@shared/stores/session-note';

import { SessionEndedNotice } from '../SessionEndedNotice';

const SENTENCE = 'Your session ended. Sign in again to continue.';

beforeEach(() => {
  noteSignedInAccount('user-1');
  localStorage.clear();
  takeSessionEndedWhileShown();
});

describe('SessionEndedNotice', () => {
  it('says why the page asks for a sign-in after the session was ended elsewhere', () => {
    noteSessionEndedWhileShown();
    render(<SessionEndedNotice className="notice" />);
    expect(screen.getByRole('status')).toHaveTextContent(SENTENCE);
  });

  it('says it after a full page load, from the account this browser still holds', () => {
    localStorage.setItem(CACHE_SCOPE_STORAGE_KEY, 'user-1/personal');
    render(<SessionEndedNotice className="notice" />);
    expect(screen.getByRole('status')).toHaveTextContent(SENTENCE);
  });

  it('says nothing to somebody who only comes to sign in', () => {
    render(<SessionEndedNotice className="notice" />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('says it also when this tab notices the end only after the page has opened', () => {
    render(<SessionEndedNotice className="notice" />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    act(() => noteSessionEndedWhileShown());
    expect(screen.getByRole('status')).toHaveTextContent(SENTENCE);
    expect(takeSessionEndedWhileShown()).toBe(false);
  });

  it('takes it back when this tab hears that the person logged out in another one', () => {
    noteSessionEndedWhileShown();
    render(<SessionEndedNotice className="notice" />);
    act(() => noteSessionEndExplained());
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    act(() => noteSessionEndedWhileShown());
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('is still said when the page was loaded anew on the way, and then once', async () => {
    noteSessionEndedWhileShown();
    vi.resetModules();
    const nextPage = await import('@shared/stores/session-note');
    expect(nextPage.takeSessionEndedWhileShown()).toBe(true);
    expect(nextPage.takeSessionEndedWhileShown()).toBe(false);
  });
});
