import { fireEvent, render, screen } from '@testing-library/react';
import { PanelRight } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { HeaderCountButton } from './HeaderCountButton';

function draw(props: Partial<Parameters<typeof HeaderCountButton>[0]> = {}) {
  const onToggle = vi.fn();
  render(
    <HeaderCountButton
      icon={PanelRight}
      label="Open sources panel"
      title="Research sources"
      open={false}
      onToggle={onToggle}
      {...props}
    />,
  );
  return { button: screen.getByRole('button', { name: 'Open sources panel' }), onToggle };
}

describe('HeaderCountButton', () => {
  it('stands the count beside the icon, inside the button', () => {
    const { button } = draw({ count: 2 });

    const count = screen.getByText('2');
    expect(button).toContainElement(count);
    expect(count.className).not.toMatch(/absolute|bg-/);
  });

  it('writes no more than 99+', () => {
    draw({ count: 140 });

    expect(screen.getByText('99+')).toBeInTheDocument();
  });

  it('shows no count when there is nothing and while the panel is open', () => {
    expect(draw({ count: 0 }).button).toHaveTextContent('');
    draw({ count: 3, open: true, label: 'Close sources panel' });

    expect(screen.queryByText('3')).not.toBeInTheDocument();
  });

  it('opens the panel', () => {
    const { button, onToggle } = draw();

    fireEvent.click(button);

    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
