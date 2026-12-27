import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Spinner } from '../Spinner';

describe('Spinner', () => {
  it('may stand in a line of text: a block there breaks the page when it is hydrated', () => {
    const markup = renderToStaticMarkup(
      <p>
        <Spinner size="sm" aria-label="Loading roles" /> Loading roles
      </p>,
    );
    expect(markup).not.toMatch(/<div/);
    expect(markup).toContain('role="status"');
  });
});
