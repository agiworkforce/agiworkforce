import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CloudApprovalCard } from './CloudApprovalCard';
import { LOCAL_APPROVAL_CONFIRM_HINT_MS, LocalApprovalCard } from './LocalApprovalCard';
import { LOCAL_CODE_COPY, type LocalApproval } from '../local-code';
import { PROMPT_KEY_GUARD_MS } from '../prompt-keys';

const approval = {
  turnId: 'turn-1',
  requestId: 'ask-1',
  kind: 'Exec',
  summary: 'Allow this command?',
  detail: '',
  command: 'pnpm build',
  riskLevel: 'high',
  reversible: false,
} satisfies LocalApproval;

function renderCard(waiting = 0, overrides: Partial<LocalApproval> = {}) {
  const onDecide = vi.fn(async () => {});
  const shown = { ...approval, ...overrides };
  render(
    <div>
      <textarea aria-label="Composer" />
      <LocalApprovalCard
        approval={shown}
        folder="/work/orders-api"
        waiting={waiting}
        allDecisions
        onDecide={onDecide}
      />
    </div>,
  );
  return onDecide;
}

const pastTheGuard = () => act(() => vi.advanceTimersByTime(PROMPT_KEY_GUARD_MS));

describe('LocalApprovalCard keyboard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('denies on Escape when it is the only pending approval', () => {
    const onDecide = renderCard();
    pastTheGuard();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onDecide).toHaveBeenCalledWith(approval, 'deny');
  });

  it.each([{ metaKey: true }, { ctrlKey: true }])('allows once on Enter with %o', (modifier) => {
    const onDecide = renderCard();
    pastTheGuard();
    fireEvent.keyDown(document.body, { key: 'Enter', ...modifier });
    expect(onDecide).toHaveBeenCalledTimes(1);
    expect(onDecide).toHaveBeenCalledWith(approval, 'approve_once');
  });

  it('never allows on Enter alone', () => {
    const onDecide = renderCard();
    pastTheGuard();
    fireEvent.keyDown(screen.getByTestId('local-approval'), { key: 'Enter' });
    expect(onDecide).not.toHaveBeenCalled();
  });

  it('leaves the keys to the message box while the reader is in it', () => {
    const onDecide = renderCard();
    pastTheGuard();
    const composer = screen.getByRole('textbox', { name: 'Composer' });
    fireEvent.keyDown(composer, { key: 'Escape' });
    fireEvent.keyDown(composer, { key: 'Enter', metaKey: true });
    fireEvent.keyDown(composer, { key: 'Enter', ctrlKey: true });
    expect(onDecide).not.toHaveBeenCalled();
  });

  it('is not answered by a key pressed as it appears, or by one held down since before', () => {
    const onDecide = renderCard();
    fireEvent.keyDown(document.body, { key: 'Enter', metaKey: true });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    pastTheGuard();
    fireEvent.keyDown(document.body, { key: 'Enter', metaKey: true, repeat: true });
    expect(onDecide).not.toHaveBeenCalled();
  });

  it('answers only from inside the card while more approvals wait', () => {
    const onDecide = renderCard(2);
    pastTheGuard();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'Enter', metaKey: true });
    expect(onDecide).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByRole('button', { name: 'Allow once' }), { key: 'Escape' });
    expect(onDecide).toHaveBeenCalledWith(approval, 'deny');
  });

  it('does not take the focus from where the reader is', () => {
    render(<textarea aria-label="Elsewhere" />);
    const elsewhere = screen.getByRole('textbox', { name: 'Elsewhere' });
    elsewhere.focus();
    renderCard();
    expect(elsewhere).toHaveFocus();
  });
});

describe('LocalApprovalCard answers', () => {
  const openMenu = async () => {
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'More answers' }));
    await screen.findByRole('menu');
    return user;
  };

  it('keeps two answers on the card and explains the rest in the menu', async () => {
    const onDecide = renderCard(0, { proposedCommandPrefix: ['pnpm', 'build'] });
    expect(screen.queryByRole('button', { name: 'Allow for this chat' })).toBeNull();

    const user = await openMenu();
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^Allow for this chat.*any that starts with it/),
      expect.stringMatching(/^Always allow.*starts with "pnpm build".*in every folder/),
      expect.stringMatching(/^Deny and stop.*ends the turn/),
    ]);
    await user.click(screen.getByRole('menuitem', { name: /Deny and stop/ }));
    expect(onDecide).toHaveBeenCalledWith(expect.anything(), 'deny_and_stop');
  });

  it('closes the menu on Escape without denying', async () => {
    const onDecide = renderCard();
    const user = await openMenu();
    await user.keyboard('{Escape}');
    expect(onDecide).not.toHaveBeenCalled();
  });

  it('offers neither a rule the CLI did not propose nor a session grant it would not keep', async () => {
    renderCard(0, { sessionAllowSaved: false });
    await openMenu();
    expect(screen.getAllByRole('menuitem')).toHaveLength(1);
    expect(screen.getByRole('menuitem', { name: /Deny and stop/ })).toBeInTheDocument();
  });
});

describe('LocalApprovalCard words', () => {
  const card = () => screen.getByTestId('local-approval');

  it('leaves the permission word to the row under the message box', () => {
    renderCard(0, { askReason: 'permission_mode', agentMode: 'ask', riskLevel: 'medium' });
    expect(card()).toHaveTextContent('Runs in orders-api.');
    expect(card()).not.toHaveTextContent('Ask first');
    expect(card()).not.toHaveTextContent(/risk/i);
  });

  it('names no reason an older CLI did not give', () => {
    renderCard();
    expect(card()).not.toHaveTextContent('Asks because');
    expect(card()).toHaveTextContent('Runs in orders-api. Cannot be undone.');
  });

  it('says why it asks when the CLI said so', () => {
    renderCard(0, { askReason: 'outside_folder', agentMode: 'auto' });
    expect(card()).toHaveTextContent("Asks because it reaches files outside the chat's folder.");
  });

  it('brings the message box back from the other answers', async () => {
    const user = userEvent.setup();
    const onWrite = vi.fn();
    render(
      <LocalApprovalCard
        approval={approval}
        folder="/work/orders-api"
        waiting={0}
        allDecisions={false}
        onDecide={vi.fn(async () => {})}
        onWrite={onWrite}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'More answers' }));
    await user.click(await screen.findByRole('menuitem', { name: LOCAL_CODE_COPY.approvalWrite }));
    expect(onWrite).toHaveBeenCalledOnce();
  });

  it.each([
    ['git push --set-upstream origin main', 'Push to the remote repository?'],
    ['git push && rm -rf build', 'Run this command?'],
    ['pnpm build', 'Run this command?'],
  ])('titles %s as %s', (command, title) => {
    renderCard(0, { command });
    expect(screen.getByRole('group', { name: title })).toBeInTheDocument();
    expect(card()).toHaveTextContent(command);
  });

  it("keeps the CLI's own sentence when it warns of more than the title says", () => {
    renderCard(0, { summary: 'This command could be destructive. Allow it?' });
    expect(card()).toHaveTextContent('This command could be destructive.');
  });
});

describe('LocalApprovalCard while an answer is on its way', () => {
  function renderPending(error: string | null = null) {
    let finish: () => void = () => undefined;
    const onDecide = vi.fn(
      (_approval: LocalApproval, decision: string) =>
        new Promise<void>((resolve) => {
          if (decision === 'approve_once') finish = resolve;
          else resolve();
        }),
    );
    render(
      <LocalApprovalCard
        approval={approval}
        folder="/work"
        waiting={0}
        allDecisions
        error={error}
        onDecide={onDecide}
      />,
    );
    return { onDecide, finish: () => finish() };
  }

  it('holds the allow answers but keeps a denial one press away', async () => {
    const user = userEvent.setup();
    const { onDecide, finish } = renderPending();

    await user.click(screen.getByRole('button', { name: 'Allow once' }));

    expect(screen.getByRole('button', { name: 'Allow once' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Deny' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'More answers' }));
    expect(await screen.findByRole('menuitem', { name: /Allow for this chat/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.click(screen.getByRole('menuitem', { name: /Deny and stop/ }));
    expect(onDecide).toHaveBeenLastCalledWith(approval, 'deny_and_stop');

    await act(async () => finish());
    expect(screen.getByRole('button', { name: 'Allow once' })).toBeEnabled();
  });

  it('says where to answer once an allow has waited on the desktop dialog', async () => {
    vi.useFakeTimers();
    try {
      const { finish } = renderPending();
      fireEvent.click(screen.getByRole('button', { name: 'Allow once' }));
      expect(screen.queryByText(LOCAL_CODE_COPY.approvalConfirmHere)).toBeNull();

      act(() => vi.advanceTimersByTime(LOCAL_APPROVAL_CONFIRM_HINT_MS));
      expect(screen.getByRole('status')).toHaveTextContent(LOCAL_CODE_COPY.approvalConfirmHere);

      await act(async () => finish());
      expect(screen.queryByText(LOCAL_CODE_COPY.approvalConfirmHere)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows why its own last answer was not sent', () => {
    renderPending('You chose Cancel for this request at this computer.');
    expect(screen.getByRole('alert')).toHaveTextContent('You chose Cancel');
  });
});

describe('CloudApprovalCard', () => {
  it('shows the reason the server gave and sends a yes or a no', () => {
    const onDecide = vi.fn();
    const asked = {
      turnId: 'turn-1',
      stepIndex: 2,
      command: 'pnpm install',
      reason: 'This command installs packages.',
      goal: 'Fix the build',
    };
    render(<CloudApprovalCard approval={asked} waiting={0} busy={false} onDecide={onDecide} />);
    expect(screen.getByTestId('cloud-approval')).toHaveTextContent(asked.reason);
    expect(screen.queryByRole('button', { name: 'More answers' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deny' }));
    expect(onDecide.mock.calls).toEqual([
      [asked, 'approve'],
      [asked, 'reject'],
    ]);
  });
});
