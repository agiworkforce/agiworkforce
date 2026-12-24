import type { ReactNode } from 'react';
import {
  ArrowUp,
  AtSign,
  Blocks,
  ChevronRight,
  FileText,
  Files,
  GitBranch,
  History,
  MessageSquare,
  MoreHorizontal,
  PanelRight,
  Play,
  Plus,
  Search,
  Slash,
} from 'lucide-react';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import {
  PreviewRoot,
  TrafficLights,
} from '@/features/marketing/components/app-preview/AppPreviews';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { CodeLine } from './code-tokens';
import styles from './editor-scene.module.css';

export interface EditorLine {
  text: string;
  change?: 'add' | 'remove';
  /** The line is part of the visitor's selection. */
  selected?: boolean;
}

/** Numbers a unified change: a removed line keeps its old number, an added one takes the new. */
function numbered(lines: readonly EditorLine[]) {
  let before = 0;
  let after = 0;
  return lines.map((line) => {
    if (line.change !== 'add') before += 1;
    if (line.change !== 'remove') after += 1;
    return { ...line, number: line.change === 'remove' ? before : after };
  });
}

/**
 * The editor with the extension at work: the file, and beside it either the extension's own panel or
 * the `@agi` participant in VS Code's Chat view.
 */
export function EditorScene({
  file,
  symbol,
  lines,
  chat,
  children,
  overlay,
  operable = false,
}: {
  file: string;
  symbol?: string;
  lines: readonly EditorLine[];
  chat: 'panel' | 'native';
  /** What the chat side shows. */
  children: ReactNode;
  overlay?: ReactNode;
  operable?: boolean;
}) {
  const hidden = operable ? true : undefined;
  return (
    <PreviewRoot
      kind="editor"
      label={`Authored example of ${PRODUCT_NAMES.code} for VS Code`}
      className={styles['scene']}
      operable={operable}
    >
      <div className="agi-app-titlebar agi-app-titlebar--editor" aria-hidden={hidden}>
        <TrafficLights />
        <span className="agi-app-command">
          <Search className="agi-app-icon agi-app-icon--sm" />
          greeter
        </span>
        <PanelRight className="agi-app-icon agi-app-quiet" />
      </div>
      <div className="agi-app-editor" data-chat={chat}>
        <div className="agi-app-activity" aria-hidden={hidden}>
          <Files className="agi-app-icon agi-app-icon--lg" />
          <Search className="agi-app-icon agi-app-icon--lg" />
          <GitBranch className="agi-app-icon agi-app-icon--lg" />
          <Play className="agi-app-icon agi-app-icon--lg" />
          <Blocks className="agi-app-icon agi-app-icon--lg" />
          <span className={chat === 'panel' ? 'agi-app-activity-on' : undefined}>
            <AgiMark className="agi-app-mark" />
          </span>
        </div>
        <div className="agi-app-view">
          {chat === 'panel' ? (
            <div className="agi-app-view-head" aria-hidden={hidden}>
              <AgiMark className="agi-app-mark" />
              <span className="agi-app-pill">Cloud</span>
              <Plus className="agi-app-icon agi-app-end" />
              <History className="agi-app-icon" />
              <MoreHorizontal className="agi-app-icon" />
            </div>
          ) : (
            <div className="agi-app-view-head" aria-hidden={hidden}>
              <MessageSquare className="agi-app-icon" />
              <span className="agi-app-view-title">Chat</span>
              <Plus className="agi-app-icon agi-app-end" />
              <History className="agi-app-icon" />
              <MoreHorizontal className="agi-app-icon" />
            </div>
          )}
          <div className="agi-app-view-thread">{children}</div>
          <div className="agi-app-view-composer" aria-hidden={hidden}>
            <span className="agi-app-view-placeholder">
              {chat === 'panel' ? 'Describe a task…' : 'Ask about the code in this workspace'}
            </span>
            <div className="agi-app-view-bar">
              {chat === 'panel' ? (
                <Plus className="agi-app-icon" />
              ) : (
                <AtSign className="agi-app-icon" />
              )}
              <Slash className="agi-app-icon" />
              <span className="agi-app-pill">
                <AgiMark className="agi-app-mark agi-app-mark--sm" />
                Auto
              </span>
              <span className="agi-app-view-send agi-app-end">
                <ArrowUp className="agi-app-icon" />
              </span>
            </div>
          </div>
        </div>
        <div className="agi-app-code">
          <div className="agi-app-code-tabs" aria-hidden={hidden}>
            <span data-active="true">
              <FileText className="agi-app-icon agi-app-icon--sm" />
              {file}
            </span>
          </div>
          <span className="agi-app-crumbs" aria-hidden={hidden}>
            src
            <ChevronRight className="agi-app-icon agi-app-icon--sm" />
            {file}
            {symbol ? (
              <>
                <ChevronRight className="agi-app-icon agi-app-icon--sm" />
                {symbol}
              </>
            ) : null}
          </span>
          <div className="agi-app-code-lines">
            {numbered(lines).map((row, index) => (
              <span
                key={`${index}-${row.text}`}
                className="agi-app-code-row"
                data-change={row.change}
                data-selected={row.selected || undefined}
              >
                <i>{row.number}</i>
                <b>{row.change === 'add' ? '+' : row.change === 'remove' ? '-' : ''}</b>
                <span>
                  <CodeLine line={row.text} language="typescript" />
                </span>
              </span>
            ))}
          </div>
          {overlay}
        </div>
      </div>
      <div className="agi-app-statusbar" aria-hidden={hidden}>
        <span>
          <GitBranch className="agi-app-icon agi-app-icon--sm" />
          main
        </span>
        <span className="agi-app-end">Ln 2, Col 3</span>
        <span>Spaces: 2</span>
        <span>UTF-8</span>
        <span>TypeScript</span>
        <span>
          <AgiMark className="agi-app-mark agi-app-mark--sm" />
        </span>
      </div>
    </PreviewRoot>
  );
}
