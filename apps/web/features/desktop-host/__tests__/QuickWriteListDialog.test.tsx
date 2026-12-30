import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  HostQuickWriteSettings,
  QuickWriteRecord,
  QuickWriteStatus,
} from '@agiworkforce/local-runtime-contract';
import { QuickWriteListDialog } from '../components/QuickWriteListDialog';

type BrowserUtils = typeof import('@shared/utils/browser-utils');

const writeText = vi.hoisted(() => vi.fn());

vi.mock('@shared/utils/browser-utils', async (importOriginal) => {
  const actual = await importOriginal<BrowserUtils>();
  return { ...actual, safeClipboard: { ...actual.safeClipboard, writeText } };
});

const OLDER: QuickWriteRecord = {
  id: 'older',
  at: '2026-12-20T09:00:00.000Z',
  kind: 'dictation',
  appKind: 'mail',
  asked: 'um see you at ten',
  source: '',
  text: 'See you at ten.',
};
const NEWER: QuickWriteRecord = {
  id: 'newer',
  at: '2026-12-21T09:00:00.000Z',
  kind: 'request',
  appKind: 'document',
  asked: 'make it shorter',
  source: 'A long sentence about very little.',
  text: 'A short one.',
};

function bridge(overrides: Partial<HostQuickWriteSettings> = {}) {
  return {
    applications: vi.fn(async () => []),
    builtInExclusions: vi.fn(async () => []),
    history: vi.fn(async () => [OLDER, NEWER]),
    deleteRecord: vi.fn(async () => undefined),
    clearHistory: vi.fn(async () => undefined),
    exportHistory: vi.fn(async () => ({ saved: true })),
    status: vi.fn(async (): Promise<QuickWriteStatus> => ({
      state: 'listening',
      deviceSpeech: 'ready',
      keySeen: true,
      systemDictationKeys: [],
    })),
    installDeviceSpeech: vi.fn(async () => undefined),
    ...overrides,
  };
}

async function openList(quickWrite: HostQuickWriteSettings) {
  render(<QuickWriteListDialog quickWrite={quickWrite} />);
  expect(quickWrite.history).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Manage the list of requests' }));
  return screen.findByRole('dialog', { name: 'Quick Write requests' });
}

const rows = (dialog: HTMLElement) =>
  within(within(dialog).getByRole('list', { name: 'Saved requests, newest first' })).getAllByRole(
    'listitem',
  );

beforeEach(() => {
  writeText.mockResolvedValue(true);
});

describe('the saved Quick Write list', () => {
  it('shows the newest first, with everything that is kept, and says where it is kept', async () => {
    const dialog = await openList(bridge());

    await waitFor(() => expect(rows(dialog)).toHaveLength(2));
    const [first, second] = rows(dialog) as [HTMLElement, HTMLElement];
    expect(first).toHaveTextContent('Document');
    expect(first).toHaveTextContent('You askedmake it shorter');
    expect(first).toHaveTextContent('Selected textA long sentence about very little.');
    expect(first).toHaveTextContent('ResultA short one.');
    expect(within(first).getByText(/2026/u)).toHaveAttribute('datetime', NEWER.at);
    expect(second).toHaveTextContent('Mail');
    expect(second).toHaveTextContent('You saidum see you at ten');
    expect(second).not.toHaveTextContent('Selected text');
    expect(dialog).toHaveAccessibleDescription(
      'Kept on this computer only, encrypted. Not in your data export.',
    );
  });

  it('says while it loads, and when there is nothing', async () => {
    let answer: (records: QuickWriteRecord[]) => void = () => undefined;
    const dialog = await openList(
      bridge({
        history: vi.fn(() => new Promise<QuickWriteRecord[]>((resolve) => (answer = resolve))),
      }),
    );
    expect(within(dialog).getByLabelText('Loading the list')).toBeInTheDocument();

    answer([]);
    expect(await within(dialog).findByText(/^Nothing yet\./u)).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: 'Delete all' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Export' })).not.toBeInTheDocument();
  });

  it('says when it could not be read, and reads it again', async () => {
    const history = vi.fn(async () => [OLDER]);
    history.mockRejectedValueOnce(new Error(''));
    const dialog = await openList(bridge({ history }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'The list could not be read.',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(rows(dialog)).toHaveLength(1));
  });

  it('copies the result, and says when it could not', async () => {
    const dialog = await openList(bridge());
    const [copy] = (await within(dialog).findAllByRole('button', {
      name: /^Copy the result: /u,
    })) as [HTMLElement];

    expect(copy).toHaveAccessibleName(/^Copy the result: make it shorter, /u);
    await userEvent.click(copy);
    expect(writeText).toHaveBeenCalledWith(NEWER.text);
    expect(within(dialog).getByRole('status')).toHaveTextContent('Copied.');

    writeText.mockResolvedValue(false);
    await userEvent.click(copy);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('That could not be copied.');
  });

  it('deletes one only after saying it cannot be recovered', async () => {
    const quickWrite = bridge();
    const dialog = await openList(quickWrite);
    const [remove] = (await within(dialog).findAllByRole('button', {
      name: /^Delete: /u,
    })) as [HTMLElement];

    await userEvent.click(remove);
    let question = await screen.findByRole('alertdialog', { name: 'Delete this request?' });
    expect(question).toHaveAccessibleDescription(
      /It['’]s deleted from this computer for good\. Text already in your apps stays\./u,
    );
    await userEvent.click(within(question).getByRole('button', { name: 'Cancel' }));
    expect(quickWrite.deleteRecord).not.toHaveBeenCalled();
    await waitFor(() => expect(remove).toHaveFocus());

    await userEvent.click(remove);
    question = await screen.findByRole('alertdialog');
    await userEvent.click(within(question).getByRole('button', { name: 'Delete' }));
    expect(quickWrite.deleteRecord).toHaveBeenCalledWith('newer');
    await waitFor(() => expect(rows(dialog)).toHaveLength(1));
    expect(rows(dialog)[0]).toHaveTextContent('See you at ten.');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('deletes everything only after saying it cannot be recovered', async () => {
    const quickWrite = bridge();
    const dialog = await openList(quickWrite);

    await userEvent.click(await within(dialog).findByRole('button', { name: 'Delete all' }));
    const question = await screen.findByRole('alertdialog', { name: 'Delete the whole list?' });
    expect(question).toHaveAccessibleDescription(
      /All saved requests are deleted from this computer for good\. Text already in your apps stays\./u,
    );
    expect(quickWrite.clearHistory).not.toHaveBeenCalled();
    await userEvent.click(within(question).getByRole('button', { name: 'Delete all' }));

    expect(quickWrite.clearHistory).toHaveBeenCalledOnce();
    expect(await within(dialog).findByText(/^Nothing yet\./u)).toBeVisible();
  });

  it('keeps the row when it could not be deleted', async () => {
    const dialog = await openList(
      bridge({ deleteRecord: vi.fn(async () => Promise.reject(new Error(''))) }),
    );
    const [remove] = (await within(dialog).findAllByRole('button', {
      name: /^Delete: /u,
    })) as [HTMLElement];
    await userEvent.click(remove);
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }),
    );

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'That could not be deleted.',
    );
    expect(rows(dialog)).toHaveLength(2);
  });

  it('exports, says nothing when the person cancels, and says when it failed', async () => {
    const exportHistory = vi.fn(async () => ({ saved: false }));
    const dialog = await openList(bridge({ exportHistory }));
    const button = await within(dialog).findByRole('button', { name: 'Export' });

    await userEvent.click(button);
    await waitFor(() => expect(button).toBeEnabled());
    expect(within(dialog).getByRole('status')).toBeEmptyDOMElement();
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();

    exportHistory.mockResolvedValue({ saved: true });
    await userEvent.click(button);
    expect(await within(dialog).findByText(/^Exported\./u)).toBeVisible();

    exportHistory.mockRejectedValue(new Error(''));
    await userEvent.click(button);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'The list could not be exported.',
    );
  });

  it('opens a long passage in full and shows older ones a page at a time', async () => {
    const many = Array.from({ length: 60 }, (_, index) => ({
      ...OLDER,
      id: `record-${index}`,
      text: index === 0 ? 'word '.repeat(200) : 'short',
    }));
    const dialog = await openList(bridge({ history: vi.fn(async () => many) }));

    await waitFor(() => expect(rows(dialog)).toHaveLength(50));
    const open = within(dialog).getByRole('button', { name: 'Show all' });
    expect(open).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(open);
    expect(within(dialog).getByRole('button', { name: 'Show less' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Show older requests' }));
    expect(rows(dialog)).toHaveLength(60);
  });
});
