import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChatComposerNew } from './ChatComposerNew';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

vi.mock('@features/settings/components/SettingsModalProvider', () => ({
  useSettingsModal: () => ({ isOpen: false, openSettings: vi.fn(), closeSettings: vi.fn() }),
}));

vi.mock('@features/chat/hooks/use-skills-list', () => ({
  useSkillsList: () => ({ skills: [], loading: false, error: null }),
}));

vi.mock('@features/chat/hooks/use-media-model-availability', () => ({
  useMediaModelAvailability: () => ({
    status: 'ready',
    error: null,
    admissionFor: vi.fn(),
    retry: vi.fn(),
  }),
}));

vi.mock('@features/connectors/hooks/use-connectors', () => ({
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    sources: {} as Record<string, string>,
    customNames: {} as Record<string, string>,
    toolConnectorIds: {} as Record<string, string>,
  }),
}));

function box(): HTMLElement {
  const node = document.querySelector('#chat-composer');
  if (!node) throw new Error('the composer box did not render');
  return node as HTMLElement;
}

describe('composer focus ring', () => {
  // Focus is drawn by CSS (chat.css): a neutral outline in the primary text
  // colour, only for keyboard focus. The card itself carries no shadow and no
  // accent at rest or on focus.
  const chatCss = readFileSync(
    resolve(process.cwd(), '../../packages/ui/design-tokens/src/chat.css'),
    'utf8',
  );

  it('keeps the resting border neutral', () => {
    render(<ChatComposerNew onSend={vi.fn()} />);
    expect(box()).toHaveClass('border-[var(--chat-border)]', 'chat-composer-focus');
    expect(box().className).not.toMatch(/\bshadow-(?!none)/);
    expect(box().className).not.toContain('chat-accent-primary');
  });

  it('draws a neutral ring on keyboard focus, reserving the accent for the send button', async () => {
    const user = userEvent.setup();
    render(<ChatComposerNew onSend={vi.fn()} />);
    await user.click(screen.getByRole('textbox'));

    expect(box().className).not.toContain('chat-accent-primary');
    const rule = chatCss.match(
      /\.chat-composer-focus:has\(\[data-composer-textarea\]:focus-visible:not\(\[data-pointer-focus\]\)\)\s*\{([^}]*)\}/,
    );
    expect(rule?.[1]).toMatch(/outline:\s*2px solid var\(--chat-text-primary\)/);
    expect(rule?.[1]).not.toMatch(/accent/);
  });
});

describe('the focus the box takes on its own', () => {
  function arriveWithFocusIn(role: string) {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    render(
      <div role={role}>
        <button type="button">Held</button>
      </div>,
    );
    screen.getByRole('button', { name: 'Held' }).focus();
    render(<ChatComposerNew onSend={vi.fn()} />);
  }

  it('is not taken from a person at work in the side panel', () => {
    arriveWithFocusIn('complementary');
    expect(screen.getByRole('button', { name: 'Held' })).toHaveFocus();
    vi.unstubAllGlobals();
  });

  it('is taken from a row of the list that opened the chat', () => {
    arriveWithFocusIn('navigation');
    expect(screen.getByRole('textbox')).toHaveFocus();
    vi.unstubAllGlobals();
  });
});

type ReadonlyIdentityModule = typeof import('@/lib/identity/useSessionSnapshot');

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => {
  const lifetime = { isCurrent: () => true };
  const capture = () => lifetime;
  return {
    ...(await importOriginal<ReadonlyIdentityModule>()),
    useReadonlyIdentityLifetime: () => capture,
    useSessionSnapshot: () => () => null,
  };
});

type WorkspacePolicyModule = typeof import('@shared/hooks/use-workspace-policy');
vi.mock('@shared/hooks/use-workspace-policy', async (importOriginal) => ({
  ...(await importOriginal<WorkspacePolicyModule>()),
  useWorkspacePolicy: () => ({ policy: null, source: 'none', stale: false, checkedAt: null }),
  useDisabledWorkspaceFeatures: () => [],
}));
