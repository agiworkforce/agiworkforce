'use client';

import { useState } from 'react';
import { COUNCIL_LIMITS, type CouncilRun } from '@agiworkforce/cloud-contracts';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  useUiTranslation,
} from '@agiworkforce/ui';

import { useCouncilActions } from '../hooks/use-council-actions';
import { memberName } from '../lib/council-copy';
import { textDirection } from '../lib/text-direction';

const EVERYONE = 'everyone';

/**
 * Says something to the council while it runs. Every later turn of whoever it
 * is for gets it word for word.
 */
export function CouncilMessageBox({
  run,
  agentId,
  onSent,
}: {
  run: CouncilRun;
  /** Set where the message is for one agent only. */
  agentId?: string;
  onSent?: () => void;
}) {
  const { t } = useUiTranslation('chat');
  const { busy, act } = useCouncilActions(run.id);
  const lead = run.agents.find((agent) => agent.function === 'architect') ?? null;
  const [recipient, setRecipient] = useState(EVERYONE);
  const [body, setBody] = useState('');
  const sending = busy === 'message';

  const send = async () => {
    const text = body.trim();
    if (!text || sending) return;
    const target = agentId ?? (recipient === EVERYONE ? null : recipient);
    if (!(await act({ action: 'message', agentId: target, body: text }))) return;
    setBody('');
    onSent?.();
  };

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {agentId || !lead ? null : (
        <Select dir={textDirection()} value={recipient} onValueChange={setRecipient}>
          <SelectTrigger
            aria-label={t('council.message.to', 'Send to')}
            className="h-9 pointer-coarse:min-h-11"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EVERYONE}>{t('council.message.everyone', 'Everyone')}</SelectItem>
            <SelectItem value={lead.id}>{memberName(t, lead)}</SelectItem>
          </SelectContent>
        </Select>
      )}
      <Textarea
        value={body}
        rows={2}
        maxLength={COUNCIL_LIMITS.maxMessageChars}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          void send();
        }}
        placeholder={t('council.message.placeholder', 'Add a fact, a limit or a correction')}
        aria-label={t('council.message.label', 'Message to the council')}
      />
      <div className="flex justify-end">
        <Button
          type="submit"
          size="sm"
          disabled={!body.trim() || sending}
          className="pointer-coarse:min-h-11"
        >
          {sending ? t('council.message.sending', 'Sending…') : t('council.message.send', 'Send')}
        </Button>
      </div>
    </form>
  );
}
