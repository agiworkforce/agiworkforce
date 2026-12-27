import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { markConversationGoogleUserData } from '@/lib/connectors/google-user-data';
import { logger } from '@/lib/logger';
import { loadConversationProjectScope } from '@/lib/services/managed-memory-context-service';
import { createPostgresSearchProvider } from '@/lib/services/retrieval-search-service';
import {
  MAX_RESEARCH_FILE_SOURCES,
  researchFileSourcesFromHits,
  type ResearchFileRead,
} from '@/app/api/llm/v1/chat/completions/lib/research-sources';

const CANDIDATE_LIMIT = MAX_RESEARCH_FILE_SOURCES * 3;
const MAX_PER_SOURCE = 2;

/**
 * The saved files of the chat's project and of the Library, searched for a
 * research question (§24). Conversations are left out: the picker offers files,
 * and a chunk of a chat carries none of the rules past-chat recall applies.
 *
 * Reads the retrieval index (migration 0202) rather than a second store, so a
 * document is searchable here exactly when it is searchable anywhere else, and
 * a file removed from the index disappears from research with it.
 *
 * A research run must not fail because the index is cold or the embedding
 * provider is down, so it continues on the web alone; the outcome says whether
 * the files were read, matched nothing or could not be searched, because the
 * person chose them. Without the embedding the index matches only text holding
 * every word of the question, so finding nothing that way is not an answer.
 */
export async function searchResearchFileSources(
  db: DatabaseAdapter,
  input: {
    userId: string;
    organizationId: string | null;
    query: string;
    conversationId: string | null;
    temporaryChat: boolean;
    googleUserDataRouted: boolean;
  },
): Promise<ResearchFileRead> {
  const text = input.query.trim();
  if (input.temporaryChat) return { outcome: 'temporary_chat', sources: [] };
  if (!text) return { outcome: 'no_match', sources: [] };
  let response;
  try {
    const scope = await loadConversationProjectScope(db, input);
    response = await createPostgresSearchProvider({
      db,
      userId: input.userId,
      organizationId: input.organizationId,
      semantic: true,
      healthSpaceProjectId: scope.projectId,
      fileScope: scope,
      googleUserData: input.googleUserDataRouted ? 'include' : 'exclude',
    }).search({
      text,
      kinds: ['library_file', 'project_knowledge'],
      limit: CANDIDATE_LIMIT,
      maxPerSource: MAX_PER_SOURCE,
    });
  } catch (error) {
    logger.warn(
      { error, userId: input.userId },
      '[research] file sources unavailable; the run continues on the web alone',
    );
    return { outcome: 'failed', sources: [] };
  }
  if (
    input.conversationId &&
    response.hits.some((hit) => hit.metadata['googleUserData'] === true)
  ) {
    await markConversationGoogleUserData(db, input.userId, input.conversationId);
  }
  const sources = researchFileSourcesFromHits(response.hits);
  if (sources.length > 0) return { outcome: 'read', sources };
  return { outcome: response.semantic === 'unavailable' ? 'failed' : 'no_match', sources };
}
