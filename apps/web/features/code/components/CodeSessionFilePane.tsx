'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  File,
  Folder,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  PanelLeft,
  Plus,
  X,
} from '@agiworkforce/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Spinner,
} from '@agiworkforce/ui';
import type { CloudCodeSession } from '@agiworkforce/types';
import { buildFileTree, CODE_PANEL_COPY, fileNameOf, type FileTreeNode } from '../code-panel';
import type { CodeFilePane } from '../hooks/use-code-file-pane';
import {
  listSessionFilePaths,
  readSessionFile,
  SessionFileError,
  sessionFileDownloadUrl,
  type SessionFileContent,
} from '../services/cloud-code-files';
import { LocalFilePreview } from './LocalFileEditor';
import styles from './CodeSessionPanel.module.css';

const GLYPH_SIZE = 15;
const TREE_TIP_STORAGE_KEY = 'agi-code-file-tree-tip-dismissed';

type ViewerState =
  | { status: 'loading' }
  | { status: 'ready'; content: SessionFileContent }
  | { status: 'busy' }
  | { status: 'closed' }
  | { status: 'failed' };

function readTipDismissed(): boolean {
  try {
    return window.localStorage.getItem(TREE_TIP_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function rememberTipDismissed() {
  try {
    window.localStorage.setItem(TREE_TIP_STORAGE_KEY, 'true');
  } catch {
    return;
  }
}

function FileTreeList({
  nodes,
  active,
  onOpen,
}: {
  nodes: readonly FileTreeNode[];
  active: string | null;
  onOpen: (path: string) => void;
}) {
  return (
    <ul className={styles['treeList']}>
      {nodes.map((node) => (
        <li key={node.path}>
          {node.children === null ? (
            <button
              type="button"
              className={styles['treeButton']}
              aria-current={node.path === active ? 'true' : undefined}
              onClick={() => onOpen(node.path)}
            >
              <File size={GLYPH_SIZE} className={styles['rowGlyph']} aria-hidden="true" />
              <span className={styles['rowName']}>{node.name}</span>
            </button>
          ) : (
            <FileTreeFolder node={node} active={active} onOpen={onOpen} />
          )}
        </li>
      ))}
    </ul>
  );
}

function FileTreeFolder({
  node,
  active,
  onOpen,
}: {
  node: FileTreeNode;
  active: string | null;
  onOpen: (path: string) => void;
}) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button
        type="button"
        className={styles['treeButton']}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? (
          <ChevronDown size={GLYPH_SIZE} aria-hidden="true" />
        ) : (
          <ChevronRight size={GLYPH_SIZE} aria-hidden="true" />
        )}
        <Folder size={GLYPH_SIZE} className={styles['rowGlyph']} aria-hidden="true" />
        <span className={styles['rowName']}>{node.name}</span>
      </button>
      {open && node.children && (
        <FileTreeList nodes={node.children} active={active} onOpen={onOpen} />
      )}
    </>
  );
}

function SessionFileViewer({
  session,
  path,
  revision,
  turnRunning,
  cache,
}: {
  session: CloudCodeSession;
  path: string;
  revision: string;
  turnRunning: boolean;
  cache: React.MutableRefObject<Map<string, SessionFileContent>>;
}) {
  const [state, setState] = useState<ViewerState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const closed = session.state === 'closed';
  const labelId = `file-${session.id}-${path}`;

  useEffect(() => {
    const key = `${revision}:${path}`;
    const cached = cache.current.get(key);
    if (cached) {
      setState({ status: 'ready', content: cached });
      return;
    }
    if (closed) {
      setState({ status: 'closed' });
      return;
    }
    if (turnRunning) {
      setState({ status: 'busy' });
      return;
    }
    const controller = new AbortController();
    setState({ status: 'loading' });
    readSessionFile(session.id, path, controller.signal)
      .then((content) => {
        if (controller.signal.aborted) return;
        cache.current.set(key, content);
        setState({ status: 'ready', content });
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setState(
          cause instanceof SessionFileError && cause.conflict
            ? { status: 'busy' }
            : { status: 'failed' },
        );
      });
    return () => controller.abort();
  }, [attempt, cache, closed, path, revision, session.id, turnRunning]);

  if (state.status === 'loading') {
    return (
      <div className={styles['viewer']}>
        <Spinner size="sm" aria-label={CODE_PANEL_COPY.openingFile} />
      </div>
    );
  }
  if (state.status === 'ready' && state.content.kind === 'text') {
    return (
      <div className={styles['viewer']}>
        <span id={labelId} hidden>
          {path}
        </span>
        <LocalFilePreview
          labelId={labelId}
          path={path}
          text={state.content.text}
          truncated={false}
        />
      </div>
    );
  }
  const message =
    state.status === 'ready'
      ? CODE_PANEL_COPY.binaryFile
      : state.status === 'busy'
        ? CODE_PANEL_COPY.sessionBusy
        : state.status === 'closed'
          ? CODE_PANEL_COPY.sessionClosed
          : CODE_PANEL_COPY.fileReadFailed;
  return (
    <div className={styles['viewer']}>
      <div className={styles['viewerNotice']} role="status">
        <span>{message}</span>
        {(state.status === 'failed' || state.status === 'busy') && !turnRunning && (
          <button
            type="button"
            className={styles['linkRow']}
            onClick={() => setAttempt((value) => value + 1)}
          >
            {CODE_PANEL_COPY.tryAgain}
          </button>
        )}
      </div>
    </div>
  );
}

export function CodeSessionFilePane({
  session,
  pane,
  outputPaths,
  revision,
  turnRunning,
}: {
  session: CloudCodeSession;
  pane: CodeFilePane;
  outputPaths: readonly string[];
  revision: string;
  turnRunning: boolean;
}) {
  const cache = useRef(new Map<string, SessionFileContent>());
  const listing = useRef<{ revision: string; paths: string[] } | null>(null);
  const [listed, setListed] = useState<string[]>([]);
  const [listFailed, setListFailed] = useState(false);
  const [tipDismissed, setTipDismissed] = useState(true);
  const closed = session.state === 'closed';

  useEffect(() => {
    setTipDismissed(readTipDismissed());
  }, []);

  useEffect(() => {
    if (!pane.treeOpen || closed || turnRunning) return;
    if (listing.current?.revision === revision) {
      setListed(listing.current.paths);
      return;
    }
    const controller = new AbortController();
    listSessionFilePaths(session.id, controller.signal)
      .then((paths) => {
        if (controller.signal.aborted) return;
        const visible = paths.filter(
          (path) => !path.split('/').some((part) => part.startsWith('.')),
        );
        listing.current = { revision, paths: visible };
        setListed(visible);
        setListFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setListFailed(true);
      });
    return () => controller.abort();
  }, [closed, pane.treeOpen, revision, session.id, turnRunning]);

  const tree = buildFileTree([...outputPaths, ...listed]);
  const active = pane.active;
  const showTip = pane.tabs.length > 0 && !pane.treeOpen && !tipDismissed;

  const dismissTip = () => {
    rememberTipDismissed();
    setTipDismissed(true);
  };

  return (
    <aside
      className={`${styles['pane']} ${pane.expanded ? styles['paneExpanded'] : ''}`}
      aria-label={CODE_PANEL_COPY.paneLabel}
    >
      <div className={styles['paneHeader']}>
        <div className={styles['tabs']} role="tablist">
          {pane.tabs.map((tab) => (
            <div
              key={tab}
              className={styles['tab']}
              role="presentation"
              data-active={tab === active}
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === active}
                className={styles['tabSelect']}
                title={tab}
                onClick={() => pane.selectTab(tab)}
              >
                {fileNameOf(tab)}
              </button>
              <button
                type="button"
                className={`${styles['iconButton']} ${styles['tabClose']}`}
                aria-label={`${CODE_PANEL_COPY.closeTab} ${tab}`}
                onClick={() => pane.closeTab(tab)}
              >
                <X size={GLYPH_SIZE} aria-hidden="true" />
              </button>
            </div>
          ))}
          <button
            type="button"
            className={styles['iconButton']}
            aria-label={CODE_PANEL_COPY.openFileTree}
            title={CODE_PANEL_COPY.openFileTree}
            onClick={() => pane.setTreeOpen(true)}
          >
            <Plus size={GLYPH_SIZE} aria-hidden="true" />
          </button>
        </div>

        <div className={styles['paneActions']}>
          <button
            type="button"
            className={styles['iconButton']}
            aria-label={pane.treeOpen ? CODE_PANEL_COPY.hideFileTree : CODE_PANEL_COPY.showFileTree}
            title={pane.treeOpen ? CODE_PANEL_COPY.hideFileTree : CODE_PANEL_COPY.showFileTree}
            aria-pressed={pane.treeOpen}
            onClick={() => pane.setTreeOpen(!pane.treeOpen)}
          >
            <PanelLeft size={GLYPH_SIZE} aria-hidden="true" />
          </button>
          {active && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={styles['iconButton']}
                  aria-label={CODE_PANEL_COPY.moreActions}
                  title={CODE_PANEL_COPY.moreActions}
                >
                  <MoreHorizontal size={GLYPH_SIZE} aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {!closed && (
                  <DropdownMenuItem asChild>
                    <a
                      href={sessionFileDownloadUrl(session.id, active)}
                      download={fileNameOf(active)}
                    >
                      <Download size={GLYPH_SIZE} aria-hidden="true" />
                      <span>{CODE_PANEL_COPY.download}</span>
                    </a>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onSelect={() => {
                    void navigator.clipboard?.writeText(active).catch(() => undefined);
                  }}
                >
                  <Copy size={GLYPH_SIZE} aria-hidden="true" />
                  <span>{CODE_PANEL_COPY.copyPath}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <button
            type="button"
            className={styles['iconButton']}
            aria-label={pane.expanded ? CODE_PANEL_COPY.collapsePane : CODE_PANEL_COPY.expandPane}
            title={pane.expanded ? CODE_PANEL_COPY.collapsePane : CODE_PANEL_COPY.expandPane}
            aria-pressed={pane.expanded}
            onClick={() => pane.setExpanded(!pane.expanded)}
          >
            {pane.expanded ? (
              <Minimize2 size={GLYPH_SIZE} aria-hidden="true" />
            ) : (
              <Maximize2 size={GLYPH_SIZE} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className={styles['iconButton']}
            aria-label={CODE_PANEL_COPY.closePane}
            title={CODE_PANEL_COPY.closePane}
            onClick={pane.close}
          >
            <X size={GLYPH_SIZE} aria-hidden="true" />
          </button>
        </div>
      </div>

      {active && (
        <div className={styles['paneMeta']}>
          <span className={styles['badge']}>{CODE_PANEL_COPY.readOnly}</span>
          <span className={styles['paneMetaPath']}>{active}</span>
        </div>
      )}

      {showTip && (
        <div className={styles['tip']}>
          <span>{CODE_PANEL_COPY.treeTip}</span>
          <button
            type="button"
            className={styles['tipAction']}
            onClick={() => {
              dismissTip();
              pane.setTreeOpen(true);
            }}
          >
            {CODE_PANEL_COPY.treeTipAction}
          </button>
          <button type="button" className={styles['tipAction']} onClick={dismissTip}>
            {CODE_PANEL_COPY.treeTipDismiss}
          </button>
        </div>
      )}

      <div className={styles['paneBody']}>
        {pane.treeOpen && (
          <nav className={styles['tree']} aria-label={CODE_PANEL_COPY.fileTreeLabel}>
            <FileTreeList nodes={tree} active={active} onOpen={pane.openFile} />
            {listFailed && <p className={styles['help']}>{CODE_PANEL_COPY.fileTreeUnavailable}</p>}
          </nav>
        )}
        {active ? (
          <SessionFileViewer
            key={active}
            session={session}
            path={active}
            revision={revision}
            turnRunning={turnRunning}
            cache={cache}
          />
        ) : (
          <div className={styles['emptyPane']}>{CODE_PANEL_COPY.pickFile}</div>
        )}
      </div>
    </aside>
  );
}
