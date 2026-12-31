import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
type UiModule = typeof import('@agiworkforce/ui');

type ConfirmRequest = { title: string; description: string; onConfirm: () => unknown };

const confirmStub = vi.hoisted(() => ({
  confirm: vi.fn(),
  dialog: null as React.ReactNode,
}));

vi.mock('@agiworkforce/ui', async (importOriginal) => ({
  ...(await importOriginal<UiModule>()),
  useConfirmAction: () => confirmStub,
}));

const http = vi.hoisted(() => ({ requestJson: vi.fn() }));
vi.mock('@/shared/utils/request-json', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...http,
}));

const stepUp = vi.hoisted(() => ({ sendWithStepUp: vi.fn(async () => ({})) }));
vi.mock('./staff-admin-request', () => stepUp);
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: vi.fn(), dialog: null }),
}));

import { flagOverrideResource } from '../lib/step-up-resources';
import FeatureFlagsPanel from './FeatureFlagsPanel';

const FLAG = {
  key: 'composer.voice_mode',
  description: 'Voice mode in the composer',
  killSwitch: false,
  variants: ['on', 'off'],
  defaultVariant: 'off',
  rules: [],
  expiresAt: null,
  archivedAt: null,
  version: 4,
  createdAt: '2026-09-17T00:00:00.000Z',
  updatedAt: '2026-09-17T00:00:00.000Z',
};

function lastConfirm(): ConfirmRequest {
  const call = confirmStub.confirm.mock.calls.at(-1);
  if (!call) throw new Error('no confirmation was asked');
  return call[0] as ConfirmRequest;
}

function sendCalls(): unknown[][] {
  return stepUp.sendWithStepUp.mock.calls as unknown[][];
}

beforeEach(() => {
  vi.clearAllMocks();
  http.requestJson.mockImplementation(async (url: string) =>
    url.endsWith('/composer.voice_mode')
      ? { flag: FLAG, overrides: [{ subject: 'user', subjectId: 'user_9', variant: 'on' }] }
      : { flags: [FLAG] },
  );
});

describe('FeatureFlagsPanel names the advisory targeting conditions', () => {
  it('lists the device classes and systems a rule may name and says they are advisory', async () => {
    render(<FeatureFlagsPanel />);
    await screen.findByText('composer.voice_mode');
    const note = document.getElementById('flag-rules-advisory');
    expect(note?.textContent).toContain('deviceClasses');
    expect(note?.textContent).toContain('desktop, mobile, tablet');
    expect(note?.textContent).toContain('windows, macos, linux, ios, android, chromeos');
    expect(note?.textContent).toContain('can be set by the caller');
    expect(note?.textContent).not.toContain('unknown,');
  });
});

describe('FeatureFlagsPanel confirms every change and binds each proof to its flag', () => {
  it('asks before a new flag is created and sends nothing until confirmed', async () => {
    render(<FeatureFlagsPanel />);
    await screen.findByText('composer.voice_mode');
    fireEvent.change(screen.getByLabelText('Key'), { target: { value: 'chat.canvas' } });

    fireEvent.click(screen.getByRole('button', { name: 'Create flag' }));

    expect(sendCalls()).toHaveLength(0);
    expect(lastConfirm().title).toBe('Create flag chat.canvas?');
    await lastConfirm().onConfirm();
    expect(sendCalls()[0]).toEqual([
      expect.anything(),
      '/api/admin/feature-flags',
      'POST',
      expect.objectContaining({ key: 'chat.canvas' }),
      'chat.canvas',
      expect.any(String),
    ]);
  });

  it('asks before an edit is saved, at the version it was loaded', async () => {
    render(<FeatureFlagsPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));

    fireEvent.click(screen.getByRole('button', { name: 'Save flag' }));

    expect(sendCalls()).toHaveLength(0);
    expect(lastConfirm().title).toBe('Save changes to composer.voice_mode?');
    await lastConfirm().onConfirm();
    expect(sendCalls()[0]).toEqual([
      expect.anything(),
      '/api/admin/feature-flags/composer.voice_mode',
      'PUT',
      { expectedVersion: 4, flag: expect.objectContaining({ key: 'composer.voice_mode' }) },
      'composer.voice_mode',
      expect.any(String),
    ]);
  });

  it('shows an unreadable rules field as an error and asks for nothing', async () => {
    render(<FeatureFlagsPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText(/The first match wins/), {
      target: { value: '{not json' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save flag' }));

    expect(confirmStub.confirm).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('asks before the kill switch is engaged and before it is released', async () => {
    render(<FeatureFlagsPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Kill' }));
    // Engaging asks for the typed phrase first; the button stays off until it matches.
    const engage = screen.getByRole('button', { name: 'Engage kill switch' });
    expect(engage).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Type turn off composer.voice_mode to confirm/), {
      target: { value: 'turn off composer.voice_mode' },
    });
    expect(engage).toBeEnabled();
    fireEvent.click(engage);
    expect(lastConfirm().title).toBe('Serve composer.voice_mode as off for everyone?');
    await lastConfirm().onConfirm();
    expect(sendCalls()[0]).toEqual([
      expect.anything(),
      '/api/admin/feature-flags/composer.voice_mode',
      'PATCH',
      { killSwitch: true, confirm: 'turn off composer.voice_mode' },
      'composer.voice_mode',
      expect.any(String),
    ]);
  });

  it('asks before an override is removed and sends the proof for its flag', async () => {
    render(<FeatureFlagsPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Overrides' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));

    expect(sendCalls()).toHaveLength(0);
    expect(lastConfirm().title).toBe('Remove the override on composer.voice_mode for user_9?');
    await lastConfirm().onConfirm();
    expect(sendCalls()[0]).toEqual([
      expect.anything(),
      '/api/admin/feature-flags/composer.voice_mode/overrides',
      'DELETE',
      { subject: 'user', subjectId: 'user_9' },
      flagOverrideResource('composer.voice_mode', 'user', 'user_9'),
      expect.any(String),
    ]);
  });

  it('asks before an archive', async () => {
    render(<FeatureFlagsPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Archive' }));

    expect(sendCalls()).toHaveLength(0);
    expect(lastConfirm().title).toBe('Archive composer.voice_mode?');
    await lastConfirm().onConfirm();
    expect(sendCalls()[0]?.[2]).toBe('DELETE');
    expect(sendCalls()[0]?.[4]).toBe('composer.voice_mode');
  });
});
