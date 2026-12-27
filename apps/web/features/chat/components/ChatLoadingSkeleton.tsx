import { Spinner } from '@agiworkforce/ui';

/** The wait for the code of a chat in a window without the list, such as Quick Ask. */
export function ChatLoadingSkeleton() {
  return (
    <div aria-busy="true" className="fixed inset-0 flex items-center justify-center">
      <Spinner
        size="lg"
        aria-label="Loading chat"
        className="text-[var(--chat-loading-indicator)]"
      />
    </div>
  );
}
