import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SURFACE_STATUS } from '@/lib/surface-status';
import { CliInstallCommand, CliReleaseProvider, CliReleaseStatus } from './CliInstallCommand';

const INSTALL_COMMAND = /curl -fsSL \S+\/install\.sh \| bash/;
const fetchMock = vi.fn<typeof fetch>();

function pendingResponse() {
  let complete: (response: Response) => void = () => undefined;
  const response = new Promise<Response>((resolve) => {
    complete = resolve;
  });
  return { response, complete };
}

function renderInstallSection() {
  return render(
    <CliReleaseProvider>
      <p data-testid="cli-status">
        <CliReleaseStatus />
      </p>
      <CliInstallCommand />
    </CliReleaseProvider>,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CLI release availability', () => {
  it('exposes a busy status until the release response arrives and keeps an unpublished command unavailable', async () => {
    const pending = pendingResponse();
    fetchMock.mockReturnValueOnce(pending.response);
    renderInstallSection();

    expect(
      screen.getByRole('status', { name: 'Checking for a signed CLI release' }),
    ).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('button', { name: INSTALL_COMMAND })).not.toBeInTheDocument();
    expect(screen.getByTestId('cli-status')).toHaveTextContent(SURFACE_STATUS.cli);
    await act(async () => pending.complete(Response.json({}, { status: 404 })));

    expect(screen.getByRole('status')).toHaveTextContent('No signed release is published yet');
    expect(screen.queryByLabelText('Checking for a signed CLI release')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: INSTALL_COMMAND })).not.toBeInTheDocument();
    expect(screen.getByTestId('cli-status')).toHaveTextContent(SURFACE_STATUS.cli);
  });

  it('shows the version returned by a published release after loading finishes', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ version: '1.2.3' }));
    renderInstallSection();

    expect(await screen.findByText(/agi 1\.2\.3/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: INSTALL_COMMAND })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('cli-status')).toHaveTextContent('Signed release published');
    expect(screen.getByTestId('cli-status')).not.toHaveTextContent(SURFACE_STATUS.cli);
    expect(screen.queryByLabelText('Checking for a signed CLI release')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check again' })).not.toBeInTheDocument();
  });

  it('lets a failed lookup retry while exposing the new pending request', async () => {
    const retry = pendingResponse();
    fetchMock.mockRejectedValueOnce(new Error('Fixture connection failure'));
    fetchMock.mockReturnValueOnce(retry.response);
    renderInstallSection();

    const button = await screen.findByRole('button', { name: 'Check again' });
    expect(screen.getByRole('status')).toHaveTextContent(
      'We could not check the CLI release channel.',
    );
    expect(screen.queryByRole('button', { name: INSTALL_COMMAND })).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(
      screen.getByRole('status', { name: 'Checking for a signed CLI release' }),
    ).toHaveAttribute('aria-busy', 'true');
    await act(async () => retry.complete(Response.json({}, { status: 404 })));

    expect(screen.getByRole('status')).toHaveTextContent('No signed release is published yet');
    expect(screen.queryByRole('button', { name: 'Check again' })).not.toBeInTheDocument();
  });
});
