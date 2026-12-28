import type { ReactNode } from 'react';

const CODE_SPAN = /`([^`\n]+)`/gu;

export function InlineCode({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-md bg-[var(--chat-surface-hover)] wrap-anywhere px-1.5 py-0.5 font-mono text-[13px] text-[var(--chat-text-primary)]">
      {children}
    </code>
  );
}

/** A line of prose that is not a whole Markdown document, with its code set as the answer sets it. */
export function TextWithCode({ text }: { text: string }) {
  return text
    .split(CODE_SPAN)
    .map((part, index) => (index % 2 === 1 ? <InlineCode key={index}>{part}</InlineCode> : part));
}

/** The same line for a name that is read aloud. */
export function withoutCodeMarks(text: string): string {
  return text.replace(CODE_SPAN, '$1');
}
