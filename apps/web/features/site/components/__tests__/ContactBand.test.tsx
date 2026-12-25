import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WAITLIST_CONSENT_PURPOSES } from '@/lib/consent-purposes';
import { ContactBand } from '../ContactBand';

const join = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/waitlistServiceClient', () => ({ joinPublicWaitlist: join }));

const [required, optional] = WAITLIST_CONSENT_PURPOSES;

const type = (value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: 'Email address' }), { target: { value } });
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Contact sales' }));
const box = (label: string) =>
  screen.getByLabelText(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

beforeEach(() => join.mockReset());
afterEach(cleanup);

describe('ContactBand', () => {
  it('asks for a real address before anything is sent', () => {
    render(<ContactBand />);
    type('not an address');
    send();
    expect(screen.getByRole('alert').textContent).toBe('Enter a valid email address.');
    expect(join).not.toHaveBeenCalled();
  });

  it('stores nothing until the visitor agrees to it', () => {
    render(<ContactBand />);
    type('ada@example.com');
    send();
    expect(screen.getByRole('alert').textContent).toContain('Tick the first box');
    expect(join).not.toHaveBeenCalled();
  });

  it('sends the address with both decisions, and never ticks the optional one itself', async () => {
    join.mockResolvedValue({ success: true });
    render(<ContactBand />);
    type(' Ada@Example.com ');
    expect(box(optional!.label)).not.toBeChecked();
    fireEvent.click(box(required!.label));
    send();
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('Ada@Example.com'),
    );
    expect(join).toHaveBeenCalledWith({
      email: 'ada@example.com',
      referralSource: 'website',
      consent: [
        { purpose: required!.id, granted: true },
        { purpose: optional!.id, granted: false },
      ],
      consentSurface: 'web-waitlist-inline',
    });
  });

  it('keeps the address and says what went wrong when it could not be stored', async () => {
    join.mockResolvedValue({ success: false, error: 'Try again in a minute.' });
    render(<ContactBand />);
    type('ada@example.com');
    fireEvent.click(box(required!.label));
    send();
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Try again in a minute.'),
    );
    expect(screen.getByRole('textbox', { name: 'Email address' })).toHaveValue('ada@example.com');
  });
});
