'use client';

import { useEffect, useRef, useState } from 'react';
import { Upload, FileText, HardDrive, X, ExternalLink, Lock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { CONNECTORS_COMING_SOON_LABEL, connectorsReleased } from '@agiworkforce/types';
import { toUserMessage } from '@/lib/user-error-message';
import { Dialog, DialogContent, DialogTitle } from '@agiworkforce/ui';

export const DRIVE_SOURCES_COMING_SOON_NOTE = 'Adding sources from Google Drive is coming soon.';

interface Props {
  open: boolean;
  onClose: () => void;
  onUploadFile: (file: File) => Promise<void>;
  onUploadText: (text: string, title: string) => Promise<void>;
  /** Absent on a project shared with the caller: the server refuses Drive there. */
  onAddFromGoogleDrive?: () => Promise<'added' | 'connect'>;
  isUploading?: boolean;
  accept?: string;
}

export function AddSourcesModal({
  open,
  onClose,
  onUploadFile,
  onUploadText,
  onAddFromGoogleDrive,
  isUploading = false,
  accept,
}: Props) {
  const router = useRouter();
  const driveReleased = connectorsReleased();
  const driveOffered = driveReleased && onAddFromGoogleDrive !== undefined;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textActionRef = useRef<HTMLButtonElement>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);
  const restoreTextActionFocus = useRef(false);

  const [view, setView] = useState<'main' | 'text-input'>('main');
  const [textTitle, setTextTitle] = useState('');
  const [textContent, setTextContent] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      restoreTextActionFocus.current = false;
      setView('main');
      setTextTitle('');
      setTextContent('');
      setIsDragging(false);
      setIsSubmitting(false);
      setSubmitError(null);
    }
  }, [open]);

  useEffect(() => {
    if (view === 'text-input') {
      textInputRef.current?.focus();
    } else if (restoreTextActionFocus.current) {
      restoreTextActionFocus.current = false;
      textActionRef.current?.focus();
    }
  }, [view]);

  function backToSources() {
    restoreTextActionFocus.current = true;
    setView('main');
  }

  async function submitFile(file: File) {
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onUploadFile(file);
      onClose();
    } catch (error) {
      setSubmitError(toUserMessage(error, 'Could not add this source.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void submitFile(file);
    }
  }

  function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      void submitFile(file);
    }
    e.target.value = '';
  }

  async function handleTextSubmit() {
    const text = textContent.trim();
    if (!text) return;
    const title = textTitle.trim() || 'Text note';
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onUploadText(text, title);
      onClose();
    } catch (error) {
      setSubmitError(toUserMessage(error, 'Could not add this source.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleConnectorRoute(path: string) {
    onClose();
    router.push(path);
  }

  async function handleGoogleDrive() {
    if (!onAddFromGoogleDrive) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const outcome = await onAddFromGoogleDrive();
      if (outcome === 'connect') handleConnectorRoute('/connectors');
      else onClose();
    } catch (error) {
      setSubmitError(toUserMessage(error, 'Could not add files from Google Drive.'));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        data-design="agi"
        data-testid="add-sources-modal"
        className="agi-modal-scope block gap-0 p-0 backdrop-blur-none"
        aria-describedby={undefined}
        disableAnimation
        hideCloseButton
        overlayProps={{ className: 'backdrop-blur-none', style: { background: 'rgba(0,0,0,0.6)' } }}
        onEscapeKeyDown={(event) => {
          if (view === 'text-input') {
            event.preventDefault();
            backToSources();
          }
        }}
        style={{
          width: 'calc(100% - 2 * var(--space-4))',
          maxWidth: 520,
          background: 'var(--agi-bg)',
          border: '1px solid var(--agi-rule-strong)',
          borderRadius: 'var(--corner-panel)',
          boxShadow: '0 8px 40px rgba(0,0,0,0.32)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 'var(--space-4) var(--space-5) var(--space-4)',
            borderBottom: '1px solid var(--agi-rule)',
          }}
        >
          <DialogTitle
            style={{
              fontSize: 16,
              fontWeight: 600,
              color: 'var(--agi-ink)',
              margin: 0,
            }}
          >
            {view === 'text-input' ? 'Add text' : 'Add sources'}
          </DialogTitle>
          <button
            type="button"
            aria-label="Close"
            className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            onClick={onClose}
            style={{
              width: 30,
              height: 30,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 'var(--corner-field)',
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: 'var(--agi-ink-2)',
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLButtonElement).style.background = 'var(--agi-bg-3)';
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
            }}
          >
            <X style={{ width: 16, height: 16 }} aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 'var(--space-5) var(--space-5) var(--space-5)' }}>
          {view === 'main' ? (
            <>
              {/* Drag-drop zone */}
              <div
                data-testid="add-sources-dropzone"
                data-file-drop-zone=""
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                style={{
                  border: `2px dashed ${isDragging ? 'var(--color-primary)' : 'var(--agi-rule-strong)'}`,
                  borderRadius: 'var(--corner-surface)',
                  padding: 'var(--space-6) var(--space-4)',
                  textAlign: 'center',
                  background: isDragging
                    ? 'color-mix(in srgb, var(--color-primary) 12%, transparent)'
                    : 'var(--agi-bg-2)',
                  transition: 'border-color 0.15s, background 0.15s',
                  marginBottom: 'var(--space-5)',
                }}
              >
                <p
                  style={{
                    fontSize: 14,
                    fontWeight: 500,
                    color: 'var(--agi-ink)',
                    margin: '0 0 var(--space-1)',
                  }}
                >
                  Drag sources here
                </p>
                <p
                  style={{
                    fontSize: 12,
                    color: 'var(--agi-ink-2)',
                    margin: 0,
                    lineHeight: 1.5,
                  }}
                >
                  Or use the options below to upload files, add text, or connect services.
                </p>
              </div>

              {/* Source-type buttons row */}
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {/* Upload */}
                <SourceButton
                  icon={<Upload style={{ width: 20, height: 20 }} aria-hidden="true" />}
                  label="Upload"
                  description="Files from your device"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading || isSubmitting}
                />

                {/* Text input */}
                <SourceButton
                  ref={textActionRef}
                  icon={<FileText style={{ width: 20, height: 20 }} aria-hidden="true" />}
                  label="Text input"
                  description="Paste or type text"
                  onClick={() => setView('text-input')}
                />

                {/* Google Drive */}
                {!driveReleased ? (
                  <ComingSoonSourceButton
                    icon={<HardDrive style={{ width: 20, height: 20 }} aria-hidden="true" />}
                    label="Google Drive"
                  />
                ) : driveOffered ? (
                  <SourceButton
                    icon={<HardDrive style={{ width: 20, height: 20 }} aria-hidden="true" />}
                    label="Google Drive"
                    description="Pick files from your Drive"
                    onClick={() => void handleGoogleDrive()}
                    disabled={isUploading || isSubmitting}
                  />
                ) : null}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept={accept}
                style={{ display: 'none' }}
                onChange={handleFileInputChange}
                data-testid="add-sources-file-input"
              />

              {/* Connector note */}
              {driveReleased && !driveOffered ? (
                <p
                  data-testid="add-sources-drive-shared-note"
                  style={{
                    marginTop: 'var(--space-4)',
                    fontSize: 12,
                    color: 'var(--agi-ink-2)',
                    textAlign: 'center',
                    lineHeight: 1.5,
                  }}
                >
                  Google Drive files can’t be added to a shared project, so each person reads Drive
                  with their own access.
                </p>
              ) : driveReleased ? (
                <p
                  style={{
                    marginTop: 'var(--space-4)',
                    fontSize: 12,
                    color: 'var(--agi-ink-2)',
                    textAlign: 'center',
                    lineHeight: 1.5,
                  }}
                >
                  Google Drive needs its connector.{' '}
                  <button
                    type="button"
                    onClick={() => handleConnectorRoute('/connectors')}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      fontSize: 12,
                      color: 'var(--color-primary)',
                      cursor: 'pointer',
                      textDecoration: 'underline',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 'var(--space-1)',
                    }}
                  >
                    Set up connectors
                    <ExternalLink style={{ width: 10, height: 10 }} aria-hidden="true" />
                  </button>
                </p>
              ) : (
                <p
                  data-testid="add-sources-connectors-coming-soon"
                  style={{
                    marginTop: 'var(--space-4)',
                    fontSize: 12,
                    color: 'var(--agi-ink-2)',
                    textAlign: 'center',
                    lineHeight: 1.5,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 'var(--space-1)',
                  }}
                >
                  <Lock style={{ width: 12, height: 12, flexShrink: 0 }} aria-hidden="true" />
                  {DRIVE_SOURCES_COMING_SOON_NOTE}
                </p>
              )}
              {submitError ? (
                <p
                  role="alert"
                  style={{ margin: 'var(--space-3) 0 0', color: 'var(--agi-error)', fontSize: 12 }}
                >
                  {submitError}
                </p>
              ) : null}
            </>
          ) : (
            <>
              <div style={{ marginBottom: 'var(--space-3)' }}>
                <label
                  htmlFor="add-sources-text-title"
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 500,
                    color: 'var(--agi-ink-2)',
                    marginBottom: 'var(--space-1)',
                  }}
                >
                  Title (optional)
                </label>
                <input
                  id="add-sources-text-title"
                  type="text"
                  className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  value={textTitle}
                  onChange={(e) => setTextTitle(e.target.value)}
                  placeholder="e.g. Project notes"
                  maxLength={120}
                  style={{
                    width: '100%',
                    padding: 'var(--space-2) var(--space-3)',
                    borderRadius: 'var(--corner-field)',
                    border: '1px solid var(--agi-rule-strong)',
                    background: 'var(--agi-bg-2)',
                    color: 'var(--agi-ink)',
                    fontSize: 13,
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div style={{ marginBottom: 'var(--space-4)' }}>
                <label
                  htmlFor="add-sources-text-content"
                  style={{
                    display: 'block',
                    fontSize: 12,
                    fontWeight: 500,
                    color: 'var(--agi-ink-2)',
                    marginBottom: 'var(--space-1)',
                  }}
                >
                  Content
                </label>
                <textarea
                  id="add-sources-text-content"
                  ref={textInputRef}
                  className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  placeholder="Paste or type text to add as a source..."
                  rows={8}
                  style={{
                    width: '100%',
                    padding: 'var(--space-2) var(--space-3)',
                    borderRadius: 'var(--corner-field)',
                    border: '1px solid var(--agi-rule-strong)',
                    background: 'var(--agi-bg-2)',
                    color: 'var(--agi-ink)',
                    fontSize: 13,
                    fontFamily: 'inherit',
                    resize: 'vertical',
                    boxSizing: 'border-box',
                    lineHeight: 1.55,
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={backToSources}
                  style={{
                    padding: 'var(--space-2) var(--space-4)',
                    borderRadius: 'var(--corner-pill)',
                    border: '1px solid var(--agi-rule-strong)',
                    background: 'transparent',
                    color: 'var(--agi-ink-2)',
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={!textContent.trim() || isUploading || isSubmitting}
                  onClick={() => void handleTextSubmit()}
                  style={{
                    padding: 'var(--space-2) var(--space-4)',
                    borderRadius: 'var(--corner-pill)',
                    border: 'none',
                    background:
                      textContent.trim() && !isUploading && !isSubmitting
                        ? 'var(--color-primary)'
                        : 'var(--agi-bg-3)',
                    color:
                      textContent.trim() && !isUploading && !isSubmitting
                        ? 'var(--agi-bg)'
                        : 'var(--agi-ink-2)',
                    fontSize: 13,
                    fontWeight: 500,
                    cursor:
                      textContent.trim() && !isUploading && !isSubmitting
                        ? 'pointer'
                        : 'not-allowed',
                    transition: 'background 0.15s, color 0.15s',
                  }}
                  data-testid="add-sources-text-submit"
                >
                  {isUploading || isSubmitting ? 'Saving...' : 'Add text'}
                </button>
              </div>
              {submitError ? (
                <p
                  role="alert"
                  style={{ margin: 'var(--space-3) 0 0', color: 'var(--agi-error)', fontSize: 12 }}
                >
                  {submitError}
                </p>
              ) : null}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface SourceButtonProps {
  ref?: React.Ref<HTMLButtonElement>;
  icon: React.ReactNode;
  label: string;
  description: string;
  badge?: string;
  onClick: () => void;
  disabled?: boolean;
}

function ComingSoonSourceButton({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <button
      type="button"
      disabled
      aria-label={`${label}, ${CONNECTORS_COMING_SOON_LABEL}`}
      data-testid="add-sources-google-drive-coming-soon"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 'var(--space-2)',
        padding: 'var(--space-4) var(--space-2) var(--space-3)',
        borderRadius: 'var(--corner-surface)',
        border: '1px dashed var(--agi-rule-strong)',
        background: 'var(--agi-bg-2)',
        cursor: 'not-allowed',
        textAlign: 'center',
        width: '100%',
      }}
    >
      <span style={{ color: 'var(--agi-ink-2)' }}>{icon}</span>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--agi-ink)', lineHeight: 1.2 }}>
        {label}
      </span>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 'var(--space-1)',
          fontSize: 12,
          color: 'var(--agi-ink-2)',
          lineHeight: 1.3,
        }}
      >
        <Lock style={{ width: 12, height: 12 }} aria-hidden="true" />
        {CONNECTORS_COMING_SOON_LABEL}
      </span>
    </button>
  );
}

function SourceButton({
  ref,
  icon,
  label,
  description,
  badge,
  onClick,
  disabled,
}: SourceButtonProps) {
  const [hovered, setHovered] = useState(false);

  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 'var(--space-2)',
        padding: 'var(--space-4) var(--space-2) var(--space-3)',
        borderRadius: 'var(--corner-surface)',
        border: `1px solid ${hovered && !disabled ? 'var(--color-primary)' : 'var(--agi-rule-strong)'}`,
        background:
          hovered && !disabled
            ? 'color-mix(in srgb, var(--color-primary) 12%, transparent)'
            : 'var(--agi-bg-2)',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        transition: 'border-color 0.15s, background 0.15s',
        textAlign: 'center',
        width: '100%',
      }}
    >
      <span style={{ color: hovered && !disabled ? 'var(--color-primary)' : 'var(--agi-ink-2)' }}>
        {icon}
      </span>
      <span
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: 'var(--agi-ink)',
          lineHeight: 1.2,
        }}
      >
        {label}
      </span>
      {badge ? (
        <span
          style={{
            fontSize: 12,
            color: 'var(--color-primary)',
            background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
            borderRadius: 'var(--corner-pill)',
            padding: 'var(--space-1) var(--space-2)',
            fontWeight: 500,
          }}
        >
          {badge}
        </span>
      ) : (
        <span
          style={{
            fontSize: 12,
            color: 'var(--agi-ink-2)',
            lineHeight: 1.3,
          }}
        >
          {description}
        </span>
      )}
    </button>
  );
}
