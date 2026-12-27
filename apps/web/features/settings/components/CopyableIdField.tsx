'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyableIdFieldProps {
  id: string;
  label: ReactNode;
  value: string | null;
  hint: string;
  copyLabel: string;
}

/**
 * A read-only identifier with a copy button. Extracted from the User ID row so
 * the Organization ID row beside it is the same control rather than a second
 * hand-styled copy of one.
 */
export function CopyableIdField({ id, label, value, hint, copyLabel }: CopyableIdFieldProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard access can be refused by permission or a non-secure context.
      // The value is selectable in the field either way, so failing quietly
      // beats an error about something the user can still do by hand.
    }
  }, [value]);

  return (
    <>
      <label
        htmlFor={id}
        style={{
          display: 'block',
          fontSize: 14,
          fontWeight: 500,
          color: 'var(--text-2)',
          marginBottom: 'var(--space-2)',
        }}
      >
        {label}
      </label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
        <input
          id={id}
          type="text"
          readOnly
          value={value ?? 'Not available'}
          style={{
            flex: 1,
            fontSize: 14,
            fontFamily: 'var(--mono)',
            padding: 'var(--space-2) var(--space-3)',
            background: 'var(--bg-base)',
            color: 'var(--text-3)',
            border: '1px solid var(--settings-border)',
            borderRadius: 'var(--radius-md)',
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        />
        <button
          type="button"
          onClick={() => void handleCopy()}
          disabled={!value}
          aria-label={copyLabel}
          title="Copy"
          className="h-[34px] w-[34px] pointer-coarse:h-11 pointer-coarse:w-11"
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 0,
            background: 'transparent',
            border: '1px solid var(--settings-border)',
            borderRadius: 'var(--radius-md)',
            color: copied ? 'var(--text-1)' : 'var(--text-3)',
            cursor: value ? 'pointer' : 'not-allowed',
            opacity: value ? 1 : 0.4,
            transition: 'color 0.15s',
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
        </button>
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-3)', margin: 'var(--space-2) 0 0' }}>{hint}</p>
    </>
  );
}
