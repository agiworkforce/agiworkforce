import { describe, expect, it, vi } from 'vitest';
import { conversationAsMarkdown, copyConversationMarkdown } from './conversation-markdown';

describe('Copy as Markdown on the public window', () => {
  it('copies the chat as Markdown', async () => {
    const write = vi.fn(async (_text: string) => undefined);
    const messages = [
      { role: 'user', content: 'Draft a plan' },
      { role: 'assistant', content: "Here's the plan. Edit any step, then start or cancel it." },
    ];

    await copyConversationMarkdown('Domain strategy', messages, write);

    expect(write).toHaveBeenCalledWith(conversationAsMarkdown('Domain strategy', messages));
    expect(write.mock.calls[0]?.[0]).toContain('# Domain strategy');
    expect(write.mock.calls[0]?.[0]).toContain('## You');
    expect(write.mock.calls[0]?.[0]).toContain('Draft a plan');
    expect(write.mock.calls[0]?.[0]).toContain('## Assistant');
    expect(write.mock.calls[0]?.[0]).toContain(
      "Here's the plan. Edit any step, then start or cancel it.",
    );
  });

  it('keeps the name of a file the model linked inside its sandbox, not the address', () => {
    const markdown = conversationAsMarkdown('Budget', [
      {
        role: 'assistant',
        content: 'Created [budget.xlsx](sandbox:/api/files/502365be) with the values.',
      },
    ]);
    expect(markdown).toContain('Created budget.xlsx with the values.');
    expect(markdown).not.toContain('sandbox:');
  });

  it('leaves ordinary links alone', () => {
    const markdown = conversationAsMarkdown('Links', [
      { role: 'assistant', content: 'See [the docs](https://example.com/docs).' },
    ]);
    expect(markdown).toContain('[the docs](https://example.com/docs)');
  });
});
