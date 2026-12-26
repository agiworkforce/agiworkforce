'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Spinner,
  translateUi,
  translateUiPlural,
  useConfirmAction,
} from '@agiworkforce/ui';
import { Building2, Check, Copy, Globe2, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  useShareConversation,
  type ShareAudience,
  type ShareExpiryDays,
} from '../../hooks/use-share-conversation';
import { toastCopied } from '../../lib/copied-toast';
import { memoWhenClosed } from '@shared/lib/memo-when-closed';
import { TEMPORARY_CHAT_SHARE_REFUSAL } from '@/lib/temporary-chat-policy';
import { sessionExpiredRedirect } from '@/lib/server/session-expired';

const EXPIRY_OPTIONS: ReadonlyArray<{ days: ShareExpiryDays; label: string; detail?: string }> = [
  { days: 1, label: '1 day' },
  { days: 7, label: '7 days', detail: 'Recommended' },
  { days: 30, label: '30 days' },
];

export interface ShareConversationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationTitle?: string;
  modelId?: string;
  conversationId?: string | null;
  conversationLoadError?: string | null;
}

function formatExpiry(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'the selected date';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function ShareConversationDialogImpl({
  open,
  onOpenChange,
  conversationTitle,
  modelId,
  conversationId,
  conversationLoadError,
}: ShareConversationDialogProps) {
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const [expiryDays, setExpiryDays] = useState<ShareExpiryDays>(7);
  const [chosenAudience, setChosenAudience] = useState<ShareAudience>('public');
  const [copied, setCopied] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const refocusAfterRevokeRef = useRef(false);
  const [confirmationView, setConfirmationView] =
    useState<ReturnType<typeof useShareConversation>['view']>(null);
  const {
    view,
    isViewCurrent,
    workspace,
    publicLinksOff,
    workspacePending,
    workspaceUnavailable,
    share,
    updateLink,
    revoke,
    setAudience,
    isSharing,
    isTemporary,
    activeShare,
    inventoryIncomplete: linksUnconfirmed,
    checkingShare,
    loadingChat,
    error,
    sessionExpired,
    cancelPending,
  } = useShareConversation(conversationTitle, modelId, conversationId, open);
  const inventoryIncomplete = linksUnconfirmed && !sessionExpired;
  const confirming = confirmDialog !== null && confirmationView === view && isViewCurrent();
  const confirmForView = (request: Parameters<typeof confirm>[0]) => {
    if (!isViewCurrent()) return;
    setConfirmationView(view);
    confirm({
      ...request,
      onConfirm: async () => {
        if (!isViewCurrent()) return;
        await request.onConfirm();
      },
    });
  };
  const chatLoadError = loadingChat ? (conversationLoadError ?? null) : null;
  const shownError = workspaceUnavailable ? error : (chatLoadError ?? error);
  const pendingStatus = workspacePending
    ? 'Confirming your workspace'
    : workspaceUnavailable
      ? null
      : checkingShare
        ? 'Checking whether this chat is already shared'
        : loadingChat && !chatLoadError
          ? 'Loading this chat'
          : null;
  const expiryLabel = useMemo(
    () => EXPIRY_OPTIONS.find((option) => option.days === expiryDays)?.label ?? '7 days',
    [expiryDays],
  );

  const workspaceMembers = activeShare?.workspace?.memberCount ?? 0;
  const memberLabel = translateUiPlural('settings', 'counts.members', workspaceMembers, {
    one: '{{count}} member',
    other: '{{count}} members',
  });

  // A new link can be limited to the workspace before it exists. Once the
  // workspace has refused a public link, the workspace is the only audience left.
  const createAudience: ShareAudience =
    workspace && (publicLinksOff || chosenAudience === 'organization') ? 'organization' : 'public';

  useEffect(() => {
    refocusAfterRevokeRef.current = false;
    setCopied(false);
    setChosenAudience('public');
  }, [view]);

  useEffect(() => {
    if (!isViewCurrent() || confirming || !refocusAfterRevokeRef.current) return;
    refocusAfterRevokeRef.current = false;
    contentRef.current?.focus();
  }, [confirming, isViewCurrent]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) cancelPending();
    onOpenChange(nextOpen);
  };

  const handleAudienceChange = (next: ShareAudience) => {
    if (!isViewCurrent() || inventoryIncomplete || !activeShare || next === activeShare.audience)
      return;
    const apply = async () => {
      const ok = await setAudience(next);
      if (!ok || !isViewCurrent()) return;
      toast.success(
        next === 'organization'
          ? 'Only your workspace can open this now'
          : 'Anyone with the link can open this now',
      );
    };
    const several = activeShare.linkCount > 1;
    confirmForView(
      next === 'organization'
        ? {
            title: several
              ? `Limit all ${activeShare.linkCount} links to your workspace?`
              : 'Limit this to your workspace?',
            description: several
              ? `All ${activeShare.linkCount} links stop opening, so anyone outside your workspace who already has one loses access. Your ${memberLabel} can open them instead. You can switch back, and the links stay the same.`
              : `The link stops opening, so anyone outside your workspace who already has it loses access. Your ${memberLabel} can open it instead. You can switch back, and the link stays the same.`,
            confirmLabel: 'Share with workspace',
            onConfirm: apply,
          }
        : {
            title: several
              ? `Make all ${activeShare.linkCount} links readable by anyone who has one?`
              : 'Make this readable by anyone with the link?',
            description: several
              ? `Anyone holding one of the ${activeShare.linkCount} links can read the transcript without signing in, including people outside your workspace and anyone they forward it to. Sharing them back cannot un-share a copy somebody has already taken.`
              : 'Anyone holding the link can read the transcript without signing in, including people outside your workspace and anyone they forward it to. Sharing it back cannot un-share a copy somebody has already taken.',
            confirmLabel: several ? 'Open all links' : 'Open the link',
            onConfirm: apply,
          },
    );
  };

  const handleUpdateLink = () => {
    if (!isViewCurrent() || inventoryIncomplete || !activeShare) return;
    const several = activeShare.linkCount > 1;
    const readers = several
      ? `This chat has ${activeShare.linkCount} live links, which may have gone to different people, and all of them change. Everyone who can open any of them`
      : activeShare.audience === 'organization'
        ? 'Everyone in your workspace'
        : 'Anyone with the link';
    const added =
      activeShare.newMessages > 0
        ? `, including ${activeShare.newMessagesVary ? 'up to ' : ''}${translateUiPlural(
            'common',
            'counts.messages',
            activeShare.newMessages,
            { one: '{{count}} message', other: '{{count}} messages' },
          )} added since ${several ? 'they were' : 'it was'} shared`
        : '';
    confirmForView({
      title: several ? `Update all ${activeShare.linkCount} links?` : 'Update the shared link?',
      description: `${readers} will see this chat as it is now${added}. The snapshot ${several ? 'each link shows' : 'it shows'} today is replaced and cannot be restored.`,
      confirmLabel: several ? 'Update all links' : 'Update link',
      onConfirm: async () => {
        if ((await updateLink()) && isViewCurrent()) toast.success('Link updated');
      },
    });
  };

  const handleRevoke = () => {
    if (!isViewCurrent() || (!activeShare && !inventoryIncomplete)) return;
    const scope = inventoryIncomplete
      ? {
          title: 'Revoke every link to this chat?',
          description:
            'This request revokes the existing live links to this chat, including older ones that could not be checked, and withdraws their workspace grants. Revoked links cannot be restored. It does not prevent someone from creating another link.',
          confirmLabel: 'Revoke all links',
        }
      : activeShare && activeShare.linkCount > 1
        ? {
            title: `Revoke all ${activeShare.linkCount} links?`,
            description: `This chat has ${activeShare.linkCount} live links, and all of them stop working. Anyone holding one loses access immediately, and any workspace grant is withdrawn. A new link can be created, but it will be a different URL, and the old ones stay dead.`,
            confirmLabel: 'Revoke all links',
          }
        : {
            title: 'Revoke this share?',
            description:
              activeShare?.audience === 'organization'
                ? 'Everyone in your workspace loses access immediately, and the grant is withdrawn. A new share can be created, but it will be a different URL, the old one stays dead.'
                : 'Anyone holding the link loses access immediately. A new link can be created, but it will be a different URL, the old one stays dead.',
            confirmLabel: 'Revoke share',
          };
    confirmForView({
      ...scope,
      onConfirm: async () => {
        const revoked = await revoke();
        if (isViewCurrent()) refocusAfterRevokeRef.current = revoked;
      },
    });
  };

  const handleCopy = async () => {
    if (!isViewCurrent() || !activeShare) return;
    try {
      await navigator.clipboard.writeText(activeShare.url);
      if (!isViewCurrent()) return;
      setCopied(true);
      toastCopied('Link copied');
      window.setTimeout(() => {
        if (isViewCurrent()) setCopied(false);
      }, 2000);
    } catch {
      if (!isViewCurrent()) return;
      toast.error('Could not copy the link. Select it and copy manually.');
    }
  };

  return (
    <>
      {confirming ? confirmDialog : null}
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent ref={contentRef} className="max-w-lg">
          <DialogHeader className="text-start">
            <DialogTitle className="flex items-center gap-2">
              {activeShare ? (
                <Check className="h-5 w-5 text-success-text" />
              ) : (
                <Globe2 className="h-5 w-5" />
              )}
              {inventoryIncomplete
                ? 'Chat links'
                : activeShare
                  ? activeShare.audience === 'organization'
                    ? 'Shared with your workspace'
                    : 'Public link ready'
                  : 'Share chat'}
            </DialogTitle>
            <DialogDescription>
              {inventoryIncomplete
                ? 'Some older links may not be shown. Their access could not be confirmed.'
                : activeShare
                  ? activeShare.audience === 'organization'
                    ? `Everyone in your workspace can read this ${activeShare.messageCount}-message snapshot until ${formatExpiry(activeShare.expiresAt)}. Nobody else can, link or not.`
                    : `Anyone with this link can read this ${activeShare.messageCount}-message snapshot until ${formatExpiry(activeShare.expiresAt)}.`
                  : 'Shares a read-only copy of the chat as it is now. Later messages aren’t added.'}
              {activeShare && !inventoryIncomplete
                ? ' Messages added after it was shared stay private until you update the link, which keeps the same address.'
                : null}
            </DialogDescription>
          </DialogHeader>

          {inventoryIncomplete ? (
            <p role="status" className="text-sm text-warning-text">
              The full list of links could not be confirmed. Changing the audience and updating all
              links are unavailable. You can revoke every existing live link to this chat. Creating
              a new link does not close older links.
            </p>
          ) : null}

          {pendingStatus ? (
            <div
              role="status"
              className="flex items-center gap-2 py-2 text-sm text-muted-foreground"
            >
              <Spinner size="sm" aria-hidden="true" />
              <span>{pendingStatus}</span>
            </div>
          ) : workspaceUnavailable || loadingChat || sessionExpired ? null : activeShare ? (
            <div className="space-y-4">
              <div className="flex gap-2">
                <Input autoFocus aria-label="Conversation link" readOnly value={activeShare.url} />
                <Button variant="outline" onClick={() => void handleCopy()} disabled={isSharing}>
                  {copied ? <Check className="me-2 h-4 w-4" /> : <Copy className="me-2 h-4 w-4" />}
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>

              {activeShare.workspace ? (
                <div className="space-y-2" data-testid="share-audience">
                  <label
                    htmlFor="share-audience-select"
                    className="block text-sm font-medium text-foreground"
                  >
                    Who can open this
                  </label>
                  <select
                    id="share-audience-select"
                    value={activeShare.audience}
                    disabled={isSharing || inventoryIncomplete}
                    onChange={(event) =>
                      handleAudienceChange(
                        event.target.value === 'organization' ? 'organization' : 'public',
                      )
                    }
                    className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground"
                  >
                    <option value="public">Anyone with the link</option>
                    <option value="organization">
                      Everyone in this workspace ({activeShare.workspace.memberCount})
                    </option>
                  </select>
                </div>
              ) : null}

              {activeShare.linkCount > 1 && !inventoryIncomplete ? (
                <p className="text-sm text-muted-foreground" data-testid="share-link-count">
                  This chat has {activeShare.linkCount} live links. Update link and Revoke share act
                  on all of them.
                </p>
              ) : null}

              {activeShare.audience === 'organization' ? (
                <div className="flex gap-2 rounded-lg border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    The link now refuses everyone outside your workspace. Your {memberLabel} can
                    open it while signed in, until it expires.
                  </p>
                </div>
              ) : (
                <div className="flex gap-2 rounded-lg border border-warning-fill/20 bg-warning-fill/5 p-3 text-sm text-muted-foreground">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning-text" />
                  <p>
                    The link does not require sign-in. Remove secrets, personal data, and private
                    files before sharing it.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium text-foreground">
                  Link expires after
                </legend>
                {EXPIRY_OPTIONS.map((option) => (
                  <label
                    key={option.days}
                    className="flex cursor-pointer items-center justify-between rounded-lg border border-border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                  >
                    <span>
                      <span className="block text-sm font-medium text-foreground">
                        {option.label}
                      </span>
                      {option.detail ? (
                        <span className="block text-xs text-muted-foreground">{option.detail}</span>
                      ) : null}
                    </span>
                    <input
                      type="radio"
                      name="share-expiry"
                      value={option.days}
                      checked={expiryDays === option.days}
                      onChange={() => setExpiryDays(option.days)}
                      className="h-4 w-4 accent-primary"
                    />
                  </label>
                ))}
              </fieldset>
              {workspace && !isTemporary ? (
                <div className="space-y-2" data-testid="share-create-audience">
                  <label
                    htmlFor="share-create-audience-select"
                    className="block text-sm font-medium text-foreground"
                  >
                    {translateUi('chat', 'shareAudience.label', 'Who can open this')}
                  </label>
                  <select
                    id="share-create-audience-select"
                    value={createAudience}
                    disabled={isSharing}
                    onChange={(event) =>
                      setChosenAudience(
                        event.target.value === 'organization' ? 'organization' : 'public',
                      )
                    }
                    className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground"
                  >
                    <option value="public" disabled={publicLinksOff}>
                      {translateUi('chat', 'shareAudience.public', 'Anyone with the link')}
                    </option>
                    <option value="organization">
                      {translateUi(
                        'chat',
                        'shareAudience.workspace',
                        'Everyone in this workspace ({{count}})',
                        { count: workspace.memberCount },
                      )}
                    </option>
                  </select>
                  {publicLinksOff ? (
                    <p role="status" className="text-sm text-muted-foreground">
                      {translateUi(
                        'chat',
                        'shareAudience.publicLinksOff',
                        'Your workspace has turned off public links. You can still share this chat with your workspace.',
                      )}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {isTemporary ? (
                <div
                  data-testid="share-temporary-notice"
                  className="flex gap-2 rounded-lg border border-border bg-muted/30 p-3 text-sm text-muted-foreground"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>{TEMPORARY_CHAT_SHARE_REFUSAL}</p>
                </div>
              ) : createAudience === 'organization' ? (
                <div className="flex gap-2 rounded-lg border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    {translateUi(
                      'chat',
                      'shareAudience.workspaceNotice',
                      'Only members of your workspace can open the link, and only while signed in. Nobody else can, link or not.',
                    )}
                  </p>
                </div>
              ) : (
                <div className="flex gap-2 rounded-lg border border-warning-fill/20 bg-warning-fill/5 p-3 text-sm text-muted-foreground">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning-text" />
                  <p>Anyone with the link can read the snapshot without signing in.</p>
                </div>
              )}
            </div>
          )}

          {shownError ? (
            <p role="alert" className="text-sm text-danger">
              {shownError}
            </p>
          ) : null}

          <DialogFooter key={activeShare ? 'shared' : 'unshared'}>
            {sessionExpired ? (
              <>
                <Button variant="outline" onClick={() => handleOpenChange(false)}>
                  Cancel
                </Button>
                <Button asChild>
                  <a href={sessionExpiredRedirect(`/chat/${conversationId}?share=true`)}>
                    {translateUi('errors', 'http.signInAgain', 'Sign in again')}
                  </a>
                </Button>
              </>
            ) : null}
            {!sessionExpired && !activeShare && inventoryIncomplete ? (
              <Button variant="destructive" onClick={handleRevoke} disabled={isSharing}>
                <Trash2 className="me-2 h-4 w-4" />
                Revoke every link
              </Button>
            ) : null}
            {sessionExpired ? null : activeShare ? (
              <>
                <Button variant="destructive" onClick={handleRevoke} disabled={isSharing}>
                  <Trash2 className="me-2 h-4 w-4" />
                  {inventoryIncomplete ? 'Revoke every link' : 'Revoke share'}
                </Button>
                <Button
                  variant="outline"
                  onClick={handleUpdateLink}
                  disabled={isSharing || inventoryIncomplete}
                >
                  <RefreshCw className="me-2 h-4 w-4" />
                  Update link
                </Button>
                <Button variant="outline" onClick={() => handleOpenChange(false)}>
                  Done
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => handleOpenChange(false)}>
                  Cancel
                </Button>
                <Button
                  onClick={() => void share(expiryDays, createAudience)}
                  disabled={
                    isSharing ||
                    isTemporary ||
                    checkingShare ||
                    loadingChat ||
                    !isViewCurrent() ||
                    // Public links are off and no workspace audience is open to
                    // this member, so a public link could only be refused again.
                    (publicLinksOff && createAudience === 'public')
                  }
                >
                  {isSharing
                    ? 'Creating…'
                    : createAudience === 'organization'
                      ? translateUi(
                          'chat',
                          'shareAudience.createWorkspace',
                          'Share with workspace · {{expiry}}',
                          { expiry: expiryLabel },
                        )
                      : `Create public link · ${expiryLabel}`}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export const ShareConversationDialog = memoWhenClosed(ShareConversationDialogImpl);
