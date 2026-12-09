'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button, Spinner } from '@agiworkforce/ui';
import { z } from 'zod';
import { computeDerivedArtifactId } from '@agiworkforce/artifacts';
import {
  MANAGED_CLOUD_ORGANIZATION_HEADER,
  MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
  MANAGED_CLOUD_WORKSPACES_PATH,
  ManagedCloudAccountWorkspacesSchema,
  ManagedCloudMessageWireSchema,
} from '@agiworkforce/cloud-contracts';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { toUserMessage } from '@/lib/user-error-message';
import { useArtifactsStore } from '@features/chat/stores/artifacts-store';
import {
  readSnapshotMessages,
  type SnapshotMessage,
} from '@features/chat/lib/shared-conversation-snapshot';

const TOKEN_REGEX = /^[A-Za-z0-9_-]{24}$/;
const MESSAGE_BATCH_SIZE = 200;
const MAX_MESSAGE_LENGTH = 100_000;
const PERSONAL_WORKSPACE_LABEL = 'your personal workspace';
const TEAM_WORKSPACE_LABEL = 'your team workspace';

interface SharedSessionResponse {
  title?: unknown;
  model_id?: unknown;
  messages?: unknown;
}

function forkedMessage(message: SnapshotMessage) {
  const metadata = {
    ...(message.artifactDerivation ? { artifactDerivation: message.artifactDerivation } : {}),
    ...(message.attachments.length > 0 ? { sharedAttachments: message.attachments } : {}),
  };
  return {
    role: message.role,
    content: message.content,
    ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
  };
}

function keepArtifacts(
  conversationId: string,
  batch: readonly SnapshotMessage[],
  savedIds: readonly string[],
): void {
  const store = useArtifactsStore.getState();
  batch.forEach((message, index) => {
    const messageId = savedIds[index];
    if (!messageId) return;
    for (const artifact of message.artifacts) {
      store.upsertArtifact({
        id:
          artifact.ordinal === null
            ? crypto.randomUUID()
            : computeDerivedArtifactId(conversationId, messageId, artifact.ordinal),
        type: artifact.type,
        title: artifact.title,
        language: artifact.language,
        content: artifact.content,
        messageId,
        conversationId,
      });
    }
  });
}

const SavedMessagesSchema = z.object({ messages: z.array(ManagedCloudMessageWireSchema) });

function readSavedIds(body: unknown): string[] {
  const parsed = SavedMessagesSchema.safeParse(body);
  return parsed.success ? parsed.data.messages.map((message) => message.id) : [];
}

interface Destination {
  header: string;
  label: string;
}

async function readDestination(): Promise<Destination> {
  const response = await fetch(MANAGED_CLOUD_WORKSPACES_PATH, {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Your workspace could not be confirmed.');
  const workspaces = ManagedCloudAccountWorkspacesSchema.parse(await response.json());
  if (!workspaces.activeOrganizationId) {
    return {
      header: MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
      label: PERSONAL_WORKSPACE_LABEL,
    };
  }
  const active = workspaces.workspaces.find(
    (workspace) => workspace.organizationId === workspaces.activeOrganizationId,
  );
  return { header: workspaces.activeOrganizationId, label: active?.name ?? TEAM_WORKSPACE_LABEL };
}

interface SharePreview {
  title: string;
  modelId: string | undefined;
  messages: SnapshotMessage[];
  destination: Destination;
}

async function createConversation(
  destination: string,
  title: string,
  model?: string,
): Promise<Response> {
  return fetch('/api/chat/conversations', {
    method: 'POST',
    headers: await addCsrfHeaders({
      'Content-Type': 'application/json',
      [MANAGED_CLOUD_ORGANIZATION_HEADER]: destination,
    }),
    credentials: 'include',
    body: JSON.stringify(model ? { title, model } : { title }),
  });
}

async function discardConversation(destination: string, id: string): Promise<boolean> {
  try {
    const response = await fetch(`/api/chat/conversations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: await addCsrfHeaders({ [MANAGED_CLOUD_ORGANIZATION_HEADER]: destination }),
      credentials: 'include',
    });
    return response.ok;
  } catch {
    return false;
  }
}

const LINK_CLASS =
  'text-[var(--chat-accent-primary-text)] underline underline-offset-2 hover:no-underline';
const CONTINUE_LABEL = 'Continue in a new chat';

function messageCountLabel(count: number): string {
  return count === 1 ? '1 message' : `${count} messages`;
}

type Status = 'loading' | 'ready' | 'copying' | 'expired' | 'empty' | 'missing' | 'error';

export function ContinueSharedSession() {
  const router = useRouter();
  const params = useParams<{ token: string }>();
  const token = params?.token ?? '';
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<SharePreview | null>(null);
  const [attempt, setAttempt] = useState(0);
  const startedAttempt = useRef(-1);

  useEffect(() => {
    if (startedAttempt.current === attempt) return;
    startedAttempt.current = attempt;

    if (!TOKEN_REGEX.test(token)) {
      setStatus('missing');
      setError('This share link is invalid.');
      return;
    }

    (async () => {
      try {
        const destination = await readDestination();
        const shareRes = await fetch(`/api/share/${token}`, { credentials: 'include' });
        if (shareRes.status === 410) {
          setStatus('expired');
          return;
        }
        if (shareRes.status === 404) {
          setStatus('missing');
          setError('This shared conversation could not be found.');
          return;
        }
        if (!shareRes.ok) {
          throw new Error('This shared conversation could not be opened.');
        }
        const share = (await shareRes.json()) as SharedSessionResponse;
        const messages = readSnapshotMessages(share.messages, MAX_MESSAGE_LENGTH);
        if (messages.length === 0) {
          setStatus('empty');
          return;
        }
        setPreview({
          title:
            typeof share.title === 'string' && share.title.trim()
              ? share.title.trim().slice(0, 500)
              : 'Shared Session',
          modelId: typeof share.model_id === 'string' ? share.model_id : undefined,
          messages,
          destination,
        });
        setStatus('ready');
      } catch (err) {
        setStatus('error');
        setError(toUserMessage(err, 'This shared conversation could not be opened.'));
      }
    })();
  }, [token, attempt]);

  const copyIntoNewConversation = async (shared: SharePreview) => {
    setStatus('copying');
    const destination = shared.destination.header;
    let createdId: string | null = null;
    try {
      let conversationRes = await createConversation(destination, shared.title, shared.modelId);
      if (!conversationRes.ok && shared.modelId) {
        conversationRes = await createConversation(destination, shared.title);
      }
      if (!conversationRes.ok) {
        throw new Error('Could not start a new conversation from this share.');
      }
      const { conversation } = (await conversationRes.json()) as {
        conversation: { id: string };
      };
      createdId = conversation.id;

      for (let i = 0; i < shared.messages.length; i += MESSAGE_BATCH_SIZE) {
        const batch = shared.messages.slice(i, i + MESSAGE_BATCH_SIZE);
        const bulkRes = await fetch(`/api/chat/conversations/${conversation.id}/messages/bulk`, {
          method: 'POST',
          headers: await addCsrfHeaders({
            'Content-Type': 'application/json',
            [MANAGED_CLOUD_ORGANIZATION_HEADER]: destination,
          }),
          credentials: 'include',
          body: JSON.stringify({ messages: batch.map(forkedMessage) }),
        });
        if (!bulkRes.ok) throw new Error('The shared messages could not be copied.');
        keepArtifacts(conversation.id, batch, readSavedIds(await bulkRes.json()));
      }

      router.replace(`/chat/${conversation.id}`);
    } catch (err) {
      const discarded = createdId !== null && (await discardConversation(destination, createdId));
      setStatus('error');
      setError(
        createdId !== null
          ? discarded
            ? 'The shared messages could not be copied, so no new conversation was kept.'
            : 'The shared messages could not all be copied. A partial copy may be in your chat list.'
          : toUserMessage(err, 'This shared conversation could not be opened.'),
      );
    }
  };

  if (status === 'expired' || status === 'empty' || status === 'missing') {
    const notice =
      status === 'expired'
        ? 'This shared conversation has expired.'
        : status === 'empty'
          ? 'This shared conversation has no messages to continue from.'
          : error;
    return (
      <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-lg font-medium">{notice}</p>
        <Link href="/chat" className={LINK_CLASS}>
          Start a new chat
        </Link>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div
        role="alert"
        className="flex min-h-[60dvh] flex-col items-center justify-center gap-3 px-6 text-center"
      >
        <p className="text-lg font-medium">{error}</p>
        <Button
          variant="outline"
          onClick={() => {
            setError(null);
            setPreview(null);
            setStatus('loading');
            setAttempt((previous) => previous + 1);
          }}
        >
          Try again
        </Button>
        <Link href="/chat" className={LINK_CLASS}>
          Start a new chat
        </Link>
      </div>
    );
  }

  if (status === 'ready' && preview) {
    return (
      <section
        aria-labelledby="continue-shared-title"
        className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-3 px-6 text-center"
      >
        <h1 id="continue-shared-title" className="text-lg font-medium break-words">
          {preview.title}
        </h1>
        <p className="text-sm text-muted-foreground">
          {messageCountLabel(preview.messages.length)} from a shared chat will be copied into a new
          chat in {preview.destination.label}.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <Button onClick={() => void copyIntoNewConversation(preview)}>{CONTINUE_LABEL}</Button>
          <Link href="/chat" className={LINK_CLASS}>
            Cancel
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div
      role="status"
      aria-busy="true"
      className="flex min-h-[60dvh] items-center justify-center gap-3 px-6 text-center text-muted-foreground"
    >
      <Spinner size="sm" role="presentation" aria-hidden="true" />
      <span>
        {status === 'copying' ? 'Setting up your conversation…' : 'Opening the shared chat…'}
      </span>
    </div>
  );
}
