import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ConversationTitleMenu } from '../ConversationTitleMenu';

afterEach(cleanup);

function renderMenu(agiWork: boolean) {
  render(
    <ConversationTitleMenu
      title="Pricing research"
      agiWork={agiWork}
      projects={[]}
      onRename={vi.fn()}
      onDelete={vi.fn()}
    />,
  );
}

// ChatGPT tags a task inline in the header after the title; that suffix
// is the only thing telling a task apart from a chat on the shared chat route.
describe('conversation title task badge', () => {
  it('suffixes the title of a chat that ran a task', () => {
    renderMenu(true);

    expect(screen.getByRole('button', { name: 'Conversation options' }).textContent).toBe(
      'Pricing research · Task',
    );
  });

  it('leaves an ordinary chat title alone', () => {
    renderMenu(false);

    expect(screen.getByRole('button', { name: 'Conversation options' }).textContent).toBe(
      'Pricing research',
    );
  });
});
