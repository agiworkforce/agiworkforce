import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import Home from './page';

type NavigationModule = typeof import('next/navigation');

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  useRouter: () => ({ replace: vi.fn() }),
}));

function serverRender(): HTMLElement {
  const page = document.createElement('div');
  page.innerHTML = renderToStaticMarkup(Home());
  document.body.replaceChildren(page);
  return page;
}

describe('root page', () => {
  it('renders the marketing landing for the signed-out request', () => {
    const page = serverRender();

    expect(page.querySelectorAll('main#main-content')).toHaveLength(1);
    expect(page.querySelectorAll('h1')).toHaveLength(1);
    expect(page.querySelector('h1')).toHaveTextContent('Stop switching AI apps');
    expect(page.textContent).toContain('one AI workspace for GPT, Claude, Gemini and more');
    expect(page.querySelector('h1')).not.toHaveClass('sr-only');
    expect(page.textContent).toContain('What is AGI Workforce?');
  });

  it('offers no free image or video anywhere on the landing', () => {
    const page = serverRender();

    expect(page.textContent).not.toMatch(/free (image|video)/iu);
  });
});
