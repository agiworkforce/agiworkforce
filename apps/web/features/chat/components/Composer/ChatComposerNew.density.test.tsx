import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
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

function column(): HTMLElement {
  return box().firstElementChild as HTMLElement;
}

describe('composer mobile density', () => {
  it('keeps global CSS from splitting the active-chat row', () => {
    const globalCss = readFileSync(path.resolve(__dirname, '../../../../app/globals.css'), 'utf8');

    expect(globalCss).not.toMatch(/\.chat-composer-(?:row|field|leading-end)\s*\{/);
  });

  it('keeps plus at one place before and in a chat, one row of 32px inside 44', () => {
    const view = render(<ChatComposerNew onSend={vi.fn()} />);
    expect(column()).toHaveClass('px-[5px]', 'pt-[5px]', 'pb-[5px]');
    const field = () => screen.getByRole('textbox').parentElement as HTMLElement;
    expect(field()).toHaveClass('min-h-8');

    view.rerender(<ChatComposerNew onSend={vi.fn()} emptyState />);
    expect(column()).toHaveClass('px-[5px]', 'pt-3', 'pb-[5px]');
    expect(field()).toHaveClass('min-h-8');
  });

  it('pins the empty field to one row on every screen', () => {
    render(<ChatComposerNew onSend={vi.fn()} />);
    expect(screen.getByRole('textbox')).toHaveStyle({ height: '32px' });
  });

  it('keeps plus and the microphone at 32px on every screen', () => {
    render(<ChatComposerNew onSend={vi.fn()} />);
    for (const name of [/Add attachments and tools/, /voice|dictat|microphone/i]) {
      const control = screen.getByRole('button', { name });
      expect(control).toHaveClass('h-8', 'w-8', 'min-h-0');
      expect(control.className).not.toMatch(/sm:h-/);
    }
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
