'use client';

/** A part of the desk that could not be read, with the way to read it again. */
export function DeskLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col gap-2 p-4 text-sm">
      <p>{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="self-start rounded-lg border border-border px-3 py-1.5 hover:bg-muted"
      >
        Try again
      </button>
    </div>
  );
}
