import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PENDING_CONVERSATION_KEY,
  selectDraftContent,
  useChatStore,
} from '@shared/stores/web-chat-store';
import { LIBRARY_FILE_TOO_LARGE_MESSAGE } from '@features/chat/components/Composer/ComposerFilesMenu';
import {
  stageLibraryItemForImageRemix,
  stageLibraryItemForNewChat,
  takeStagedLibraryAttachments,
} from '../library-chat-handoff';

const ITEM = {
  id: 'asset-1',
  file_name: 'brief.pdf',
  mime_type: 'application/pdf',
  kind: 'file',
  byte_count: 4,
  uri: '/api/files/asset-1',
  surface: 'file' as const,
  previewable: false,
  origin: 'uploaded' as const,
  source_surface: 'web',
  provider: null,
  model: null,
  prompt: null,
  created_at: '2026-09-01T00:00:00.000Z',
};

afterEach(() => {
  vi.unstubAllGlobals();
  takeStagedLibraryAttachments();
  useChatStore.getState().clearDraftContent(PENDING_CONVERSATION_KEY);
});

describe('library chat handoff', () => {
  it('stages the stored bytes once, with the draft and mode for the new chat', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('%PDF')),
    );

    await stageLibraryItemForNewChat(ITEM, { workMode: 'agiwork', draft: 'Summarise this' });

    const state = useChatStore.getState();
    expect(state.getComposerToggles(PENDING_CONVERSATION_KEY).workMode).toBe('agiwork');
    expect(selectDraftContent(null)(state)).toBe('Summarise this');

    const staged = takeStagedLibraryAttachments();
    expect(staged).toHaveLength(1);
    expect(staged?.[0]).toBeInstanceOf(File);
    expect(staged?.[0]?.name).toBe('brief.pdf');
    expect(staged?.[0]?.size).toBe(4);
    expect(takeStagedLibraryAttachments()).toBeNull();
  });

  it('remixes a saved image into the composer with its own prompt and image mode', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('PNG')),
    );

    await stageLibraryItemForImageRemix({
      ...ITEM,
      file_name: 'sunset.png',
      mime_type: 'image/png',
      kind: 'image',
      byte_count: 3,
      origin: 'generated' as const,
      prompt: 'a sunset over a pier',
    });

    const state = useChatStore.getState();
    const toggles = state.getComposerToggles(PENDING_CONVERSATION_KEY);
    expect(toggles.imageMode).toBe(true);
    expect(toggles.videoMode).toBe(false);
    expect(selectDraftContent(null)(state)).toBe('a sunset over a pier');

    const staged = takeStagedLibraryAttachments();
    expect(staged?.[0]?.name).toBe('sunset.png');
  });

  it('keeps an unsent new-chat draft and adds the remix prompt after it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('PNG')),
    );
    useChatStore.getState().setDraftContent('my unsent question', PENDING_CONVERSATION_KEY);

    await stageLibraryItemForImageRemix({
      ...ITEM,
      file_name: 'sunset.png',
      mime_type: 'image/png',
      kind: 'image',
      origin: 'generated' as const,
      prompt: 'a sunset over a pier',
    });
    expect(selectDraftContent(null)(useChatStore.getState())).toBe(
      'my unsent question\n\na sunset over a pier',
    );

    await stageLibraryItemForImageRemix({
      ...ITEM,
      file_name: 'untitled.png',
      mime_type: 'image/png',
      kind: 'image',
      origin: 'generated' as const,
      prompt: null,
    });
    expect(selectDraftContent(null)(useChatStore.getState())).toBe(
      'my unsent question\n\na sunset over a pier',
    );
  });

  it('refuses to remix something that is not an image', async () => {
    await expect(stageLibraryItemForImageRemix(ITEM)).rejects.toThrow('Only an image can be');
    expect(takeStagedLibraryAttachments()).toBeNull();
  });

  it('stages nothing when the stored file cannot be read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 })),
    );

    await expect(stageLibraryItemForNewChat(ITEM, { workMode: 'chat' })).rejects.toThrow();
    expect(takeStagedLibraryAttachments()).toBeNull();
  });

  it('stages nothing and says the file is too large when the files route answers 413', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 413 })),
    );

    await expect(stageLibraryItemForNewChat(ITEM, { workMode: 'chat' })).rejects.toThrow(
      LIBRARY_FILE_TOO_LARGE_MESSAGE,
    );
    expect(takeStagedLibraryAttachments()).toBeNull();
  });
});
