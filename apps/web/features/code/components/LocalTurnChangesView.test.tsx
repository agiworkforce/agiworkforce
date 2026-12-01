import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LocalTurnChangesView } from './LocalTurnChangesView';

const DIFF = [
  'diff --git a/hello.py b/hello.py',
  'new file mode 100644',
  '--- /dev/null',
  '+++ b/hello.py',
  '@@ -0,0 +1,2 @@',
  '+a = 0',
  '+print(a)',
].join('\n');

const changes = {
  unifiedDiff: DIFF,
  paths: ['hello.py'],
  changes: { 'hello.py': 'created' as const },
};

describe('LocalTurnChangesView', () => {
  it('counts the lines a file gained and lost in its row', () => {
    render(<LocalTurnChangesView changes={changes} workspace="/work/app" />);

    expect(
      screen.getByRole('button', { name: /hello\.py/, description: '2 added, 0 removed' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('offers Undo only where the session can rewind', async () => {
    const user = userEvent.setup();
    const onUndo = vi.fn();
    render(<LocalTurnChangesView changes={changes} workspace="/work/app" onUndo={onUndo} />);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });
});
