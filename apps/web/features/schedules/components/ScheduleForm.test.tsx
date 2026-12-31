import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import i18n from '@/app/i18n/index';
import { INITIAL_SCHEDULE_DRAFT } from '../lib/schedule-form';
import type { ScheduleDraft } from '../types';
import { ScheduleForm } from './ScheduleForm';

type UseConnectorsModule = typeof import('@/features/connectors/hooks/use-connectors');

vi.mock('@/features/connectors/hooks/use-connectors', async (importOriginal) => ({
  ...(await importOriginal<UseConnectorsModule>()),
  useConnectors: () => ({
    connectedIds: new Set<string>(),
    customNames: {},
    toolConnectorIds: {},
    loading: false,
    error: null,
    retry: vi.fn(),
  }),
}));

function renderForm(
  patch: Partial<ScheduleDraft>,
  onChange = vi.fn(),
  agentOptions: ComponentProps<typeof ScheduleForm>['agentOptions'] = [],
  sweepIntervalMs = 15 * 60_000,
  submitError: ComponentProps<typeof ScheduleForm>['submitError'] = null,
) {
  render(
    <ScheduleForm
      draft={{ ...INITIAL_SCHEDULE_DRAFT, ...patch }}
      errors={{}}
      submitError={submitError}
      saving={false}
      isEdit={false}
      creditsUsed={null}
      sweepIntervalMs={sweepIntervalMs}
      modelOptions={[{ value: 'auto', label: 'Auto' }]}
      agentOptions={agentOptions}
      onChange={onChange}
      onSubmit={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  return onChange;
}

describe('ScheduleForm in the language of the reader', () => {
  it('names every field, choice and button in it', async () => {
    const english = i18n.getResourceBundle('en', 'chat').taskForm as Record<string, string>;
    await i18n.changeLanguage('es');
    try {
      const own = i18n.getResourceBundle('es', 'chat').taskForm as Record<string, string>;
      const translated = Object.keys(english).filter((id) => english[id] !== own[id]);
      expect(translated.length).toBeGreaterThan(50);

      for (const recurrence of [
        'once',
        'weekly',
        'monthly',
        'interval',
        'custom',
        'rrule',
      ] as const) {
        renderForm({ recurrence, monitor: recurrence === 'once', projectId: 'p-1' });
      }

      const names = [
        ...document.querySelectorAll('label, legend, option, summary, h3, button'),
      ].map((element) => element.textContent?.trim());
      expect(names.filter((name) => translated.some((id) => english[id] === name))).toEqual([]);
      expect(names).toContain('Nombre de la tarea');
      expect(screen.getByRole('button', { name: 'lunes' })).toHaveTextContent('lun');
    } finally {
      await i18n.changeLanguage('en');
    }
  });
});

describe('ScheduleForm missed runs', () => {
  it('says a one-time task more than a day late is paused, and says it for no other', () => {
    renderForm({ recurrence: 'once' });
    expect(screen.getByText(/Missed runs appear in the run history\./)).toHaveTextContent(
      'A one-time task that is more than a day late is paused instead of run.',
    );
  });

  it('keeps the plain sentence for a repeating task', () => {
    renderForm({ recurrence: 'daily' });
    expect(screen.getByText(/Missed runs appear in the run history\./)).not.toHaveTextContent(
      'one-time',
    );
  });
});

describe('ScheduleForm scroll area', () => {
  it('holds the invisible checkboxes of its switches, so they never stretch the window', () => {
    renderForm({ recurrence: 'daily' });

    const hidden = document.querySelectorAll('form input[type="checkbox"][aria-hidden="true"]');
    expect(hidden.length).toBeGreaterThan(0);
    for (const input of hidden) expect(input.closest('form > .relative')).not.toBeNull();
  });
});

describe('ScheduleForm end date', () => {
  it('offers an optional end date for a recurring schedule and writes it to the expiry', () => {
    const onChange = renderForm({ recurrence: 'daily', timezone: 'UTC' });

    const endDate = screen.getByLabelText('End date (optional)');
    expect(endDate).toHaveAttribute('type', 'datetime-local');
    expect(endDate).toHaveAccessibleDescription(/No run starts after this/);

    fireEvent.change(endDate, { target: { value: '2027-01-31T09:00' } });
    expect(onChange).toHaveBeenCalledWith({ expiresLocal: '2027-01-31T09:00' });
  });

  it('shows the end date once, outside the execution limits', () => {
    renderForm({ recurrence: 'weekly' });

    expect(screen.getAllByLabelText(/End date|Expire/)).toHaveLength(1);
    expect(screen.getByText('Run limits').closest('details')).not.toContainElement(
      screen.getByLabelText('End date (optional)'),
    );
  });

  it('hides the end date for a one-time run that has none', () => {
    renderForm({ recurrence: 'once', expiresLocal: '' });

    expect(screen.queryByLabelText('End date (optional)')).not.toBeInTheDocument();
  });

  it('keeps a saved end date visible on a one-time run so it is never sent unseen', () => {
    renderForm({ recurrence: 'once', expiresLocal: '2027-01-31T09:00' });

    expect(screen.getByLabelText('End date (optional)')).toHaveValue('2027-01-31T09:00');
  });
});

describe('ScheduleForm agent choice', () => {
  const agents = [
    { id: 'a1', name: 'Release notes', description: 'Drafts notes from merged work.' },
    { id: 'a2', name: 'Triage', description: '' },
  ];

  it('describes the chosen agent in one line under the select', () => {
    renderForm({ agentId: 'a1' }, vi.fn(), agents);

    const select = screen.getByLabelText('Run as agent');
    expect(select).toHaveValue('a1');
    expect(select).toHaveAccessibleDescription(/Drafts notes from merged work\./);
  });

  it('shows no description line for no agent or an agent without one', () => {
    renderForm({ agentId: 'a2' }, vi.fn(), agents);

    expect(screen.queryByText('Drafts notes from merged work.')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Run as agent')).toHaveAccessibleDescription(
      /^Uses the agent['’]s instructions, files, tools and connectors\./,
    );
  });
});

describe('ScheduleForm access guidance', () => {
  it('does not promise connector selection while connectors are unavailable', () => {
    renderForm({});

    expect(screen.getByText('Connectors for scheduled runs are coming soon.')).toBeInTheDocument();
    expect(screen.queryByText(/which connectors it can use/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Connect one' })).not.toBeInTheDocument();
  });

  it.each([false, true])('describes optional chat access when selected=%s', (recentChats) => {
    const sources = { ...INITIAL_SCHEDULE_DRAFT.sources, recentChats };
    const onChange = renderForm({ sources });
    const recent = screen.getByRole('checkbox', { name: 'Recent chats' });

    expect(recent).toHaveAttribute('aria-checked', String(recentChats));
    expect(screen.getByLabelText('Task instructions')).toHaveAccessibleDescription(
      /Write it so it stands alone\. Recent chats are used only if you pick them below\./,
    );
    expect(screen.queryByText(/Scheduled runs do not see your chats/)).not.toBeInTheDocument();
    fireEvent.click(recent);
    expect(onChange).toHaveBeenCalledWith({ sources: { ...sources, recentChats: !recentChats } });
  });
});

describe('ScheduleForm monitor', () => {
  it('asks for the page to watch up front, once, and writes it to the condition', () => {
    const onChange = renderForm({ monitor: true, recurrence: 'interval' });

    const page = screen.getByLabelText('Page to watch');
    expect(page).toHaveAttribute('type', 'url');
    expect(page).toHaveAccessibleDescription(/only when it changed/i);
    expect(screen.queryByLabelText('Only run when this page changes')).toBeNull();

    fireEvent.change(page, { target: { value: 'https://example.com/releases.atom' } });
    expect(onChange).toHaveBeenCalledWith({ conditionUrl: 'https://example.com/releases.atom' });
  });

  it('keeps the page condition under advanced options for a schedule that is not a monitor', () => {
    renderForm({ recurrence: 'daily' });

    expect(screen.queryByLabelText('Page to watch')).toBeNull();
    expect(screen.getByLabelText('Only run when this page changes')).toBeInTheDocument();
  });
});

// WEB-SCHEDULE-SWEEP-CADENCE-COPY-01: the form states the cadence the server reports.
describe('ScheduleForm sweep cadence', () => {
  it('states the hourly sweep the server reports and the floor that follows from it', () => {
    renderForm({ recurrence: 'interval', intervalUnit: 'hours' }, vi.fn(), [], 60 * 60_000);

    expect(
      screen.getByText('Checked once an hour, so the shortest interval is 1 hour.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Minutes' })).not.toBeInTheDocument();
  });

  it('offers Minutes when the sweep allows an interval under an hour', () => {
    renderForm({ recurrence: 'interval', intervalUnit: 'days' }, vi.fn(), [], 15 * 60_000);

    const unit = screen.getByLabelText<HTMLSelectElement>('Interval unit');
    expect([...unit.options].map((option) => option.textContent)).toEqual([
      'Minutes',
      'Hours',
      'Days',
    ]);
  });

  it('offers only Days when the server sweeps once a day', () => {
    renderForm({ recurrence: 'interval', intervalUnit: 'days' }, vi.fn(), [], 24 * 60 * 60_000);

    const unit = screen.getByLabelText<HTMLSelectElement>('Interval unit');
    expect([...unit.options].map((option) => option.value)).toEqual(['days']);
  });

  it('keeps the unit a saved schedule already uses even when the sweep no longer offers it', () => {
    renderForm({ recurrence: 'interval', intervalUnit: 'minutes' }, vi.fn(), [], 60 * 60_000);

    const unit = screen.getByLabelText<HTMLSelectElement>('Interval unit');
    expect(unit).toHaveValue('minutes');
    expect([...unit.options].map((option) => option.value)).toEqual(['minutes', 'hours', 'days']);
  });

  it('states a fifteen-minute sweep when that is what the server runs', () => {
    renderForm({ recurrence: 'custom' }, vi.fn(), [], 15 * 60_000);

    expect(
      screen.getByText(/Checked every 15 minutes; faster schedules aren['’]t accepted\./),
    ).toBeInTheDocument();
  });
});

describe('ScheduleForm save refusal', () => {
  const limitMessage =
    'Premium plans can have up to 10 active scheduled tasks. You have 10. Pause or delete one, or upgrade to add another.';

  it('shows a plan-limit refusal as the server states it, without pointing at the fields', () => {
    renderForm({}, vi.fn(), [], 15 * 60_000, { text: limitMessage, rejectedInput: false });

    expect(screen.getByRole('alert').textContent).toBe(limitMessage);
  });

  it('points at the fields when the server refused a value in them', () => {
    renderForm({}, vi.fn(), [], 15 * 60_000, {
      text: 'Choose a time in the future.',
      rejectedInput: true,
    });

    expect(screen.getByRole('alert').textContent).toBe(
      'Choose a time in the future. Review the fields below or retry.',
    );
  });
});
