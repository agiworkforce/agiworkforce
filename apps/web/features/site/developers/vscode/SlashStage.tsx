'use client';

import { useId, useState, type ReactNode } from 'react';
import { useTablistKeyboard } from '@agiworkforce/ui';
import { Slate } from '@/features/site/components/Slate';
import { Window } from '@/features/site/components/Window';
import styles from './slash-stage.module.css';

export interface SlashCommand {
  cmd: string;
  desc: string;
  scene: ReactNode;
}

/** The editor, and the commands that change what it is doing. */
export function SlashStage({
  heading,
  label,
  commands,
  start,
  note,
}: {
  heading: ReactNode;
  label: string;
  commands: readonly SlashCommand[];
  start: number;
  /** What the window is and where it stands. */
  note: string;
}) {
  const id = useId();
  const [active, setActive] = useState(start);
  const tabId = (index: number) => `${id}-tab-${index}`;
  const { onKeyDown, tabIndexFor } = useTablistKeyboard({
    count: commands.length,
    active,
    onSelect: setActive,
    tabId,
  });

  return (
    <div className={styles['stage']}>
      <div className={styles['head']}>
        {heading}
        <div
          className={`s-seg ${styles['tabs']}`}
          role="tablist"
          aria-label={label}
          onKeyDown={onKeyDown}
        >
          {commands.map((command, index) => (
            <button
              key={command.cmd}
              type="button"
              role="tab"
              className="s-seg-item"
              id={tabId(index)}
              aria-controls={`${id}-panel-${index}`}
              aria-selected={index === active}
              tabIndex={tabIndexFor(index)}
              onClick={() => setActive(index)}
            >
              {command.cmd}
            </button>
          ))}
        </div>
      </div>
      {commands.map((command, index) => (
        <div
          key={command.cmd}
          role="tabpanel"
          id={`${id}-panel-${index}`}
          aria-labelledby={tabId(index)}
          hidden={index !== active}
          className={styles['panel']}
        >
          <Window shared={index === active}>{command.scene}</Window>
          <Slate end={note}>
            <code>{command.cmd}</code> {command.desc}.
          </Slate>
        </div>
      ))}
    </div>
  );
}
