'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight, NotebookPen } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Spinner, useConfirmAction, useUnsavedChangesGuard } from '@agiworkforce/ui';
import { onDemand } from '@shared/components/OnDemand';
import { PROJECT_NOTES_FILE_NAME } from '@/lib/project-notes';
import { toUserMessage } from '@/lib/user-error-message';
import { readChatMutationError } from '@features/chat/lib/chatMutationError';
import {
  listProjectKnowledgeFiles,
  uploadProjectKnowledgeFile,
} from '../services/project-knowledge-upload';

const NotesEditor = onDemand(
  () =>
    import('@features/chat/components/artifacts/ArtifactDocumentEditor').then(
      (module) => module.ArtifactDocumentEditor,
    ),
  {
    Loading: () => (
      <div className="flex justify-center p-4">
        <Spinner size="sm" aria-label="Opening the notes" />
      </div>
    ),
  },
);

const NO_WRAPS = {};
const NOTES_NOT_LOADED = 'Your notes could not be loaded.';

interface StoredNotes {
  /** Null while the project has no notes. */
  fileId: string | null;
  text: string;
}

type NotesState =
  | { status: 'loading' }
  /** `newer` is what someone else saved since the draft was started, until the person decides. */
  | { status: 'ready'; saved: StoredNotes; newer?: boolean }
  | { status: 'failed'; reason: string };

/** Its message is a sentence written for the person. */
class NotesNotLoadedError extends Error {}

async function readNotes(projectId: string): Promise<StoredNotes> {
  const files = await listProjectKnowledgeFiles(projectId);
  const notes = files.find((file) => file.fileName === PROJECT_NOTES_FILE_NAME);
  if (!notes) return { fileId: null, text: '' };
  const response = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/knowledge-files/${encodeURIComponent(notes.id)}`,
    { credentials: 'include' },
  );
  if (!response.ok) {
    throw new NotesNotLoadedError(
      response.status === 429
        ? await readChatMutationError(response, NOTES_NOT_LOADED)
        : NOTES_NOT_LOADED,
    );
  }
  return { fileId: notes.id, text: await response.text() };
}

export function ProjectNotes(props: {
  projectId: string;
  readOnly: boolean;
  onSaved?: () => void;
}) {
  return <ProjectNotesSession key={props.projectId} {...props} />;
}

function ProjectNotesSession({
  projectId,
  readOnly,
  onSaved,
}: {
  projectId: string;
  readOnly: boolean;
  onSaved?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<NotesState>({ status: 'loading' });
  const [draft, setDraft] = useState('');
  const [editorKey, setEditorKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const lifetime = useRef(0);
  const mounted = useRef(false);
  const loadPending = useRef(false);
  const loadStarted = useRef(false);
  const savePending = useRef(false);
  const { confirm: confirmDiscard, dialog: newerDialog } = useConfirmAction();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      lifetime.current += 1;
      loadStarted.current = false;
      loadPending.current = false;
      savePending.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (!mounted.current || loadPending.current) return;
    loadPending.current = true;
    const owner = lifetime.current;
    loadStarted.current = true;
    setState({ status: 'loading' });
    try {
      const saved = await readNotes(projectId);
      if (owner !== lifetime.current) return;
      setState({ status: 'ready', saved });
      setDraft(saved.text);
      setEditorKey((key) => key + 1);
    } catch (error) {
      if (owner !== lifetime.current) return;
      setState({
        status: 'failed',
        reason:
          error instanceof NotesNotLoadedError
            ? toUserMessage(error, NOTES_NOT_LOADED)
            : NOTES_NOT_LOADED,
      });
    } finally {
      if (owner === lifetime.current) loadPending.current = false;
    }
  }, [projectId]);

  useEffect(() => {
    if (open && !loadStarted.current) void load();
  }, [open, load]);

  const takeNewerNotes = (text: string) =>
    confirmDiscard({
      title: 'Use the newer notes?',
      description: 'What you wrote here has not been saved and will be lost.',
      confirmLabel: 'Use newer notes',
      onConfirm: () => {
        setState((current) =>
          current.status === 'ready' ? { status: 'ready', saved: current.saved } : current,
        );
        setDraft(text);
        setEditorKey((key) => key + 1);
      },
    });

  const save = async () => {
    if (!mounted.current || savePending.current || readOnly || state.status !== 'ready') return;
    savePending.current = true;
    const owner = lifetime.current;
    const submitted = draft;
    const markSaved = (fileId: string) => {
      setState({ status: 'ready', saved: { fileId, text: submitted } });
      toast.success('Notes saved. The assistant uses them as a source in this project.');
      onSaved?.();
    };
    setSaving(true);
    try {
      const { id } = await uploadProjectKnowledgeFile({
        projectId,
        file: new File([submitted], PROJECT_NOTES_FILE_NAME, { type: 'text/markdown' }),
        replacesFileId: state.saved.fileId,
      });
      if (owner !== lifetime.current) return;
      markSaved(id);
    } catch (error) {
      if (owner !== lifetime.current) return;
      if (error instanceof Error && 'status' in error && error.status === 409) {
        const latest = await readNotes(projectId).catch(() => null);
        if (owner !== lifetime.current) return;
        // An earlier save whose answer was lost: the newer notes are these.
        if (latest?.fileId && latest.text === submitted) {
          markSaved(latest.fileId);
          return;
        }
        if (latest && latest.fileId !== state.saved.fileId) {
          setState({ status: 'ready', saved: latest, newer: true });
          return;
        }
      }
      toast.error(toUserMessage(error, 'Your notes were not saved'));
    } finally {
      if (owner === lifetime.current) {
        savePending.current = false;
        setSaving(false);
      }
    }
  };

  const dirty = !readOnly && state.status === 'ready' && draft !== state.saved.text;
  const { dialog: discardDialog } = useUnsavedChangesGuard({
    dirty,
    description: 'Your notes have not been saved. If you leave now, they will be lost.',
  });

  return (
    <section
      className="mb-4 rounded-xl border border-[var(--chat-border)]"
      aria-label="Notes"
      data-testid="project-notes"
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-2 px-3 text-start text-sm font-medium text-foreground"
        data-testid="project-notes-toggle"
      >
        <NotebookPen className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <span className="flex-1">Notes</span>
        <span className="text-xs font-normal text-muted-foreground">
          Kept beside your sources and used as one
        </span>
        <ChevronRight
          className={`h-4 w-4 text-muted-foreground transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open ? (
        <div className="border-t border-[var(--chat-border)]">
          {state.status === 'loading' ? (
            <div className="flex justify-center p-4">
              <Spinner size="sm" aria-label="Loading your notes" />
            </div>
          ) : state.status === 'failed' ? (
            <div
              className="flex items-center gap-2 p-3 text-sm text-muted-foreground"
              role="status"
            >
              {state.reason}
              <button type="button" onClick={() => void load()} className="underline">
                Try again
              </button>
            </div>
          ) : readOnly ? (
            <pre className="whitespace-pre-wrap p-3 text-sm text-foreground">
              {state.saved.text || 'No notes yet.'}
            </pre>
          ) : (
            <>
              <div className="h-72">
                <NotesEditor key={editorKey} value={draft} onChange={setDraft} wraps={NO_WRAPS} />
              </div>
              {state.newer ? (
                <div
                  role="alert"
                  data-testid="project-notes-newer"
                  className="border-t border-[var(--chat-border)] p-3 text-sm text-foreground"
                >
                  <p>
                    {state.saved.fileId
                      ? 'These notes were changed somewhere else after you opened them, so yours were not saved. The newer notes are below. Copy what you want to keep into yours, then save again to replace them.'
                      : 'These notes were removed somewhere else after you opened them, so yours were not saved. Save again to add them back.'}
                  </p>
                  {state.saved.fileId ? (
                    <>
                      <pre
                        aria-label="Newer notes"
                        tabIndex={0}
                        className="my-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-[var(--chat-border)] p-3 text-sm text-foreground"
                      >
                        {state.saved.text}
                      </pre>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => takeNewerNotes(state.saved.text)}
                      >
                        Use newer notes
                      </Button>
                    </>
                  ) : null}
                </div>
              ) : null}
              <div className="flex items-center justify-end gap-2 border-t border-[var(--chat-border)] px-3 py-2">
                {dirty ? (
                  <span className="text-xs text-muted-foreground">Unsaved changes</span>
                ) : null}
                <Button
                  size="sm"
                  onClick={() => void save()}
                  disabled={!dirty || saving}
                  data-testid="project-notes-save"
                >
                  {saving ? 'Saving…' : 'Save notes'}
                </Button>
              </div>
            </>
          )}
        </div>
      ) : null}
      {discardDialog}
      {newerDialog}
    </section>
  );
}
