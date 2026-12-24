import type { ReactNode } from 'react';
import { Prose, Stack } from '../../system';

export interface NoteItem {
  title: string;
  body: ReactNode;
}

export function NoteList({ items }: { items: readonly NoteItem[] }) {
  return (
    <Stack gap="loose">
      {items.map((item) => (
        <Stack gap="tight" key={item.title}>
          <h3 className="agi-ds-h3">{item.title}</h3>
          <Prose size="sm">{item.body}</Prose>
        </Stack>
      ))}
    </Stack>
  );
}
