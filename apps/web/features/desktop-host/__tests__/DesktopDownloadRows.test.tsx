import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DesktopDownloadRows } from '../components/DesktopDownloadRows';

const ASK = 'Ask where to save downloads';

describe('the download rows in the desktop settings', () => {
  it('shows nothing for a shell that does not report them', () => {
    const { container } = render(<DesktopDownloadRows preferences={{}} write={vi.fn()} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('offers to pause updates only where the app updates itself', async () => {
    const write = vi.fn();
    render(<DesktopDownloadRows preferences={{ pauseUpdatesOnLowData: true }} write={write} />);

    await userEvent.click(
      screen.getByRole('switch', { name: 'Pause updates on low-data networks' }),
    );

    expect(write).toHaveBeenCalledWith({ pauseUpdatesOnLowData: false });
    expect(screen.queryByRole('switch', { name: ASK })).toBeNull();
  });

  it('offers a folder only while the app does not ask', async () => {
    const write = vi.fn();
    const { rerender } = render(
      <DesktopDownloadRows
        preferences={{ askWhereToSave: true, downloadFolder: '' }}
        write={write}
      />,
    );
    expect(screen.queryByText('Download folder')).toBeNull();

    await userEvent.click(screen.getByRole('switch', { name: ASK }));
    expect(write).toHaveBeenLastCalledWith({ askWhereToSave: false });

    rerender(
      <DesktopDownloadRows
        preferences={{ askWhereToSave: false, downloadFolder: '' }}
        write={write}
      />,
    );
    expect(screen.getByText('Download folder')).toBeInTheDocument();
    expect(screen.getByText('Downloads')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use Downloads' })).toBeNull();
  });

  it('asks the app for its folder window and never sends a path', async () => {
    const write = vi.fn();
    render(
      <DesktopDownloadRows
        preferences={{ askWhereToSave: false, downloadFolder: '/Volumes/Work/In' }}
        write={write}
      />,
    );
    expect(screen.getByText('/Volumes/Work/In')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Choose folder' }));
    expect(write).toHaveBeenLastCalledWith({ downloadFolder: 'choose' });
    await userEvent.click(screen.getByRole('button', { name: 'Use Downloads' }));
    expect(write).toHaveBeenLastCalledWith({ downloadFolder: '' });
  });
});
