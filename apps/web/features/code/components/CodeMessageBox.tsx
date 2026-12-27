'use client';

import type { HTMLAttributes, ReactNode } from 'react';
import {
  BOX_ROW_CLASS,
  BOX_ROW_CONTROLS_CLASS,
  BOX_ROW_END_CLASS,
  BOX_ROW_START_CLASS,
  MESSAGE_BOX_CLASS,
  MESSAGE_BOX_CONTAINER_CLASS,
  MESSAGE_BOX_END_CLASS,
  MESSAGE_BOX_SEND_CLASS,
  MESSAGE_BOX_START_CLASS,
  messageBoxBodyClass,
  messageBoxFieldClass,
  messageBoxRowClass,
} from '@features/chat/components/Composer/message-box';
import {
  INPUT_RESTING_HEIGHT_CLASS,
  MESSAGE_FIELD_CLASS,
} from '@features/chat/components/Composer/ComposerInput';
import { focusFollowUpComposer } from '@features/chat/hooks/use-focus-follow-up';
import { markAutomaticFocus } from '@agiworkforce/unified-chat/composer-focus';
import { cn } from '@shared/lib/utils';

const MESSAGE_BOX_ID = 'chat-composer';

export const CODE_FIELD_CLASS = cn(
  MESSAGE_FIELD_CLASS,
  INPUT_RESTING_HEIGHT_CLASS,
  '[field-sizing:content]',
);

/** Puts the person back in the box after a choice that asked for it, without the ring of the Tab key. */
export function returnToMessageBox(): void {
  markAutomaticFocus(document.getElementById(MESSAGE_BOX_ID));
  focusFollowUpComposer();
}

export interface CodeMessageBoxProps {
  /** The two rows of the start page. */
  start?: boolean;
  /** There is something in the box, so the text stands above the buttons. */
  stacked: boolean;
  /** A question the agent waits on, in the place of the box or right above it. */
  question?: ReactNode;
  /** The question has the place of the box; what was typed stays in the hidden box. */
  boxHidden?: boolean;
  boxProps?: HTMLAttributes<HTMLDivElement>;
  /** Menus and hidden inputs that belong to the box. */
  children?: ReactNode;
  /** Files and pictures, above the text. */
  attachments?: ReactNode;
  field: ReactNode;
  attach?: ReactNode;
  /** Left of the microphone, so that the microphone and Send keep their places. */
  options?: ReactNode;
  microphone?: ReactNode;
  send: ReactNode;
  /** While a person dictates, this has the place of the text and the buttons. */
  dictation?: ReactNode;
  place?: ReactNode;
  choices?: ReactNode;
  testId: string;
}

/** The message box of a chat with its row below, drawn as on Home. */
export function CodeMessageBox({
  start = false,
  stacked,
  question,
  boxHidden = false,
  boxProps,
  children,
  attachments,
  field,
  attach,
  options,
  microphone,
  send,
  dictation,
  place,
  choices,
  testId,
}: CodeMessageBoxProps) {
  const shape = { start, stacked: start || stacked };
  return (
    <div className={MESSAGE_BOX_CONTAINER_CLASS} data-testid={testId}>
      {question ? <div className={cn(!boxHidden && 'mb-2')}>{question}</div> : null}
      <div
        id={MESSAGE_BOX_ID}
        data-testid="code-composer-field"
        hidden={boxHidden}
        className={cn(MESSAGE_BOX_CLASS, boxHidden && 'hidden')}
        {...boxProps}
      >
        {children}
        <div className={messageBoxBodyClass(shape)}>
          {attachments}
          {dictation}
          <div
            className={cn(messageBoxRowClass(shape), dictation ? 'hidden' : 'flex')}
            data-testid="code-composer-controls"
          >
            <div className={messageBoxFieldClass(shape.stacked)}>{field}</div>
            {attach ? <div className={MESSAGE_BOX_START_CLASS}>{attach}</div> : null}
            <div className={MESSAGE_BOX_END_CLASS}>
              {options}
              {microphone}
              <div className={MESSAGE_BOX_SEND_CLASS}>{send}</div>
            </div>
          </div>
        </div>
      </div>
      <div className={BOX_ROW_CLASS} data-testid="code-composer-row">
        <div className={BOX_ROW_CONTROLS_CLASS}>
          <div className={BOX_ROW_START_CLASS} data-testid="code-composer-place">
            {place}
          </div>
          <div className={BOX_ROW_END_CLASS} data-testid="code-composer-choices">
            {choices}
          </div>
        </div>
      </div>
    </div>
  );
}
