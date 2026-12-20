import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { WebSearchCard } from '../WebSearchCard';

afterEach(cleanup);

describe('WebSearchCard source links', () => {
  it('opens a web result in a new tab and offers no link for a scripted one', async () => {
    const user = userEvent.setup();
    render(
      <WebSearchCard
        query="release"
        resultCount={2}
        results={[
          { url: 'https://example.com/notes?utm_source=feed', title: 'Release notes' },
          { url: 'javascript://example.com/%0Aalert(1)', title: 'Scripted result' },
        ]}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Release notes/ }));
    expect(screen.getByRole('link', { name: /Open in new tab/ }).getAttribute('href')).toBe(
      'https://example.com/notes',
    );

    await user.click(screen.getByRole('button', { name: /Scripted result/ }));
    expect(screen.getByRole('region', { name: 'Scripted result' })).not.toBeNull();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
});
