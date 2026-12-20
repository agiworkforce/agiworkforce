import { describe, it, expect, vi, beforeEach } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/ui');
type ScanModule1 = typeof import('zustand/middleware');

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
  usePathname: () => '/chat',
  useSearchParams: () => new URLSearchParams(),
}));
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (state: unknown) => unknown) =>
    selector({
      subscription: { tier: 'ultra' },
      initialized: true,
      isLoading: false,
      error: null,
    }),
}));

vi.mock('../StyleSelector', () => ({ StyleSelector: () => <div /> }));

vi.mock('zustand/middleware', async () => {
  const actual = await vi.importActual<ScanModule1>('zustand/middleware');
  return { ...actual, persist: (config: (set: unknown) => unknown) => config };
});

vi.mock('@agiworkforce/ui', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  Popover: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PopoverTrigger: ({ children, asChild }: { children: React.ReactNode; asChild?: boolean }) =>
    asChild ? <>{children}</> : <div>{children}</div>,
  PopoverContent: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="popover-content">{children}</div>
  ),
}));

import { ComposerFooter } from '../ComposerFooter';
import { useModelStore } from '@shared/stores/model-store';
import { useThinkingStore } from '@shared/stores/thinking-store';
import { resolveModelFamilySlot } from '@agiworkforce/types';

const BALANCED_MODEL_ID = resolveModelFamilySlot('openai/gpt-balanced');
const FRONTIER_MODEL_ID = resolveModelFamilySlot('openai/gpt-frontier');

describe('ComposerFooter · effort and its helper text after a model switch', () => {
  beforeEach(() => {
    useThinkingStore.setState({ enabled: false, effort: 'medium', byConversation: {} });
    useModelStore.getState().setSelectedModelId(FRONTIER_MODEL_ID);
  });

  it('keeps the effort picked after switching model', async () => {
    render(<ComposerFooter conversationId={null} />);
    const trigger = () => screen.getByRole('button', { name: /^Reasoning effort/ });
    expect(trigger()).toHaveAccessibleName('Reasoning effort: medium');
    act(() => useModelStore.getState().setSelectedModelId(BALANCED_MODEL_ID));
    const slider = screen.getByRole('slider', { name: 'Reasoning effort' });
    slider.focus();
    await userEvent.keyboard('{End}');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger()).toHaveAccessibleName('Reasoning effort: max'));
    expect(useThinkingStore.getState().byConversation['__new_conversation__']).toEqual({
      enabled: true,
      effort: 'max',
    });
  });

  it('keeps a scoped new-chat composer effort on its own scope (WEB-PROJECT-COMPOSER-MODE-CARRYOVER-01)', async () => {
    render(<ComposerFooter conversationId={null} thinkingScope="project-new-chat:proj-1" />);
    act(() => useModelStore.getState().setSelectedModelId(BALANCED_MODEL_ID));
    const slider = screen.getByRole('slider', { name: 'Reasoning effort' });
    slider.focus();
    await userEvent.keyboard('{End}');
    await userEvent.keyboard('{Escape}');

    await waitFor(() =>
      expect(useThinkingStore.getState().byConversation['project-new-chat:proj-1']).toEqual({
        enabled: true,
        effort: 'max',
      }),
    );
    expect(useThinkingStore.getState().byConversation['__new_conversation__']).toBeUndefined();
  });

  it('opens the next new chat on the level last picked', async () => {
    render(<ComposerFooter conversationId={null} />);
    act(() => useModelStore.getState().setSelectedModelId(BALANCED_MODEL_ID));
    const slider = screen.getByRole('slider', { name: 'Reasoning effort' });
    slider.focus();
    await userEvent.keyboard('{End}');
    await userEvent.keyboard('{Escape}');
    expect(useThinkingStore.getState().effort).toBe('max');

    act(() =>
      useThinkingStore.getState().adoptConversationPreference('__new_conversation__', 'sent-chat'),
    );

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^Reasoning effort/ })).toHaveAccessibleName(
        'Reasoning effort: max',
      ),
    );
  });

  it('does not claim Off was refused when nobody asked for Off on a model that always reasons', () => {
    useModelStore.getState().setSelectedModelId(BALANCED_MODEL_ID);
    render(<ComposerFooter conversationId={null} />);
    const panel = screen
      .getByRole('slider', { name: 'Reasoning effort' })
      .closest('[data-testid="popover-content"]') as HTMLElement;
    expect(within(panel).getByText('Always on for this model')).toBeInTheDocument();
    expect(panel).not.toHaveTextContent(/off is not supported/i);
    expect(panel).not.toHaveTextContent(/global default/i);
  });

  it('says Off is not supported when this chat turned thinking off on another model', () => {
    useThinkingStore.getState().setConversationEnabled('__new_conversation__', false);
    useModelStore.getState().setSelectedModelId(BALANCED_MODEL_ID);
    render(<ComposerFooter conversationId={null} />);
    const panel = screen
      .getByRole('slider', { name: 'Reasoning effort' })
      .closest('[data-testid="popover-content"]') as HTMLElement;
    expect(
      within(panel).getByText("Off is not supported by this model. Using the model's default."),
    ).toBeInTheDocument();
    expect(panel).not.toHaveTextContent(/global default/i);
  });

  it('drops the Off notice as soon as a level is picked', async () => {
    useThinkingStore.getState().setConversationEnabled('__new_conversation__', false);
    useModelStore.getState().setSelectedModelId(BALANCED_MODEL_ID);
    render(<ComposerFooter conversationId={null} />);
    const slider = screen.getByRole('slider', { name: 'Reasoning effort' });
    slider.focus();
    await userEvent.keyboard('{End}');
    const panel = slider.closest('[data-testid="popover-content"]') as HTMLElement;
    expect(within(panel).getByText('Always on for this model')).toBeInTheDocument();
    expect(panel).not.toHaveTextContent(/off is not supported/i);
  });

  it('never names a global default of Off on a model that always reasons', () => {
    useModelStore.getState().setSelectedModelId(BALANCED_MODEL_ID);
    useThinkingStore.getState().setConversationEffort('__new_conversation__', 'max');
    render(<ComposerFooter conversationId={null} />);
    const panel = screen
      .getByRole('slider', { name: 'Reasoning effort' })
      .closest('[data-testid="popover-content"]') as HTMLElement;
    expect(within(panel).getByText('Always on for this model')).toBeInTheDocument();
    expect(panel).not.toHaveTextContent(/Default: Off/);
    expect(panel).toHaveTextContent('Default: medium');
    expect(within(panel).getByRole('button', { name: 'Use default' })).toBeInTheDocument();
  });

  it('offers the global default only when it would change the level', () => {
    useModelStore.getState().setSelectedModelId(BALANCED_MODEL_ID);
    useThinkingStore.setState({ enabled: true, effort: 'max' });
    useThinkingStore.getState().setConversationEffort('__new_conversation__', 'max');
    render(<ComposerFooter conversationId={null} />);
    expect(screen.queryByRole('button', { name: 'Use default' })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Default:/)).not.toBeInTheDocument();
  });
});
