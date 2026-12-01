import 'server-only';

import type { AgentFile } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { toIsoTimestamp } from '@/lib/server/iso-timestamps';
import { UPLOAD_ORIGINS } from '@/lib/server/media-assets';

export const AGENT_OUTPUTS_DEFAULT_LIMIT = 50;
export const AGENT_OUTPUTS_MAX_LIMIT = 100;

const UPLOAD_ORIGIN_LITERALS = UPLOAD_ORIGINS.map((origin) => `'${origin}'`).join(', ');

interface AgentOutputRow {
  id: string;
  kind: string;
  mime_type: string;
  byte_size: string | number | null;
  metadata: Record<string, unknown> | null;
  created_at: string | Date;
}

/**
 * The files an agent generated for this person, newest first: generated files
 * (never uploads) that live in a conversation of that agent, the home thread and
 * side chats alike. A file is the person's own, in the workspace they are in, and
 * is left out once it is deleted or belongs to a temporary chat, the same rules
 * the Library applies.
 */
export async function listAgentOutputs(
  db: DatabaseAdapter,
  input: { userId: string; organizationId: string | null; agentId: string; limit?: number },
): Promise<AgentFile[]> {
  const limit = Math.min(
    Math.max(Math.trunc(input.limit ?? AGENT_OUTPUTS_DEFAULT_LIMIT), 1),
    AGENT_OUTPUTS_MAX_LIMIT,
  );
  const rows = await db.query<AgentOutputRow>(
    `select m.id, m.kind, m.mime_type, m.byte_size, m.metadata, m.created_at
       from public.media_assets m
       join public.web_conversations c on c.id = m.conversation_id
      where c.agent_id = $1
        and c.user_id = $2
        and c.deleted_at is null
        and m.user_id = $2
        and m.organization_id is not distinct from $3::uuid
        and not m.temporary_chat
        and m.deleted_at is null
        and coalesce(m.metadata->>'origin', '') not in (${UPLOAD_ORIGIN_LITERALS})
      order by m.created_at desc, m.id desc
      limit $4`,
    [input.agentId, input.userId, input.organizationId, limit],
  );
  return rows.map((row) => {
    const filename = row.metadata?.['filename'];
    return {
      id: row.id,
      name: typeof filename === 'string' && filename.trim() ? filename.trim() : row.kind,
      mimeType: row.mime_type,
      byteSize: Number(row.byte_size ?? 0),
      createdAt: toIsoTimestamp(row.created_at) ?? '',
    };
  });
}
