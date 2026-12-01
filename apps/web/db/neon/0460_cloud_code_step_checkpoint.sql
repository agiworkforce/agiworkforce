-- =============================================================================
-- Migration 0460: a Code step keeps how its file stood before the step wrote it
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : a Code session with no repository has nothing to put a file back to,
--          so a turn's change chip could not offer Undo. The agent loop now reads
--          a file's earlier state just before a write or edit step runs and
--          stores it with that step: the earlier text, "did not exist", or the
--          reason it was not kept (binary, over the size bound, unreadable).
--          Undo restores it in the sandbox, or deletes a file that was new.
--
-- Shape  : cloud_code_agent_steps gains checkpoint jsonb, null for every step
--          that wrote no file and for every step recorded before this migration.
--          It is never sent to the client: the transcript reads only whether a
--          step has a restorable one. The row is deleted with its turn, as the
--          rest of the step is, so the copy never outlives the session record.
--
-- Bound  : the application keeps at most 128 KiB of text per file and only the
--          first write to a file in a turn; the check below is the ceiling the
--          database enforces on the stored document, which JSON escaping can
--          grow past the raw size.
--
-- Access : unchanged. The step table's policies cover the new column.
--
-- Empty  : existing steps keep a null checkpoint and show no Undo.
--
-- Depends: 0082 (cloud_code_agent_steps)
-- =============================================================================

begin;

alter table public.cloud_code_agent_steps
  add column if not exists checkpoint jsonb;

alter table public.cloud_code_agent_steps
  add constraint cloud_code_agent_steps_checkpoint_bounded
    check (checkpoint is null or octet_length(checkpoint::text) <= 1000000);

comment on column public.cloud_code_agent_steps.checkpoint is
  'How the file a write or edit step changed stood before the step: {path, existed: false}, {path, existed: true, content} or {path, skipped: binary|oversized|unreadable}. Kept so Undo can restore it in the sandbox; never returned to the client.';

commit;
