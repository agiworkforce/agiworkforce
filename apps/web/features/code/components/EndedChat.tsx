'use client';

import type { CloudCodeSession } from '@agiworkforce/types';
import { Archive } from '@agiworkforce/icons';
import { NoticeCard, type NoticeCardAction } from '@agiworkforce/ui';
import {
  BOX_ROW_CLASS,
  BOX_ROW_CONTROLS_CLASS,
  BOX_ROW_START_CLASS,
  MESSAGE_BOX_CONTAINER_CLASS,
} from '@features/chat/components/Composer/message-box';
import { CodeSessionPlace } from './CodeSessionPlace';

/** What stands in the place of the message box once a chat takes no more messages. */
export function EndedChat({
  session,
  line,
  action,
}: {
  session: CloudCodeSession;
  line: string;
  action: NoticeCardAction;
}) {
  return (
    <div className="chat-box-column shrink-0">
      <div className={MESSAGE_BOX_CONTAINER_CLASS} data-testid="code-composer-area">
        <NoticeCard role="status" icon={Archive} title={line} actions={[action]} />
        <div className={BOX_ROW_CLASS}>
          <div className={BOX_ROW_CONTROLS_CLASS}>
            <div className={BOX_ROW_START_CLASS}>
              <CodeSessionPlace session={session} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
