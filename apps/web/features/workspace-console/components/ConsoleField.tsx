import type { CSSProperties, ReactNode } from 'react';

/** A console control under a name that stays on screen once something is typed. */
export function ConsoleField({
  label,
  style,
  children,
}: {
  label: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <label
      className="flex min-w-0 flex-col gap-1 text-xs"
      style={{ color: 'var(--text-2)', ...style }}
    >
      {label}
      {children}
    </label>
  );
}
