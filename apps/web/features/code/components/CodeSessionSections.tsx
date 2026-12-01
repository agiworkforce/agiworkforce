'use client';

import { useId, useState } from 'react';
import { ChevronDown, ChevronRight, Download, FileText, Settings } from '@agiworkforce/icons';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@agiworkforce/ui';
import type { CloudCodeRuntime, CloudCodeSession } from '@agiworkforce/types';
import { CODE_NETWORK_OPTIONS, DEFAULT_RUNTIME_ID, environmentChipLabel } from '../code-surface';
import {
  CODE_PANEL_COPY,
  directoryOf,
  fileNameOf,
  type AgentCommand,
  type ContextReading,
} from '../code-panel';
import { sessionFileDownloadUrl } from '../services/cloud-code-files';
import styles from './CodeSessionPanel.module.css';

const GLYPH_SIZE = 15;
const HIGH_CONTEXT_PERCENT = 85;
const MIN_VISIBLE_PERCENT = 2;
const TOKEN_FORMAT = new Intl.NumberFormat('en-US');

export function EnvironmentSection({
  session,
  runtimes,
  onAddRepository,
}: {
  session: CloudCodeSession;
  runtimes: readonly CloudCodeRuntime[];
  onAddRepository?: (() => void) | undefined;
}) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const network = CODE_NETWORK_OPTIONS.find((option) => option.id === session.networkAccess);
  const runtimeName =
    session.runtimeId && session.runtimeId !== DEFAULT_RUNTIME_ID
      ? (runtimes.find((runtime) => runtime.id === session.runtimeId)?.name ?? session.runtimeId)
      : CODE_PANEL_COPY.environmentDefaultImage;

  return (
    <section className={styles['section']} aria-label={CODE_PANEL_COPY.environment}>
      <div className={styles['sectionHeader']}>
        <h2 className={styles['sectionTitle']}>{CODE_PANEL_COPY.environment}</h2>
      </div>
      <div className={styles['valueRow']}>
        <span className={styles['valueText']}>
          {environmentChipLabel('cloud', session.networkAccess)}
        </span>
        <button
          type="button"
          className={styles['iconButton']}
          aria-label={CODE_PANEL_COPY.environmentSettings}
          title={CODE_PANEL_COPY.environmentSettings}
          onClick={() => setSettingsOpen(true)}
        >
          <Settings size={GLYPH_SIZE} aria-hidden="true" />
        </button>
      </div>
      {session.repositoryUrl === null && onAddRepository && (
        <>
          <button type="button" className={styles['linkRow']} onClick={onAddRepository}>
            {CODE_PANEL_COPY.addRepository}
          </button>
          <p className={styles['help']}>{CODE_PANEL_COPY.addRepositoryHelp}</p>
        </>
      )}

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-md p-0" aria-describedby={undefined}>
          <DialogHeader className="px-4 pt-4">
            <DialogTitle>{CODE_PANEL_COPY.environment}</DialogTitle>
          </DialogHeader>
          <dl className={styles['settingsList']}>
            <dt>{CODE_PANEL_COPY.environmentNetwork}</dt>
            <dd>
              {network?.label ?? session.networkAccess}
              {network ? `. ${network.description}` : ''}
            </dd>
            {session.extraHosts.length > 0 && (
              <>
                <dt>{CODE_PANEL_COPY.environmentHosts}</dt>
                <dd>{session.extraHosts.join(', ')}</dd>
              </>
            )}
            <dt>{CODE_PANEL_COPY.environmentImage}</dt>
            <dd>{runtimeName}</dd>
            <dt>{CODE_PANEL_COPY.environmentWorkspace}</dt>
            <dd>{session.workspacePath}</dd>
          </dl>
          <p className={`${styles['help']} ${styles['settingsNote']}`}>
            {CODE_PANEL_COPY.environmentFixed}
          </p>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export function ContextSection({ reading }: { reading: ContextReading }) {
  const high = reading.percent !== null && reading.percent >= HIGH_CONTEXT_PERCENT;
  return (
    <section className={styles['section']} aria-label={CODE_PANEL_COPY.context}>
      <div className={styles['sectionHeader']}>
        <h2 className={styles['sectionTitle']}>{CODE_PANEL_COPY.context}</h2>
      </div>
      {reading.percent !== null ? (
        <>
          <div className={styles['contextRow']}>
            <span>
              {reading.percent === 0 && reading.tokens > 0
                ? CODE_PANEL_COPY.contextUnderOne
                : `${reading.percent}% ${CODE_PANEL_COPY.contextUsed}`}
            </span>
            <span className={styles['contextHint']}>
              {`${TOKEN_FORMAT.format(reading.tokens)} ${CODE_PANEL_COPY.contextTokens}`}
            </span>
          </div>
          <div
            className={styles['meter']}
            role="progressbar"
            aria-label={CODE_PANEL_COPY.context}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={reading.percent}
          >
            <div
              className={`${styles['meterFill']} ${high ? styles['meterFillHigh'] : ''}`}
              style={{
                width: `${reading.tokens > 0 ? Math.max(reading.percent, MIN_VISIBLE_PERCENT) : 0}%`,
              }}
            />
          </div>
        </>
      ) : (
        <div className={styles['contextRow']}>
          <span>{`${TOKEN_FORMAT.format(reading.tokens)} ${CODE_PANEL_COPY.contextTokens}`}</span>
        </div>
      )}
    </section>
  );
}

export function OutputsSection({
  sessionId,
  paths,
  hasRepository,
  downloadable,
  onOpenFile,
}: {
  sessionId: string;
  paths: readonly string[];
  hasRepository: boolean;
  downloadable: boolean;
  onOpenFile: (path: string) => void;
}) {
  return (
    <section className={styles['section']} aria-label={CODE_PANEL_COPY.outputs}>
      <div className={styles['sectionHeader']}>
        <h2 className={styles['sectionTitle']}>{CODE_PANEL_COPY.outputs}</h2>
      </div>
      {paths.length === 0 ? (
        <p className={styles['help']}>{CODE_PANEL_COPY.outputsNone}</p>
      ) : (
        <ul className={styles['outputList']}>
          {paths.map((path) => {
            const directory = directoryOf(path);
            return (
              <li key={path} className={styles['outputRow']}>
                <button
                  type="button"
                  className={styles['rowButton']}
                  aria-label={`${CODE_PANEL_COPY.openFile} ${path}`}
                  title={path}
                  onClick={() => onOpenFile(path)}
                >
                  <FileText size={GLYPH_SIZE} className={styles['rowGlyph']} aria-hidden="true" />
                  <span className={styles['rowName']}>{fileNameOf(path)}</span>
                  {directory && <span className={styles['rowDirectory']}>{directory}</span>}
                </button>
                {downloadable && (
                  <a
                    className={styles['iconButton']}
                    href={sessionFileDownloadUrl(sessionId, path)}
                    download={fileNameOf(path)}
                    aria-label={`${CODE_PANEL_COPY.download} ${path}`}
                    title={CODE_PANEL_COPY.download}
                  >
                    <Download size={GLYPH_SIZE} aria-hidden="true" />
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {paths.length > 0 && !hasRepository && (
        <p className={styles['help']}>
          {`${CODE_PANEL_COPY.outputsCount(paths.length)} ${CODE_PANEL_COPY.outputsNoRepository}`}
        </p>
      )}
    </section>
  );
}

export function AgentCommandBlock({ command }: { command: AgentCommand }) {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  return (
    <div className={styles['commandBlock']}>
      <button
        type="button"
        className={styles['commandHeader']}
        aria-expanded={open}
        aria-controls={regionId}
        aria-label={`${open ? CODE_PANEL_COPY.hideOutput : CODE_PANEL_COPY.showOutput}: ${command.command}`}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? (
          <ChevronDown size={GLYPH_SIZE} aria-hidden="true" />
        ) : (
          <ChevronRight size={GLYPH_SIZE} aria-hidden="true" />
        )}
        <span className={styles['commandText']}>
          <span className={styles['commandPrompt']}>$ </span>
          {command.command}
        </span>
        {command.failed && (
          <span className={`${styles['commandStatus']} ${styles['commandFailed']}`}>
            {command.exitCode === null
              ? CODE_PANEL_COPY.commandFailed
              : `${CODE_PANEL_COPY.commandFailed} (${command.exitCode})`}
          </span>
        )}
      </button>
      {open && (
        <pre id={regionId} className={styles['commandOutput']}>
          {command.output || CODE_PANEL_COPY.commandNoOutput}
        </pre>
      )}
    </div>
  );
}
