import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { VoiceEntryButton } from './VoiceEntryButton';
import { PHONE_TOUCH_HIT_AREA_CLASS } from './touchHitArea';

describe('VoiceEntryButton', () => {
  it('keeps its drawn size and widens only its touch area on a phone', () => {
    render(<VoiceEntryButton onStart={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'Start voice mode' });
    expect(button).toHaveClass('relative', 'h-9', 'w-9', 'min-h-0');
    // D-1: a plain glyph at rest; only Send is a filled button.
    expect(button.className).not.toMatch(/bg-\[var\(--chat-text-primary\)\]/);
    for (const token of PHONE_TOUCH_HIT_AREA_CLASS.split(' ')) expect(button).toHaveClass(token);
  });
});
