import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const billing = vi.hoisted(() => ({
  state: {
    subscription: null as { tier: string } | null,
    isLoading: true,
    initialized: false,
  },
}));
const schedulePageProps = vi.hoisted(() => vi.fn());
const routerPush = vi.hoisted(() => vi.fn());
const routerReplace = vi.hoisted(() => vi.fn());
const navigation = vi.hoisted(() => ({ search: '' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, replace: routerReplace }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

vi.mock('@/features/projects', () => ({
  useManagedCloudProjects: () => ({ projects: [] }),
}));

vi.mock('@/shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (state: typeof billing.state) => unknown) => selector(billing.state),
}));

vi.mock('./SchedulesPage', () => ({
  SchedulesPage: (props: unknown) => {
    schedulePageProps(props);
    return <button type="button">Upgrade plan</button>;
  },
}));

vi.mock('./LocalRoutinesSection', () => ({
  LocalRoutinesSection: function LocalRoutinesSection() {
    const [draft, setDraft] = useState('');
    return (
      <input
        aria-label="Local routine draft"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
    );
  },
}));

import { SchedulesPageWithProjects } from './SchedulesPageWithProjects';
import { scheduleFromPromptHref } from './schedule-from-turn';

beforeEach(() => {
  navigation.search = '';
  window.sessionStorage.clear();
  billing.state = { subscription: null, isLoading: true, initialized: false };
  schedulePageProps.mockClear();
  routerPush.mockClear();
  routerReplace.mockClear();
});

describe('SchedulesPageWithProjects billing hydration', () => {
  it('does not present a false Free-plan upgrade while billing is unresolved', () => {
    render(<SchedulesPageWithProjects />);

    expect(screen.getByRole('status', { name: 'Loading schedule access' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Upgrade plan' })).toBeNull();
    expect(schedulePageProps).not.toHaveBeenCalled();
  });

  it('renders schedules with the resolved subscription tier', () => {
    billing.state = {
      subscription: { tier: 'enterprise' },
      isLoading: false,
      initialized: true,
    };

    render(<SchedulesPageWithProjects />);

    expect(schedulePageProps).toHaveBeenCalledWith(
      expect.objectContaining({ subscriptionTier: 'enterprise' }),
    );
  });

  it('opens the run chat by its id, not a new chat with the instructions typed in', () => {
    billing.state = { subscription: { tier: 'premium' }, isLoading: false, initialized: true };

    render(<SchedulesPageWithProjects />);
    const props = schedulePageProps.mock.calls.at(-1)?.[0] as {
      onOpenChat: (conversationId: string) => void;
    };
    props.onOpenChat('5f2d9c1e-8a4b-4c3d-9e2f-1a2b3c4d5e6f');

    expect(routerPush).toHaveBeenCalledWith('/chat/5f2d9c1e-8a4b-4c3d-9e2f-1a2b3c4d5e6f');
  });

  it('keeps the local routine draft mounted while cloud billing becomes ready', () => {
    const { rerender } = render(<SchedulesPageWithProjects />);
    const draft = screen.getByRole('textbox', { name: 'Local routine draft' });
    fireEvent.change(draft, { target: { value: 'Summarize this folder' } });
    expect(schedulePageProps).not.toHaveBeenCalled();

    billing.state = {
      subscription: { tier: 'premium' },
      isLoading: false,
      initialized: true,
    };
    rerender(<SchedulesPageWithProjects />);

    expect(screen.getByRole('textbox', { name: 'Local routine draft' })).toHaveValue(
      'Summarize this folder',
    );
    expect(screen.queryByRole('status', { name: 'Loading schedule access' })).toBeNull();
    expect(schedulePageProps).toHaveBeenCalled();
  });
});

// WEB-SCHEDULE-PROMPT-IN-URL-01
describe('SchedulesPageWithProjects prompt handoff', () => {
  const prompt = 'Summarise the overnight support tickets';
  type HandoffProps = { draftPrompt: string | null; onDraftPromptSeeded: () => void };
  const lastProps = () => schedulePageProps.mock.calls.at(-1)?.[0] as HandoffProps;

  beforeEach(() => {
    navigation.search = new URL(scheduleFromPromptHref(prompt), 'https://agi.invalid').search;
  });

  it('hands the prompt to the form and lets it go once the form has it', () => {
    billing.state = { subscription: { tier: 'premium' }, isLoading: false, initialized: true };

    const { rerender } = render(<SchedulesPageWithProjects />);

    expect(lastProps().draftPrompt).toBe(prompt);
    act(() => lastProps().onDraftPromptSeeded());
    rerender(<SchedulesPageWithProjects />);
    expect(lastProps().draftPrompt).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
  });

  it('takes the prompt out of session storage while the entitlement view still shows', () => {
    const { unmount } = render(<SchedulesPageWithProjects />);

    expect(screen.getByRole('status', { name: 'Loading schedule access' })).toBeInTheDocument();
    expect(window.sessionStorage.length).toBe(0);
    unmount();
    expect(window.sessionStorage.length).toBe(0);
  });

  it('still seeds the form once billing resolves after the prompt was taken', () => {
    const { rerender } = render(<SchedulesPageWithProjects />);
    billing.state = { subscription: { tier: 'premium' }, isLoading: false, initialized: true };
    rerender(<SchedulesPageWithProjects />);

    expect(lastProps().draftPrompt).toBe(prompt);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('leaves nothing in session storage on a plan that cannot create schedules', () => {
    billing.state = { subscription: { tier: 'free' }, isLoading: false, initialized: true };

    const { unmount } = render(<SchedulesPageWithProjects />);

    expect(window.sessionStorage.length).toBe(0);
    unmount();
    expect(window.sessionStorage.length).toBe(0);
  });

  it('keeps the prompt through Strict Mode double effects', () => {
    billing.state = { subscription: { tier: 'premium' }, isLoading: false, initialized: true };

    render(
      <StrictMode>
        <SchedulesPageWithProjects />
      </StrictMode>,
    );

    expect(lastProps().draftPrompt).toBe(prompt);
    expect(window.sessionStorage.length).toBe(0);
  });
});

describe('SchedulesPageWithProjects shared schedule', () => {
  it('drops fromShare from the address once the schedule is saved', () => {
    navigation.search = 'fromShare=abc&schedule=s1';
    billing.state = { subscription: { tier: 'premium' }, isLoading: false, initialized: true };
    render(<SchedulesPageWithProjects />);

    const [props] = schedulePageProps.mock.lastCall as [{ onSharedScheduleAdded: () => void }];
    act(() => props.onSharedScheduleAdded());

    expect(routerReplace).toHaveBeenCalledWith('/chat/schedules?schedule=s1', { scroll: false });
  });
});
