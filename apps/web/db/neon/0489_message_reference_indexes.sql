-- =============================================================================
-- Migration 0489: deleting a chat or a file finds what refers to it by index
--
-- non-transactional: CREATE INDEX CONCURRENTLY, so that people can go on
-- chatting while the indexes on the largest tables are built.
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : for every message it deletes, Postgres looks for rows that refer to
--          it. Four of those references had no index that starts with their
--          column, so each deleted message read the whole of web_messages,
--          web_artifacts and conversation_branches once and of
--          web_conversations twice. Measured with 600,000 messages and 90,000
--          artifacts, deleting one person's 30 chats took 39 seconds. The app
--          stops a statement after 15, so account deletion, workspace
--          retention and the purge of temporary chats would never finish.
--
--          The same is true once per deleted chat for ten tables, of which
--          media_assets and chat_file_intakes grow with every attached file:
--          with 60,000 rows in each, deleting 500 chats read both 500 times.
--          media_assets, voice_sessions and mcp_background_tasks had an index
--          on the column that leaves out deleted, closed or delivered rows, and
--          Postgres cannot use such an index here because it must find them
--          all. A deleted file read chat_file_intakes, and a deleted artifact,
--          file, project source or research report read retrieval_documents.
--          A deleted project read the memories of everybody to find its own.
--
-- What   : one index for each of those columns, without the rows that hold null
--          where the column allows it. No other condition may be added.
--
-- Locks  : none that stop a read or a write. If a build fails the runner
--          records nothing, and the next run drops what is left and starts over.
--
-- Access : indexes only; grants and row policies are unchanged.
--
-- Depends: 0001 (web_messages), 0010 and 0135 (user_memories, project_id),
--          0022 (conversation_branches), 0039 (web_artifacts), 0107 (media_assets.conversation_id), 0121
--          (web_artifact_index), 0156 (parent_id, active_leaf_message_id), 0164
--          (compaction_summary_through_message_id), 0202 (retrieval_documents),
--          0237 (work_plans), 0257 (file_lineage), 0260 (voice_sessions), 0364
--          (connector_tool_session_grants), 0380 (live_artifacts), 0422
--          (chat_file_intakes), 0434 (live_voice_admissions), 0486
--          (mcp_background_tasks)
-- =============================================================================

drop index concurrently if exists public.idx_web_messages_parent;
create index concurrently idx_web_messages_parent
  on public.web_messages (parent_id)
  where parent_id is not null;

drop index concurrently if exists public.idx_web_conversations_active_leaf;
create index concurrently idx_web_conversations_active_leaf
  on public.web_conversations (active_leaf_message_id)
  where active_leaf_message_id is not null;

drop index concurrently if exists public.idx_web_conversations_compaction;
create index concurrently idx_web_conversations_compaction
  on public.web_conversations (compaction_summary_through_message_id)
  where compaction_summary_through_message_id is not null;

drop index concurrently if exists public.idx_web_artifacts_message;
create index concurrently idx_web_artifacts_message
  on public.web_artifacts (message_id)
  where message_id is not null;

drop index concurrently if exists public.idx_conversation_branches_branch_point;
create index concurrently idx_conversation_branches_branch_point
  on public.conversation_branches (branch_point_message_id)
  where branch_point_message_id is not null;

drop index concurrently if exists public.idx_web_artifact_index_conversation;
create index concurrently idx_web_artifact_index_conversation
  on public.web_artifact_index (conversation_id);

drop index concurrently if exists public.idx_retrieval_documents_artifact;
create index concurrently idx_retrieval_documents_artifact
  on public.retrieval_documents (artifact_id)
  where artifact_id is not null;

drop index concurrently if exists public.idx_retrieval_documents_media_asset;
create index concurrently idx_retrieval_documents_media_asset
  on public.retrieval_documents (media_asset_id)
  where media_asset_id is not null;

drop index concurrently if exists public.idx_retrieval_documents_knowledge_file;
create index concurrently idx_retrieval_documents_knowledge_file
  on public.retrieval_documents (project_knowledge_file_id)
  where project_knowledge_file_id is not null;

drop index concurrently if exists public.idx_retrieval_documents_research_report;
create index concurrently idx_retrieval_documents_research_report
  on public.retrieval_documents (research_report_id)
  where research_report_id is not null;

drop index concurrently if exists public.idx_media_assets_conversation_reference;
create index concurrently idx_media_assets_conversation_reference
  on public.media_assets (conversation_id)
  where conversation_id is not null;

drop index concurrently if exists public.idx_chat_file_intakes_conversation;
create index concurrently idx_chat_file_intakes_conversation
  on public.chat_file_intakes (conversation_id)
  where conversation_id is not null;

drop index concurrently if exists public.idx_chat_file_intakes_media_asset;
create index concurrently idx_chat_file_intakes_media_asset
  on public.chat_file_intakes (media_asset_id)
  where media_asset_id is not null;

drop index concurrently if exists public.idx_voice_sessions_conversation;
create index concurrently idx_voice_sessions_conversation
  on public.voice_sessions (conversation_id)
  where conversation_id is not null;

drop index concurrently if exists public.idx_live_voice_admissions_conversation;
create index concurrently idx_live_voice_admissions_conversation
  on public.live_voice_admissions (conversation_id)
  where conversation_id is not null;

drop index concurrently if exists public.idx_live_artifacts_conversation;
create index concurrently idx_live_artifacts_conversation
  on public.live_artifacts (conversation_id);

drop index concurrently if exists public.idx_file_lineage_conversation;
create index concurrently idx_file_lineage_conversation
  on public.file_lineage (conversation_id)
  where conversation_id is not null;

drop index concurrently if exists public.idx_work_plans_conversation;
create index concurrently idx_work_plans_conversation
  on public.work_plans (conversation_id)
  where conversation_id is not null;

drop index concurrently if exists public.idx_connector_tool_session_grants_conversation;
create index concurrently idx_connector_tool_session_grants_conversation
  on public.connector_tool_session_grants (conversation_id);

drop index concurrently if exists public.idx_mcp_background_tasks_conversation;
create index concurrently idx_mcp_background_tasks_conversation
  on public.mcp_background_tasks (conversation_id)
  where conversation_id is not null;

drop index concurrently if exists public.idx_user_memories_project;
create index concurrently idx_user_memories_project
  on public.user_memories (project_id)
  where project_id is not null;
