import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { DragDropOverlay } from '../DragDropOverlay';

function files(): { files: File[]; types: string[] } {
  return { files: [new File(['notes'], 'notes.txt', { type: 'text/plain' })], types: ['Files'] };
}

function renderPage(onDrop = vi.fn()) {
  render(
    <>
      <DragDropOverlay onDrop={onDrop} />
      <div data-testid="page">Chat page</div>
      <div data-testid="sources" data-file-drop-zone="">
        Project sources
      </div>
    </>,
  );
  return onDrop;
}

describe('the chat drop overlay and a project drop zone', () => {
  it('leaves a file dropped on a project zone to that zone', () => {
    const onDrop = renderPage();
    const zone = screen.getByTestId('sources');

    fireEvent.dragEnter(zone, { dataTransfer: files() });
    fireEvent.dragOver(zone, { dataTransfer: files() });
    expect(screen.queryByText(/drop/i)).toBeNull();
    fireEvent.drop(zone, { dataTransfer: files() });

    expect(onDrop).not.toHaveBeenCalled();
  });

  it('still attaches a file dropped anywhere else on the page', () => {
    const onDrop = renderPage();

    fireEvent.dragEnter(screen.getByTestId('page'), { dataTransfer: files() });
    fireEvent.drop(screen.getByTestId('page'), { dataTransfer: files() });

    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(onDrop.mock.calls[0]![0][0].name).toBe('notes.txt');
  });
});
