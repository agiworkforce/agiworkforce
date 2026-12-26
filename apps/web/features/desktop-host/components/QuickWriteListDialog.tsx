'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  HostQuickWriteSettings,
  QuickWriteAppKind,
  QuickWriteRecord,
} from '@agiworkforce/local-runtime-contract';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Spinner,
  useConfirmAction,
} from '@agiworkforce/ui';
import { safeClipboard } from '@shared/utils/browser-utils';
import { toUserMessage } from '@/lib/user-error-message';
import { DESKTOP_SETTINGS_BUTTON_CLASS, DesktopSettingsEmpty } from './DesktopSettingsRow';

const OPEN_LABEL = 'Manage';
const OPEN_ARIA = 'Manage the list of requests';
const TITLE = 'Quick Write requests';
const DESCRIPTION =
  'This list is kept on this computer only, encrypted. It is not in your account’s data export.';
const LIST_LABEL = 'Saved requests, newest first';
const LOADING = 'Loading the list';
const EMPTY = 'Nothing yet. Requests and cleaned-up dictation show here.';
const LOAD_FAILED = 'The list could not be read.';
const COPY_FAILED = 'That could not be copied.';
const DELETE_FAILED = 'That could not be deleted.';
const EXPORT_FAILED = 'The list could not be exported.';
const COPIED = 'Copied.';
const DELETED = 'Deleted.';
const ALL_DELETED = 'The list was deleted.';
const EXPORTED = 'Exported. The file is not encrypted.';
const NO_DATE = 'Date unavailable';
const RETRY_LABEL = 'Try again';
const SOURCE_LABEL = 'Selected text';
const RESULT_LABEL = 'Result';

const PAGE = 50;
/** Past this a passage is cut to a few lines until it is opened. */
const LONG_PASSAGE = 320;
const LONG_PASSAGE_LINES = 5;

const ASKED_LABELS: Record<QuickWriteRecord['kind'], string> = {
  dictation: 'You said',
  request: 'You asked',
};

const APP_KIND_LABELS: Record<QuickWriteAppKind, string> = {
  mail: 'Mail',
  chat: 'Chat',
  document: 'Document',
  code: 'Code editor',
  browser: 'Website',
  other: 'Other app',
};

function when(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return NO_DATE;
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

const NAMED_BY_CHARACTERS = 40;

/** Several can share a minute, so a button is named by what was asked as well. */
function nameOf(record: QuickWriteRecord): string {
  const asked = record.asked.replace(/\s+/gu, ' ').trim();
  const cut = asked.length > NAMED_BY_CHARACTERS;
  return `${cut ? `${asked.slice(0, NAMED_BY_CHARACTERS).trimEnd()}…` : asked}, ${when(record.at)}`;
}

function newestFirst(records: readonly QuickWriteRecord[]): QuickWriteRecord[] {
  return records.toSorted((left, right) => Date.parse(right.at) - Date.parse(left.at));
}

function Passage({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > LONG_PASSAGE || text.split('\n').length > LONG_PASSAGE_LINES;
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span className="text-sm text-[var(--text-3)]">{label}</span>
      <p
        className={`max-w-full whitespace-pre-wrap break-words text-sm text-[var(--text-1)] ${long && !open ? 'line-clamp-5' : ''}`}
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          aria-expanded={open}
          className="min-h-6 text-sm text-[var(--text-1)] underline underline-offset-2"
          onClick={() => setOpen((shown) => !shown)}
        >
          {open ? 'Show less' : 'Show all'}
        </button>
      )}
    </div>
  );
}

type Listing = { records: QuickWriteRecord[] } | { failed: string } | null;
type Notice = { text: string; failure: boolean } | null;

function SavedList({ quickWrite }: { quickWrite: HostQuickWriteSettings }) {
  const { confirm, dialog } = useConfirmAction();
  const [listing, setListing] = useState<Listing>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [shown, setShown] = useState(PAGE);
  const [exporting, setExporting] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    setListing(null);
    quickWrite
      .history()
      .then((records) => setListing({ records: newestFirst(records) }))
      .catch((cause: unknown) => setListing({ failed: toUserMessage(cause, LOAD_FAILED) }));
  }, [quickWrite]);

  useEffect(() => {
    load();
  }, [load]);

  const copy = async (record: QuickWriteRecord) => {
    setNotice(null);
    const copied = await safeClipboard.writeText(record.text);
    setNotice({ text: copied ? COPIED : COPY_FAILED, failure: !copied });
  };

  const askToDelete = (record: QuickWriteRecord, opener: HTMLElement) => {
    confirm({
      title: 'Delete this request?',
      description:
        'It is deleted from this computer and cannot be recovered. Text already in your apps stays.',
      confirmLabel: 'Delete',
      destructive: true,
      getRestoreTarget: () => (opener.isConnected ? opener : top.current),
      onConfirm: async () => {
        setNotice(null);
        try {
          await quickWrite.deleteRecord(record.id);
          setListing((current) =>
            current && 'records' in current
              ? { records: current.records.filter((known) => known.id !== record.id) }
              : current,
          );
          setNotice({ text: DELETED, failure: false });
        } catch (cause: unknown) {
          setNotice({ text: toUserMessage(cause, DELETE_FAILED), failure: true });
        }
      },
    });
  };

  const askToDeleteAll = (opener: HTMLElement) => {
    confirm({
      title: 'Delete the whole list?',
      description:
        'Every saved request is deleted from this computer and cannot be recovered. Text already in your apps stays.',
      confirmLabel: 'Delete all',
      destructive: true,
      getRestoreTarget: () => (opener.isConnected ? opener : top.current),
      onConfirm: async () => {
        setNotice(null);
        try {
          await quickWrite.clearHistory();
          setListing({ records: [] });
          setNotice({ text: ALL_DELETED, failure: false });
        } catch (cause: unknown) {
          setNotice({ text: toUserMessage(cause, DELETE_FAILED), failure: true });
        }
      },
    });
  };

  const exportList = async () => {
    setNotice(null);
    setExporting(true);
    try {
      const { saved } = await quickWrite.exportHistory();
      if (saved) setNotice({ text: EXPORTED, failure: false });
    } catch (cause: unknown) {
      setNotice({ text: toUserMessage(cause, EXPORT_FAILED), failure: true });
    } finally {
      setExporting(false);
    }
  };

  const records = listing && 'records' in listing ? listing.records : [];

  return (
    <div ref={top} tabIndex={-1} className="flex min-w-0 flex-col gap-3 focus:outline-none">
      <div className="flex flex-wrap items-center gap-2">
        {records.length > 0 && (
          <>
            <button
              type="button"
              className={DESKTOP_SETTINGS_BUTTON_CLASS}
              disabled={exporting}
              onClick={() => void exportList()}
            >
              {exporting ? 'Exporting…' : 'Export'}
            </button>
            <button
              type="button"
              className={DESKTOP_SETTINGS_BUTTON_CLASS}
              onClick={(event) => askToDeleteAll(event.currentTarget)}
            >
              Delete all
            </button>
          </>
        )}
        <p role="status" className="text-sm text-[var(--text-3)]">
          {notice !== null && !notice.failure ? notice.text : null}
        </p>
      </div>
      {notice?.failure && (
        <p role="alert" className="text-sm text-[var(--settings-destructive-text)]">
          {notice.text}
        </p>
      )}

      {listing === null ? (
        <Spinner aria-label={LOADING} />
      ) : 'failed' in listing ? (
        <div className="flex items-center justify-between gap-4">
          <p role="alert" className="text-sm text-[var(--settings-destructive-text)]">
            {listing.failed}
          </p>
          <button type="button" className={DESKTOP_SETTINGS_BUTTON_CLASS} onClick={load}>
            {RETRY_LABEL}
          </button>
        </div>
      ) : records.length === 0 ? (
        <DesktopSettingsEmpty>{EMPTY}</DesktopSettingsEmpty>
      ) : (
        <ul aria-label={LIST_LABEL} className="flex flex-col">
          {records.slice(0, shown).map((record) => (
            <li
              key={record.id}
              className="flex flex-col gap-2 border-b border-[var(--settings-border)] py-[14px]"
            >
              <div className="flex items-center justify-between gap-4">
                <span className="min-w-0 text-sm text-[var(--text-3)]">
                  <time dateTime={record.at}>{when(record.at)}</time>
                  {`, ${APP_KIND_LABELS[record.appKind]}`}
                </span>
                <span className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    className={DESKTOP_SETTINGS_BUTTON_CLASS}
                    aria-label={`Copy the result: ${nameOf(record)}`}
                    onClick={() => void copy(record)}
                  >
                    Copy
                  </button>
                  <button
                    type="button"
                    className={DESKTOP_SETTINGS_BUTTON_CLASS}
                    aria-label={`Delete: ${nameOf(record)}`}
                    onClick={(event) => askToDelete(record, event.currentTarget)}
                  >
                    Delete
                  </button>
                </span>
              </div>
              <Passage label={ASKED_LABELS[record.kind]} text={record.asked} />
              {record.source !== '' && <Passage label={SOURCE_LABEL} text={record.source} />}
              <Passage label={RESULT_LABEL} text={record.text} />
            </li>
          ))}
        </ul>
      )}
      {records.length > shown && (
        <button
          type="button"
          className={`${DESKTOP_SETTINGS_BUTTON_CLASS} self-start`}
          onClick={() => setShown((count) => count + PAGE)}
        >
          Show older requests
        </button>
      )}
      {dialog}
    </div>
  );
}

/** What Quick Write wrote, as the shell keeps it. The page holds it only while this is open. */
export function QuickWriteListDialog({ quickWrite }: { quickWrite: HostQuickWriteSettings }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={DESKTOP_SETTINGS_BUTTON_CLASS}
        aria-label={OPEN_ARIA}
        onClick={() => setOpen(true)}
      >
        {OPEN_LABEL}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{TITLE}</DialogTitle>
            <DialogDescription>{DESCRIPTION}</DialogDescription>
          </DialogHeader>
          <SavedList quickWrite={quickWrite} />
        </DialogContent>
      </Dialog>
    </>
  );
}
