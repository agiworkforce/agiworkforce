import { describe, expect, it, vi } from 'vitest';

import {
  APPROVAL_CHECKPOINT_TTL_HOURS,
  DEVICE_CHECKPOINT_TTL_MINUTES,
} from '@/lib/services/checkpoint-ttl';
import { CONVERSATION_NEEDS_YOU_SELECT } from './neon-chat';

vi.mock('server-only', () => ({}));

const sql = CONVERSATION_NEEDS_YOU_SELECT.replace(/\s+/g, ' ');

describe('whether a chat needs the person', () => {
  it('asks for a request that is still open, not only for the state of the run', () => {
    expect(sql).toContain(
      "r.state in ('awaiting_input', 'awaiting_approval') and exists ( select 1 from cloud_agent_approval_checkpoints k",
    );
    expect(sql).toContain("k.state = 'pending'");
  });

  it('stops when the request has run out of the time the server gives it', () => {
    expect(sql).toContain(
      `when k.checkpoint_kind = 'device' then make_interval(mins => ${DEVICE_CHECKPOINT_TTL_MINUTES}) else make_interval(hours => ${APPROVAL_CHECKPOINT_TTL_HOURS})`,
    );
  });

  it('stops when a later message or a later turn has taken its place, a council aside', () => {
    expect(sql).toContain(
      "newer.role = 'user' and newer.deleted_at is null and newer.created_at > asking.created_at",
    );
    expect(sql).toContain(
      "later.created_at > k.created_at and not starts_with(later.request_id, 'council:')",
    );
  });

  it('dates a later message from the answer that asks, not from the request', () => {
    expect(sql).toContain(
      "asking.role = 'assistant' and asking.deleted_at is null and ( asking.id::text = k.request ->> 'assistant_message_id' or asking.metadata -> 'cloudAgentRun' ->> 'runId' = r.id::text )",
    );
    expect(sql).not.toContain('newer.created_at > k.created_at');
  });

  it('keeps a paused run, which waits for the person however long it takes', () => {
    expect(sql).toContain("( r.state = 'paused' or (");
  });
});
