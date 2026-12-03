export interface MarkdownMessage {
  role: string;
  content: string;
}

const SANDBOX_LINK = /\[([^\]\n]+)\]\(sandbox:[^)\s]*\)/g;

/**
 * Models write files they made as sandbox: links, which the chat shows as plain
 * names beside the file card. Outside the app the address leads nowhere, so a
 * copy or export keeps the name only.
 */
export function withoutSandboxLinks(content: string): string {
  return content.replace(SANDBOX_LINK, '$1');
}

export function conversationAsMarkdown(
  title: string,
  messages: readonly MarkdownMessage[],
): string {
  const body = messages
    .map((message) => {
      const heading = message.role === 'user' ? 'You' : 'Assistant';
      return `## ${heading}\n\n${withoutSandboxLinks(message.content)}`;
    })
    .join('\n\n');
  return [`# ${title}`, '', body].join('\n').trim();
}

export async function copyConversationMarkdown(
  title: string,
  messages: readonly MarkdownMessage[],
  write: (text: string) => Promise<void> = (text) => navigator.clipboard.writeText(text),
): Promise<void> {
  await write(conversationAsMarkdown(title, messages));
}
