import 'server-only';

import { COUNCIL_REQUEST_PREFIX } from '@/lib/council/run-id';
import { CLOUD_AGENT_ORPHANED_RUN_AGE_SECONDS } from '@/lib/services/cloud-agent-run-reaper';
import { EXECUTOR_HELD_TASK_STATES } from '@/lib/services/cloud-agent-run-service';

const HELD_STATES = EXECUTOR_HELD_TASK_STATES.map((state) => `'${state}'`).join(', ');

/**
 * Whether an answer is being written in the chat now, for a list to mark. A run nobody touched for
 * longer than the reaper allows is an orphan, and a council writes beside its chat, not in it.
 */
export const CONVERSATION_ANSWERING_SELECT = `exists (
      select 1
        from cloud_agent_runs answering
       where answering.conversation_id = web_conversations.id
         and answering.user_id = web_conversations.user_id
         and answering.state in (${HELD_STATES})
         and answering.cancellation_requested_at is null
         and answering.updated_at >= now() - make_interval(secs => ${CLOUD_AGENT_ORPHANED_RUN_AGE_SECONDS})
         and not starts_with(answering.request_id, '${COUNCIL_REQUEST_PREFIX}')
    ) as answering`;
