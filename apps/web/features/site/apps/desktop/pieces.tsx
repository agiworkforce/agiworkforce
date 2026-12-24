import { AlertTriangle, ArrowRight, Clock, Laptop } from 'lucide-react';
import { PRODUCT_NAMES, TOOL_APPROVAL_ACTION_LABELS } from '@agiworkforce/types';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { AppComposer } from '@/features/marketing/components/app-preview/AppPreviews';
import { Piece } from '@/features/site/features/kit';
import type { DeskShortcut } from './MacDesk';
import styles from './pieces.module.css';

/*
 * Parts of the desktop app at the size a Mac draws them. The questions are the ones the app asks,
 * with an example folder where a real one would be named.
 */

const { deny, allow, alwaysAllow } = TOOL_APPROVAL_ACTION_LABELS;
const ALLOW_SESSION = `${allow} this session`;

function Prompt({
  question,
  detail,
  answers,
  warning = false,
}: {
  question: string;
  detail: string;
  answers: readonly string[];
  warning?: boolean;
}) {
  return (
    <div className={styles['prompt']}>
      <span className={styles['promptMark']}>
        <AgiMark size={44} />
        {warning ? <AlertTriangle /> : null}
      </span>
      <b>{question}</b>
      <p>{detail}</p>
      <span className={styles['answers']}>
        {answers.map((answer) => (
          <span key={answer}>{answer}</span>
        ))}
      </span>
    </div>
  );
}

export function FolderPiece() {
  return (
    <Piece label="Example of the question before a folder is read" bare>
      <div className={styles['stage']}>
        <Prompt
          question={`Allow ${PRODUCT_NAMES.desktop} to read files in ~/Documents/Launch?`}
          detail="The agent wants to read the contents of files in this folder."
          answers={[deny, ALLOW_SESSION, alwaysAllow]}
        />
      </div>
    </Piece>
  );
}

export function ScreenPiece() {
  return (
    <Piece label="Example of the question before the screen is used" bare>
      <div className={styles['stage']}>
        <Prompt
          warning
          question={`Allow ${PRODUCT_NAMES.desktop} to read the screen and control the mouse and keyboard?`}
          detail="It lasts until you quit the app; there is no permanent grant from this prompt."
          answers={[deny, ALLOW_SESSION]}
        />
      </div>
    </Piece>
  );
}

export function ShortcutPiece({ shortcuts }: { shortcuts: readonly DeskShortcut[] }) {
  return (
    <Piece label="Shortcuts the app starts out with" bare>
      <ul className={styles['shortcuts']}>
        {shortcuts.map((shortcut) => (
          <li key={shortcut.label}>
            {shortcut.label}
            <span>
              {shortcut.keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Piece>
  );
}

const ROUTINES = [
  { name: 'Weekly plan', when: 'Every Monday at 08:30' },
  { name: 'File the receipts', when: 'Every day at 18:00' },
] as const;

export function SchedulePiece() {
  return (
    <Piece label="Example of recurring work on this computer" bare>
      <div className={styles['routines']}>
        <p>
          <Laptop />
          On this computer
        </p>
        <ul>
          {ROUTINES.map((routine) => (
            <li key={routine.name}>
              <b>{routine.name}</b>
              <span>
                <Clock />
                {routine.when}
              </span>
            </li>
          ))}
        </ul>
        <p className={styles['asleep']}>Local runs are suspended until this computer wakes.</p>
      </div>
    </Piece>
  );
}

export function PairPiece() {
  return (
    <Piece label="The extension and the app, paired" bare>
      <div className={styles['pair']}>
        <span>
          <AgiMark size={28} />
          {PRODUCT_NAMES.extension}
        </span>
        <ArrowRight />
        <span>
          <AgiMark size={28} />
          {PRODUCT_NAMES.desktop}
        </span>
      </div>
    </Piece>
  );
}

export function ComposerPiece() {
  return (
    <Piece label="The message box of a desktop chat" bare>
      <div className={styles['composer']}>
        <AppComposer draft="Turn these notes into a release note." />
      </div>
    </Piece>
  );
}
