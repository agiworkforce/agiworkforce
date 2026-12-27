import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';

export function BackToChatRow() {
  return (
    <div
      data-testid="back-to-chat-row"
      className="flex h-12 shrink-0 items-center border-b border-border px-2"
    >
      <Link
        href="/chat"
        aria-label="Back to chat"
        className="inline-flex h-9 items-center gap-1 rounded-md pe-3 ps-2 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
      >
        <ChevronLeft aria-hidden className="h-5 w-5" />
        Chat
      </Link>
    </div>
  );
}
