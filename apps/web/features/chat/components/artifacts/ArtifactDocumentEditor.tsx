'use client';

import { useEffect, useMemo, useRef } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { Markdown } from '@tiptap/markdown';

import { ArtifactCodeEditor, type CodeEditorWrap } from './ArtifactCodeEditor';
import { DocumentFormattingToolbar } from './DocumentFormattingToolbar';
import {
  createDocumentMarkdownManager,
  documentEditorExtensions,
  roundTripsAsDocument,
  settleDocumentEnding,
} from './document-editor-markdown';

export interface ArtifactDocumentEditorProps {
  value: string;
  onChange: (value: string) => void;
  wraps: Readonly<Record<string, CodeEditorWrap>>;
  /** Grows when the person asks to write; a draft that is only shown again leaves the focus alone. */
  focusRequest?: number;
}

const SOURCE_ONLY_NOTICE =
  "Opens as Markdown because the editor can't keep formatting such as math or footnotes.";

function RichDocumentEditor({
  value,
  onChange,
  focusRequest = 0,
}: Omit<ArtifactDocumentEditorProps, 'wraps'>) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const editor = useEditor({
    extensions: [...documentEditorExtensions(), Markdown],
    content: value,
    contentType: 'markdown',
    immediatelyRender: false,
    editorProps: {
      attributes: {
        'aria-label': 'Document',
        'aria-multiline': 'true',
        role: 'textbox',
        class: 'artifact-document-editor__content chat-quiet-field',
      },
    },
    onUpdate: ({ editor: current }) => onChangeRef.current(current.getMarkdown()),
  });
  useEffect(() => {
    if (editor) settleDocumentEnding(editor);
  }, [editor]);
  useEffect(() => {
    if (editor && focusRequest > 0) editor.commands.focus('start', { scrollIntoView: false });
  }, [editor, focusRequest]);

  return (
    <div
      className="flex h-full w-full flex-col pointer-coarse:flex-col-reverse"
      data-testid="artifact-document-editor"
    >
      <div className="artifact-document-editor min-h-0 flex-1 overflow-auto bg-background px-5 py-6 sm:px-8">
        <EditorContent editor={editor} className="mx-auto max-w-3xl" />
      </div>
      {editor ? <DocumentFormattingToolbar editor={editor} /> : null}
    </div>
  );
}

export function ArtifactDocumentEditor({
  value,
  onChange,
  wraps,
  focusRequest = 0,
}: ArtifactDocumentEditorProps) {
  const initialValue = useRef(value).current;
  const editable = useMemo(
    () => roundTripsAsDocument(initialValue, createDocumentMarkdownManager()),
    [initialValue],
  );

  if (editable) {
    return (
      <RichDocumentEditor value={initialValue} onChange={onChange} focusRequest={focusRequest} />
    );
  }
  return (
    <div className="flex h-full w-full flex-col">
      <p
        className="shrink-0 border-b border-border px-4 py-2 text-xs text-muted-foreground"
        role="status"
      >
        {SOURCE_ONLY_NOTICE}
      </p>
      <div className="min-h-0 flex-1">
        <ArtifactCodeEditor
          value={value}
          onChange={onChange}
          language="markdown"
          wraps={wraps}
          ariaLabel="Artifact source"
          focusRequest={focusRequest}
        />
      </div>
    </div>
  );
}
