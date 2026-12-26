import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ArtifactTitleField } from './ArtifactTitleField';

function Field() {
  const [title, setTitle] = useState('Test page');
  const [editing, setEditing] = useState(false);
  return (
    <ArtifactTitleField
      title={title}
      editing={editing}
      canRename
      onStartEditing={() => setEditing(true)}
      onRename={setTitle}
      onDone={() => setEditing(false)}
    />
  );
}

describe('ArtifactTitleField', () => {
  it('selects the whole name again after an abandoned edit, so typing replaces it', async () => {
    const user = userEvent.setup();
    render(<Field />);

    await user.click(screen.getByTestId('artifact-title'));
    await user.keyboard('something else{Escape}');
    expect(screen.getByTestId('artifact-title').textContent).toBe('Test page');

    await user.click(screen.getByTestId('artifact-title'));
    const input = screen.getByTestId('artifact-title-input') as HTMLInputElement;
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 'Test page'.length]);

    await user.keyboard('new{Enter}');
    expect(screen.getByTestId('artifact-title').textContent).toBe('new');
  });

  it('keeps the name when the box is left empty, and selects it the next time', async () => {
    const user = userEvent.setup();
    render(<Field />);

    await user.click(screen.getByTestId('artifact-title'));
    await user.clear(screen.getByTestId('artifact-title-input'));
    await user.keyboard('{Enter}');
    await user.click(screen.getByTestId('artifact-title'));
    const input = screen.getByTestId('artifact-title-input') as HTMLInputElement;
    expect(input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0)).toBe('Test page');
  });
});
