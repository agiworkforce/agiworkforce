import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { ProductNoticeStack } from '../ProductNotice';
import { ProductNoticeHost } from '../ProductNoticeHost';
import { RouteLoading } from '../RouteLoading';

function Shell({ children }: { children?: ReactNode }) {
  return (
    <div data-testid="shell" className="fixed inset-x-0 top-0 bottom-0 flex overflow-hidden">
      <ProductNoticeHost />
      {children}
    </div>
  );
}

const notice = (
  <ProductNoticeStack>
    <p>Incident</p>
  </ProductNoticeStack>
);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ProductNoticeStack', () => {
  it('reserves the measured notice band below the header and releases it when removed', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      return {
        bottom: this.hasAttribute('data-product-notice-stack') ? 112 : 48,
      } as DOMRect;
    });
    const view = render(
      <>
        {notice}
        <Shell>
          <header data-app-header="" />
        </Shell>
      </>,
    );
    const shell = screen.getByTestId('shell');
    expect(shell.style.getPropertyValue('--agi-product-notice-inset')).toBe('64px');
    view.rerender(
      <Shell>
        <header data-app-header="" />
      </Shell>,
    );
    expect(shell.style.getPropertyValue('--agi-product-notice-inset')).toBe('');
  });

  it('paints inside the open shell, beside the mobile panel that has to cover it', () => {
    render(
      <>
        {notice}
        <Shell>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Artifacts"
            className="fixed inset-y-0 end-0 z-[var(--z-panel)] w-full"
          />
        </Shell>
      </>,
    );

    const shell = screen.getByTestId('shell');
    const stack = screen.getByText('Incident').parentElement!;
    expect(shell).toContainElement(stack);
    expect(stack.className).toContain('z-[var(--z-banner)]');
    expect(shell).toContainElement(screen.getByRole('dialog', { name: 'Artifacts' }));
  });

  it('keeps a notice out of sight while the page is on its way, then shows it in its place', () => {
    const view = render(
      <>
        {notice}
        <ProductNoticeHost inFlow />
        <main key="loading">
          <RouteLoading label="Loading chat" />
        </main>
      </>,
    );
    expect(screen.getByText('Incident').closest('.hidden')).not.toBeNull();

    view.rerender(
      <>
        {notice}
        <main key="page" data-testid="page">
          <ProductNoticeHost atTheBox />
        </main>
      </>,
    );
    expect(screen.getByTestId('page')).toContainElement(screen.getByText('Incident'));
    expect(screen.getByText('Incident').closest('.hidden')).toBeNull();
  });

  it('comes into sight in the place it moves to when the page has room for it', () => {
    const at = (waiting: boolean) => (
      <>
        {notice}
        <ProductNoticeHost atTheBox waiting={waiting} />
      </>
    );
    const view = render(at(true));
    expect(screen.getByText('Incident').closest('.hidden')).not.toBeNull();
    view.rerender(at(false));
    const stack = screen.getByText('Incident').parentElement!;
    expect(stack.closest('.hidden')).toBeNull();
    expect(stack.parentElement).toHaveAttribute('data-product-notice-host', 'box');
    expect(stack).toHaveClass('pb-2');
  });

  it('stays out of sight while the served page has a place that is not taken over yet', () => {
    const served = document.createElement('div');
    served.setAttribute('data-product-notice-host', 'box');
    document.body.append(served);
    const view = render(<main>{notice}</main>);
    expect(screen.getByText('Incident')).not.toBeVisible();
    expect(served).toBeEmptyDOMElement();

    served.remove();
    view.rerender(
      <main>
        {notice}
        <ProductNoticeHost atTheBox />
      </main>,
    );
    expect(screen.getByText('Incident')).toBeVisible();
  });

  it('takes its own band in the page where no shell floats it, so it covers no header or title', () => {
    const view = render(
      <>
        {notice}
        <h1>Skills</h1>
      </>,
    );
    const stack = screen.getByText('Incident').parentElement!;
    expect(stack).toHaveClass('relative');
    expect(stack.className).not.toMatch(/\b(fixed|absolute)\b/);
    expect(stack.compareDocumentPosition(screen.getByRole('heading', { name: 'Skills' }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );

    view.rerender(
      <>
        {notice}
        <div data-testid="column">
          <header>Bar</header>
          <ProductNoticeHost inFlow />
          <h1>Library</h1>
        </div>
      </>,
    );
    const hosted = screen.getByText('Incident').parentElement!;
    expect(screen.getByTestId('column')).toContainElement(hosted);
    expect(hosted.className).not.toMatch(/\b(fixed|absolute)\b/);
    expect(screen.getByTestId('column').style.getPropertyValue('--agi-product-notice-inset')).toBe(
      '',
    );
  });

  it('stands above the message box in the chat, and takes no room at the top of the page', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      bottom: 700,
    } as DOMRect);
    render(
      <>
        {notice}
        <div data-testid="column">
          <ProductNoticeHost atTheBox />
          <div>Message box</div>
        </div>
      </>,
    );
    const stack = screen.getByText('Incident').parentElement!;
    expect(screen.getByTestId('column')).toContainElement(stack);
    expect(stack).toHaveClass('relative');
    expect(stack.className).not.toMatch(/\b(fixed|absolute|max-h-|px-4)/);
    expect(document.documentElement.style.getPropertyValue('--agi-product-notice-bottom')).toBe(
      '0px',
    );
  });

  it('stays on the page where no shell is open, and returns there when the shell closes', () => {
    const view = render(
      <>
        {notice}
        <Shell />
      </>,
    );
    expect(screen.getByTestId('shell')).toContainElement(screen.getByText('Incident'));

    view.rerender(<>{notice}</>);

    expect(screen.queryByTestId('shell')).toBeNull();
    expect(view.container).toContainElement(screen.getByText('Incident'));
  });
});
