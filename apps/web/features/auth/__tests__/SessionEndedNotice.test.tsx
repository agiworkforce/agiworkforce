import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { CACHE_SCOPE_STORAGE_KEY } from '@shared/stores/kept-unsent-work';
import {
  noteSessionEndedWhileShown,
  takeSessionEndedWhileShown,
} from '@shared/stores/session-note';

import { SessionEndedNotice } from '../SessionEndedNotice';

const SENTENCE = 'Your session ended. Sign in again to continue.';

beforeEach(() => {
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
});
