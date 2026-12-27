-- Reverses 0491. Nothing is lost but speed: deleting chats and files is slow again.

begin;

drop index if exists public.idx_web_messages_parent;
drop index if exists public.idx_web_conversations_active_leaf;
drop index if exists public.idx_web_conversations_compaction;
drop index if exists public.idx_web_artifacts_message;
drop index if exists public.idx_conversation_branches_branch_point;
drop index if exists public.idx_web_artifact_index_conversation;
drop index if exists public.idx_retrieval_documents_artifact;
drop index if exists public.idx_retrieval_documents_media_asset;
drop index if exists public.idx_retrieval_documents_knowledge_file;
drop index if exists public.idx_retrieval_documents_research_report;
drop index if exists public.idx_media_assets_conversation_reference;
drop index if exists public.idx_chat_file_intakes_conversation;
drop index if exists public.idx_chat_file_intakes_media_asset;
drop index if exists public.idx_voice_sessions_conversation;
drop index if exists public.idx_live_voice_admissions_conversation;
drop index if exists public.idx_live_artifacts_conversation;
drop index if exists public.idx_file_lineage_conversation;
drop index if exists public.idx_work_plans_conversation;
drop index if exists public.idx_connector_tool_session_grants_conversation;
drop index if exists public.idx_mcp_background_tasks_conversation;
drop index if exists public.idx_user_memories_project;

delete from public.schema_migrations where filename = '0491_message_reference_indexes.sql';

commit;
