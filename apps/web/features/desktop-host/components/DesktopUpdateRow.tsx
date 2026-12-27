'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { HostUpdateAvailability } from '@agiworkforce/local-runtime-contract';
import { toUserMessage } from '@/lib/user-error-message';
import { useDesktopHost } from '../lib/host';
import { installUpdate } from '../lib/update-install';
import { formatRelativeTime } from '@agiworkforce/utils/format';

const LABEL = 'App version';
const CHECK_LABEL = 'Check for updates';
const CHECKING_LABEL = 'Checking…';
const INSTALL_LABEL = 'Download installer';
const RESTART_LABEL = 'Relaunch to update';
const UP_TO_DATE = 'This is the latest version.';
const NO_PUBLISHED_INSTALLER = 'No installer is published for this update channel.';
const NO_NEWER_VERSION = 'No newer version is available.';
const WAITS_FOR_NETWORK =
  'It waits for another network, because this one is in Low Data Mode or is a personal hotspot.';
const CHECK_FAILED = 'The update check did not complete.';

const rowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--space-4)',
  padding: 'var(--space-4) 0',
  borderBottom: '1px solid var(--settings-border)',
  flexWrap: 'wrap',
};

const labelStyle: CSSProperties = { fontSize: 14, color: 'var(--text-1)', margin: 0 };

const hintStyle: CSSProperties = {
  fontSize: 12,
  color: 'var(--text-3)',
  margin: 'var(--space-1) 0 0',
};

const errorStyle: CSSProperties = {
  fontSize: 12,
  color: 'var(--settings-destructive-text)',
  margin: 'var(--space-1) 0 0',
};

const buttonStyle: CSSProperties = {
  flexShrink: 0,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 'var(--space-2)',
  padding: 'var(--space-2) var(--space-3)',
  fontSize: 12,
  fontWeight: 500,
  color: 'var(--text-1)',
  background: 'transparent',
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-md)',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

export function DesktopUpdateRow() {
  const host = useDesktopHost();
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<HostUpdateAvailability | null>(null);
  const [stagedVersion, setStagedVersion] = useState<string | null>();
  const [error, setError] = useState<string | null>(null);
  const [installStatus, setInstallStatus] = useState<string | null>(null);
  const requestGeneration = useRef(0);

  useEffect(() => {
    let retired = false;
    requestGeneration.current += 1;
    setResult(null);
    setStagedVersion(undefined);
    setError(null);
    setInstallStatus(null);
    setChecking(false);
    const unsubscribe = host?.onRuntimeEvent((event) => {
      if (retired || event.kind !== 'update-ready') return;
      requestGeneration.current += 1;
      setStagedVersion(event.version || null);
      setChecking(false);
      setError(null);
      setInstallStatus(null);
    });
    return () => {
      retired = true;
      requestGeneration.current += 1;
      unsubscribe?.();
    };
  }, [host]);

  const onCheck = useCallback(async () => {
    if (!host) return;
    const generation = ++requestGeneration.current;
    setChecking(true);
    setError(null);
    setInstallStatus(null);
    try {
      const update = await host.checkForUpdate();
      if (generation !== requestGeneration.current) return;
      setResult(update.failure === undefined ? update : null);
      setError(update.failure ?? null);
    } catch (cause) {
      if (generation !== requestGeneration.current) return;
      setResult(null);
      setError(toUserMessage(cause, CHECK_FAILED));
    } finally {
      if (generation === requestGeneration.current) setChecking(false);
    }
  }, [host]);

  const onInstall = useCallback(
    async (restart: boolean) => {
      if (!host) return;
      setError(null);
      setInstallStatus(null);
      const feedback = await installUpdate(host, restart);
      if (feedback?.kind === 'error') setError(feedback.message);
      if (feedback?.kind === 'status') setInstallStatus(feedback.message);
    },
    [host],
  );

  if (!host) return null;

  const updateAvailable = result?.available === true;
  const readyToInstall = stagedVersion !== undefined || result?.readyToInstall === true;
  const canRestart = readyToInstall && host.restartToUpdate !== undefined;
  const readyVersion =
    stagedVersion !== undefined
      ? stagedVersion
      : result?.stagedVersion === undefined
        ? result?.version
        : result.stagedVersion;
  const downloading = !readyToInstall && result?.downloading === true;
  const lastChecked = result?.checkedAt ? formatRelativeTime(result.checkedAt) || null : null;

  return (
    <div style={rowStyle}>
      <div style={{ minWidth: 0 }}>
        <p style={labelStyle}>
          {LABEL}
          <span style={{ color: 'var(--text-3)' }}> · {host.appVersion}</span>
        </p>
        {error ? (
          <p role="alert" style={errorStyle}>
            {error}
          </p>
        ) : installStatus ? (
          <p role="status" style={hintStyle}>
            {installStatus}
          </p>
        ) : readyToInstall ? (
          <p role="status" style={hintStyle}>
            {`${readyVersion ? `Version ${readyVersion}` : 'An update'} is ready. ${canRestart ? 'Restart Desktop' : 'Download the installer'} to finish updating.`}
          </p>
        ) : downloading ? (
          <p role="status" style={hintStyle}>
            An update is downloading. You will be told when it is ready.
          </p>
        ) : updateAvailable ? (
          <p role="status" style={hintStyle}>
            {`Version ${result.version} is available.${result.waitingForNetwork ? ` ${WAITS_FOR_NETWORK}` : ''}`}
          </p>
        ) : result ? (
          <p role="status" style={hintStyle}>
            {result.latestVersion === result.currentVersion
              ? UP_TO_DATE
              : result.latestVersion === undefined && result.downloadUrl === ''
                ? NO_PUBLISHED_INSTALLER
                : NO_NEWER_VERSION}
          </p>
        ) : null}
        {result?.metadataError ? (
          <p role="alert" style={errorStyle}>
            {result.metadataError}
          </p>
        ) : null}
        {lastChecked ? <p style={hintStyle}>{`Last checked ${lastChecked}`}</p> : null}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', maxWidth: '100%', gap: 'var(--space-2)' }}>
        <button
          type="button"
          style={buttonStyle}
          disabled={checking}
          onClick={() => void onCheck()}
        >
          {checking ? CHECKING_LABEL : CHECK_LABEL}
        </button>
        {(readyToInstall || updateAvailable) && !downloading ? (
          <button type="button" style={buttonStyle} onClick={() => void onInstall(canRestart)}>
            {canRestart ? RESTART_LABEL : INSTALL_LABEL}
          </button>
        ) : null}
      </div>
    </div>
  );
}
