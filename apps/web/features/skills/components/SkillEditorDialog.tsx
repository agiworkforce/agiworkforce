'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Spinner,
  Textarea,
  useConfirmAction,
  useUnsavedChangesGuard,
} from '@agiworkforce/ui';
import {
  parseUploadedSkillDraft,
  validateSkillDraft,
  SKILL_DRAFT_BODY_MAX_LENGTH,
  SKILL_DRAFT_DESCRIPTION_MAX_LENGTH,
  SKILL_DRAFT_NAME_MAX_LENGTH,
  type SkillDraft,
} from '@agiworkforce/skills/validation';

export interface SkillEditorInitialSkill {
  name: string;
  description: string;
  body: string;
}

export interface SkillEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'create' | 'edit';
  initialSkill?: SkillEditorInitialSkill | null;
  bodyLoading?: boolean;
  bodyError?: string | null;
  submitting?: boolean;
  submitError?: string | null;
  onSubmit: (draft: SkillDraft) => Promise<void> | void;
  workspaceShare?: SkillWorkspaceShare | null;
}

export interface SkillWorkspaceShare {
  sharing: boolean;
  shared: boolean;
  error: string | null;
  onShare: () => Promise<void> | void;
}

const EMPTY_DRAFT: SkillDraft = { name: '', description: '', body: '' };
const IMPORT_ACCEPT = '.md,text/markdown,text/plain';
const IMPORT_MAX_BYTES = SKILL_DRAFT_BODY_MAX_LENGTH * 2;
const IMPORT_TOO_LARGE = 'That file is too large to be a SKILL.md.';
const IMPORT_UNREADABLE = 'That file could not be read.';

const errorIdOf = (fieldId: string) => `${fieldId}-error`;

function describedByError(fieldId: string, message: string | undefined) {
  return message ? ({ 'aria-invalid': true, 'aria-describedby': errorIdOf(fieldId) } as const) : {};
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  return message ? (
    <p id={errorIdOf(id)} role="alert" className="text-xs text-danger">
      {message}
    </p>
  ) : null;
}

export function SkillEditorDialog({
  open,
  onOpenChange,
  mode,
  initialSkill = null,
  bodyLoading = false,
  bodyError = null,
  submitting = false,
  submitError = null,
  onSubmit,
  workspaceShare = null,
}: SkillEditorDialogProps) {
  const { confirm: confirmShare, dialog: shareDialog } = useConfirmAction();
  const [draft, setDraft] = useState<SkillDraft>(EMPTY_DRAFT);
  const [touched, setTouched] = useState(false);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const importInputRef = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const descriptionId = useId();
  const bodyId = useId();
  const initialName = initialSkill?.name ?? '';
  const initialDescription = initialSkill?.description ?? '';
  const initialBody = initialSkill?.body ?? '';
  const editorTitle = mode === 'create' ? 'New skill' : 'Edit skill';

  useEffect(() => {
    if (!open) return;
    setDraft({ name: initialName, description: initialDescription, body: initialBody });
    setTouched(false);
    setImportErrors([]);
  }, [open, mode, initialName, initialDescription, initialBody]);

  const importSkillFile = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > IMPORT_MAX_BYTES) {
      setImportErrors([IMPORT_TOO_LARGE]);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setImportErrors([IMPORT_UNREADABLE]);
        return;
      }
      const parsed = parseUploadedSkillDraft(reader.result);
      if (!parsed.ok) {
        setImportErrors(parsed.errors);
        return;
      }
      setImportErrors([]);
      setTouched(false);
      setDraft(parsed.draft);
    };
    reader.onerror = () => setImportErrors([IMPORT_UNREADABLE]);
    reader.readAsText(file);
  }, []);

  const baseline = initialSkill ?? EMPTY_DRAFT;
  const dirty =
    open &&
    !submitting &&
    (draft.name !== baseline.name ||
      draft.description !== baseline.description ||
      draft.body !== baseline.body);
  const { confirmDiscard, dialog: discardDialog } = useUnsavedChangesGuard({
    dirty,
    description:
      mode === 'create'
        ? "This skill isn't created yet. Leaving discards it."
        : "Your changes to this skill aren't saved. Leaving discards them.",
  });

  const requestClose = (next: boolean) => {
    if (next) {
      onOpenChange(true);
      return;
    }
    confirmDiscard(() => onOpenChange(false));
  };

  const validation = validateSkillDraft(draft);
  const fieldErrors = touched ? validation.fields : {};
  const draftErrors =
    touched && Object.keys(validation.fields).length === 0 ? validation.errors : [];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched(true);
    if (!validation.ok) {
      const { name, description } = validation.fields;
      document.getElementById(name ? nameId : description ? descriptionId : bodyId)?.focus();
      return;
    }
    await onSubmit({
      name: draft.name.trim(),
      description: draft.description.trim(),
      body: draft.body.trim(),
    });
  }

  return (
    <>
      <Dialog open={open} onOpenChange={requestClose}>
        <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editorTitle}</DialogTitle>
            <DialogDescription>
              Instructions the model follows when your prompt matches the description.
            </DialogDescription>
          </DialogHeader>
          <form
            aria-label={editorTitle}
            onSubmit={handleSubmit}
            className="flex min-h-0 flex-1 flex-col gap-4 p-1"
          >
            <div className="relative -m-1 flex min-h-0 flex-auto scroll-p-1 flex-col gap-4 overflow-y-auto p-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => importInputRef.current?.click()}
                >
                  Import a SKILL.md
                </Button>
                <p className="text-xs text-muted-foreground">
                  Fills these fields from the file&rsquo;s frontmatter and body.
                </p>
                <input
                  ref={importInputRef}
                  type="file"
                  accept={IMPORT_ACCEPT}
                  className="hidden"
                  onChange={importSkillFile}
                  aria-label="Import a SKILL.md file"
                />
              </div>
              {importErrors.length > 0 ? (
                <ul role="alert" className="list-disc space-y-1 ps-4 text-xs text-danger">
                  {importErrors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              ) : null}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={nameId}>Name</Label>
                <Input
                  id={nameId}
                  value={draft.name}
                  onChange={(event) => setDraft((prev) => ({ ...prev, name: event.target.value }))}
                  placeholder="release-notes"
                  maxLength={SKILL_DRAFT_NAME_MAX_LENGTH}
                  autoFocus={mode === 'create'}
                  {...describedByError(nameId, fieldErrors.name)}
                />
                <FieldError id={nameId} message={fieldErrors.name} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={descriptionId}>Description</Label>
                <Textarea
                  id={descriptionId}
                  value={draft.description}
                  onChange={(event) =>
                    setDraft((prev) => ({ ...prev, description: event.target.value }))
                  }
                  placeholder="What this does and when to use it."
                  rows={2}
                  maxLength={SKILL_DRAFT_DESCRIPTION_MAX_LENGTH}
                  {...describedByError(descriptionId, fieldErrors.description)}
                />
                <FieldError id={descriptionId} message={fieldErrors.description} />
              </div>
              <div className="flex flex-1 flex-col gap-1.5">
                <Label htmlFor={bodyId}>Instructions</Label>
                {bodyLoading ? (
                  <p className="text-xs text-muted-foreground">Loading current instructions…</p>
                ) : (
                  <Textarea
                    id={bodyId}
                    value={draft.body}
                    onChange={(event) =>
                      setDraft((prev) => ({ ...prev, body: event.target.value }))
                    }
                    placeholder="Step-by-step instructions the model follows when this skill is selected."
                    rows={12}
                    className="min-h-[220px] resize-y font-mono text-xs"
                    spellCheck={false}
                    maxLength={SKILL_DRAFT_BODY_MAX_LENGTH}
                    {...describedByError(bodyId, fieldErrors.body)}
                  />
                )}
                <FieldError id={bodyId} message={fieldErrors.body} />
                {bodyError ? (
                  <p role="alert" className="text-xs text-danger">
                    {bodyError}
                  </p>
                ) : null}
              </div>
              {mode === 'edit' && workspaceShare ? (
                <section
                  aria-label="Share with your workspace"
                  className="flex flex-col gap-2 rounded-lg border border-border p-3"
                >
                  <p className="text-sm font-medium text-foreground">Share with your workspace</p>
                  <p className="text-xs text-muted-foreground">
                    Every member can add it from Skills. Publish again after changes.
                  </p>
                  {workspaceShare.error ? (
                    <p role="alert" className="text-xs text-danger">
                      {workspaceShare.error}
                    </p>
                  ) : null}
                  {workspaceShare.shared ? (
                    <p role="status" className="text-xs text-foreground">
                      Shared. Members can add it from Skills now.
                    </p>
                  ) : null}
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={workspaceShare.sharing || dirty}
                      aria-busy={workspaceShare.sharing}
                      onClick={() =>
                        confirmShare({
                          title: `Share ${baseline.name} with your workspace?`,
                          description:
                            'Everyone in the workspace can see its instructions and files and use it. An admin can retire it later, but copies people made stay.',
                          confirmLabel: 'Share with workspace',
                          onConfirm: () => workspaceShare.onShare(),
                        })
                      }
                    >
                      {workspaceShare.sharing ? <Spinner size="sm" aria-hidden="true" /> : null}
                      Share with workspace
                    </Button>
                  </div>
                </section>
              ) : null}
            </div>
            {draftErrors.length > 0 ? (
              <ul role="alert" className="list-disc space-y-1 ps-4 text-xs text-danger">
                {draftErrors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            ) : null}
            {submitError ? (
              <p role="alert" className="text-xs text-danger">
                {submitError}
              </p>
            ) : null}
            <DialogFooter role="group" aria-label="Skill actions">
              <Button type="button" variant="ghost" onClick={() => requestClose(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || bodyLoading}>
                {submitting ? 'Saving…' : mode === 'create' ? 'Create skill' : 'Save changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {discardDialog}
      {shareDialog}
    </>
  );
}
