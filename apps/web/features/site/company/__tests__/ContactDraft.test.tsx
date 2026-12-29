import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContactDraft } from '../ContactDraft';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the contact draft', () => {
  it('keeps what was written after the draft opens, for a visitor with no mail app', () => {
    const location = { href: '' };
    vi.stubGlobal('location', location);
    render(<ContactDraft titleId="contact-title" />);
    const written: Record<string, string> = {
      Name: 'Maya Lind',
      Email: 'maya@example.com',
      Subject: 'A question',
      Message: 'Does the plan cover two teams?',
    };
    for (const [label, value] of Object.entries(written)) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }

    fireEvent.click(screen.getByRole('button', { name: 'Open email draft' }));
    expect(location.href).toContain('mailto:');
    expect(screen.getByRole('status')).toHaveTextContent('Email draft opened.');
    expect(screen.queryByRole('button', { name: 'Open email draft' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Back to your message' }));
    for (const [label, value] of Object.entries(written)) {
      expect(screen.getByLabelText(label)).toHaveValue(value);
    }
  });
});
