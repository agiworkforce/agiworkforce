import { useRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoxMove } from '../use-box-move';

let top = 0;
const animate = vi.fn();
let reducedMotion = false;

function Box({ onStartPage }: { onStartPage: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { leave } = useBoxMove(ref, onStartPage);
  return (
    <div ref={ref} data-testid="box">
      <button type="button" onClick={leave}>
        Send
      </button>
    </div>
  );
}

beforeEach(() => {
  top = 380;
  reducedMotion = false;
  animate.mockClear();
  HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ top }) as DOMRect,
  );
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useBoxMove', () => {
  it('slides the box from the start page to its place in the chat in 200 ms', () => {
    const { rerender } = render(<Box onStartPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    top = 808;
    rerender(<Box onStartPage={false} />);
    expect(screen.getByTestId('box')).toBeInTheDocument();
    expect(animate).toHaveBeenCalledExactlyOnceWith(
      [{ transform: 'translateY(-428px)' }, { transform: 'none' }],
      expect.objectContaining({ duration: 200 }),
    );
  });

  it('is there at once for somebody who switched motion off', () => {
    reducedMotion = true;
    const { rerender } = render(<Box onStartPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    top = 808;
    rerender(<Box onStartPage={false} />);
    expect(animate).not.toHaveBeenCalled();
  });

  it('does not move a chat that was opened from the list', () => {
    const { rerender } = render(<Box onStartPage />);
    top = 808;
    rerender(<Box onStartPage={false} />);
    expect(animate).not.toHaveBeenCalled();
  });
});
