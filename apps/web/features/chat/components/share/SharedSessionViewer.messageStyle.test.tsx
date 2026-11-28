import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SharedSessionViewer, type SharedSession } from './SharedSessionViewer';

const SESSION: SharedSession = {
  title: 'Shared chat',
  messages: [
    { role: 'user', content: 'Summarize this plan.' },
    {
      role: 'assistant',
      content: 'The next step is ready.',
      tool_calls: [{ tool_name: 'web_search' }],
    },
  ],
  total_messages: 2,
  expires_at: '2026-08-01T00:00:00.000Z',
  created_at: '2026-07-01T00:00:00.000Z',
};

describe('SharedSessionViewer message styling', () => {
  it('draws the person in a bubble and the assistant as plain text, like the live chat', () => {
    const { container } = render(<SharedSessionViewer session={SESSION} token="tok" signedIn />);

    const user = container.querySelector('[data-role="user"]')!;
    const assistant = container.querySelector('[data-role="assistant"]')!;

    expect(user).toHaveClass('user-bubble');
    expect(assistant).not.toHaveClass('user-bubble');
    expect(assistant.className).not.toMatch(/\bbg-muted\b|\brounded-/);
    expect(assistant.className).not.toMatch(/\bpx-|\bpy-/);
    expect(assistant).toHaveClass('message-text');
    expect(user).toHaveClass('message-text');
  });
});
