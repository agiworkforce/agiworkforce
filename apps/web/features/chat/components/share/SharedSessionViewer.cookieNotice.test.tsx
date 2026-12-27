import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SharedSessionViewer } from './SharedSessionViewer';
import styles from './SharedSessionViewer.module.css';

const RULE = readFileSync(join(__dirname, 'SharedSessionViewer.module.css'), 'utf8');

describe('the cookie notice on a shared chat', () => {
  it('goes back to the foot of the page, where it covers no title', () => {
    render(
      <SharedSessionViewer
        session={{
          title: 'Shared chat',
          messages: [],
          total_messages: 0,
          expires_at: '2026-08-01T00:00:00.000Z',
          created_at: '2026-07-01T00:00:00.000Z',
        }}
        signedIn={false}
        token="tok123"
      />,
    );
    expect(styles['viewer']).toBeTruthy();
    expect(screen.getByRole('main')).toHaveClass(styles['viewer']!);
    expect(RULE).toMatch(/:has\(\.viewer\):has\(\.viewer\) :global\(\[data-cookie-banner\]\)/u);
    expect(RULE).toMatch(/inset-block: revert-layer;/u);
  });
});
