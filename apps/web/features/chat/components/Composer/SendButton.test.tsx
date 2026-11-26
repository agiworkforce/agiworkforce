import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SendButton } from './SendButton';

function renderButton(props: Parameters<typeof SendButton>[0]) {
  return render(<SendButton {...props} />);
}

describe('SendButton · send mode', () => {
  it('renders the ArrowUp icon', () => {
    renderButton({ mode: 'send', onClick: vi.fn() });
    expect(screen.getByRole('button', { name: 'Send message' })).toBeInTheDocument();
  });

  it('is disabled when hasContent is false', () => {
    renderButton({ mode: 'send', hasContent: false, onClick: vi.fn() });
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('is enabled when hasContent is true and not disabled', () => {
    renderButton({ mode: 'send', hasContent: true, onClick: vi.fn() });
    expect(screen.getByRole('button')).not.toBeDisabled();
  });

  it('calls onClick when clicked', () => {
    const onClick = vi.fn();
    renderButton({ mode: 'send', hasContent: true, onClick });
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is disabled when external disabled prop is true', () => {
    renderButton({ mode: 'send', hasContent: true, disabled: true, onClick: vi.fn() });
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('shows spinner and is disabled while isSending', () => {
    renderButton({ mode: 'send', hasContent: true, isSending: true, onClick: vi.fn() });
    const btn = screen.getByRole('button');
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-label', 'Sending message…');
  });

  it('paints the neutral ink fill with a ground-coloured glyph when it has content and is enabled', () => {
    const { container } = renderButton({ mode: 'send', hasContent: true, onClick: vi.fn() });
    const btn = container.querySelector('button');
    expect(btn?.className).toContain('bg-[var(--chat-text-primary)]');
    expect(btn?.className).toContain('text-[var(--chat-bg)]');
    expect(btn?.className).not.toContain('chat-accent-primary');
  });

  it('applies muted bg class when no content', () => {
    const { container } = renderButton({ mode: 'send', hasContent: false, onClick: vi.fn() });
    const btn = container.querySelector('button');
    expect(btn?.className).toContain('bg-muted');
  });

  it('does not call onClick when button is disabled', () => {
    const onClick = vi.fn();
    renderButton({ mode: 'send', hasContent: false, onClick });
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('SendButton · stop mode', () => {
  it('renders with stop aria-label', () => {
    renderButton({ mode: 'stop', onClick: vi.fn() });
    expect(screen.getByRole('button', { name: 'Stop the current response' })).toBeInTheDocument();
  });

  it('is always enabled regardless of hasContent', () => {
    renderButton({ mode: 'stop', hasContent: false, onClick: vi.fn() });
    expect(screen.getByRole('button')).not.toBeDisabled();
  });

  it('calls onClick when clicked', () => {
    const onClick = vi.fn();
    renderButton({ mode: 'stop', onClick });
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('uses a neutral fill, never a solid red button', () => {
    const { container } = renderButton({ mode: 'stop', onClick: vi.fn() });
    const btn = container.querySelector('button');
    expect(btn?.className).toContain('bg-foreground');
    expect(btn?.className).not.toContain('bg-red-500');
    expect(btn?.className).not.toContain('shadow-red-500');
  });

  it('matches the send control shape: rounded-full, same size, a square glyph', () => {
    const { container } = renderButton({ mode: 'stop', onClick: vi.fn() });
    const btn = container.querySelector('button');
    expect(btn?.className).toContain('rounded-full');
    expect(btn?.className).toContain('sm:h-9 sm:w-9');
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('has title "Stop generation"', () => {
    renderButton({ mode: 'stop', onClick: vi.fn() });
    const btn = screen.getByRole('button');
    expect(btn).toHaveAttribute('title', 'Stop generation');
  });
});

describe('SendButton · queue mode', () => {
  it('is labelled Send update (R3-2)', () => {
    renderButton({ mode: 'queue', onClick: vi.fn() });
    expect(screen.getByRole('button', { name: 'Send update' })).toBeInTheDocument();
  });

  it('is enabled when not externally disabled', () => {
    renderButton({ mode: 'queue', onClick: vi.fn() });
    expect(screen.getByRole('button')).not.toBeDisabled();
  });

  it('is disabled when external disabled prop is true', () => {
    renderButton({ mode: 'queue', disabled: true, onClick: vi.fn() });
    expect(screen.getByRole('button')).toBeDisabled();
  });

  it('calls onClick when clicked', () => {
    const onClick = vi.fn();
    renderButton({ mode: 'queue', onClick });
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('uses the same neutral ink fill as Send, not a brand accent', () => {
    const { container } = renderButton({ mode: 'queue', onClick: vi.fn() });
    const btn = container.querySelector('button');
    expect(btn?.className).toContain('bg-[var(--chat-text-primary)]');
    expect(btn?.className).toContain('text-[var(--chat-bg)]');
    expect(btn?.className).not.toContain('chat-accent-primary');
    expect(btn?.className).not.toContain('bg-amber');
  });

  it('falls back to theme tokens when disabled, not a translucent brand fill', () => {
    const { container } = renderButton({ mode: 'queue', disabled: true, onClick: vi.fn() });
    const btn = container.querySelector('button');
    expect(btn?.className).toContain('bg-muted');
    expect(btn?.className).toContain('text-muted-foreground');
    expect(btn?.className).not.toContain('text-white/70');
  });

  it('says when the update is delivered', () => {
    renderButton({ mode: 'queue', onClick: vi.fn() });
    const btn = screen.getByRole('button');
    expect(btn).toHaveAttribute('title', 'Delivered when the current reply finishes');
  });
});

describe('SendButton · button type', () => {
  it.each(['send', 'stop', 'queue'] as const)(
    'renders type="button" in %s mode to prevent accidental form submission',
    (mode) => {
      const { container } = renderButton({ mode, hasContent: true, onClick: vi.fn() });
      const btn = container.querySelector('button');
      expect(btn).toHaveAttribute('type', 'button');
    },
  );

  it('gives the Send update control a 44px coarse-pointer height', () => {
    renderButton({ mode: 'queue', hasContent: true, onClick: vi.fn() });
    expect(screen.getByRole('button')).toHaveClass('pointer-coarse:h-11');
  });

  it.each(['send', 'stop'] as const)(
    'expands the %s control to a 44px coarse-pointer target',
    (mode) => {
      renderButton({ mode, hasContent: true, onClick: vi.fn() });
      expect(screen.getByRole('button')).toHaveClass('pointer-coarse:h-11', 'pointer-coarse:w-11');
    },
  );
});
