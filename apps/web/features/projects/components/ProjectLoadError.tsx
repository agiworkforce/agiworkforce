'use client';

export interface ProjectLoadErrorProps {
  message: string;
  onRetry: () => void;
  testId?: string;
}

export function ProjectLoadError({ message, onRetry, testId }: ProjectLoadErrorProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 'var(--space-3)',
        padding: 'var(--space-7) 0',
      }}
    >
      <p
        role="alert"
        style={{ fontSize: 12, color: 'var(--agi-ink-2)', textAlign: 'center', margin: 0 }}
      >
        {message}
      </p>
      <button
        type="button"
        data-testid={testId}
        onClick={onRetry}
        style={{
          padding: 'var(--space-2) var(--space-4)',
          borderRadius: 'var(--corner-control)',
          border: '1px solid var(--agi-rule-strong)',
          background: 'transparent',
          color: 'var(--agi-ink-2)',
          fontSize: 12,
          fontWeight: 500,
          cursor: 'pointer',
        }}
      >
        Retry
      </button>
    </div>
  );
}
