import { create } from 'zustand';
import { memoryRelevanceScore, normalizeMemoryKey } from '@agiworkforce/agent-core';
import { uuidv7 } from '@agiworkforce/utils/uuidv7';
import {
  listMemoryFacts,
  deleteAllMemoryFacts,
  deleteMemoryFact,
  updateMemoryFact,
  togglePinMemoryFact,
  searchMemoryByText,
} from '@/storage/memory';
import type { MemoryFact, MemoryFactSource } from '@/storage/types';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useCloudMemoryStore, type CloudMemoryEntry } from '@/stores/memory/cloudMemoryStore';
import { writeLocalMemoryFact } from '@/src/features/memory/services/localMemoryWriter';
import { useMemorySyncStateStore } from '@/stores/memory/memorySyncStateStore';
import { useCloudSettingsStore } from '@/stores/settings/cloudSettingsStore';
import { api } from '@/services/api';
import { markMemoryForSync, syncNow } from '@/services/cloudSyncEngine';
import { workspaceRequest, type WorkspaceScope } from '@/services/workspaceScope';
import {
  captureAccountScopedUiState,
  isAccountScopedUiStateCurrent,
  type AccountScopedUiState,
} from '@/src/features/auth/services/accountScopedUiState';
import { prohibitedMemoryMessage } from '@agiworkforce/context';
import { MAX_IMPORT_ITEMS, parseManagedMemoryImportCommitResponse } from '@agiworkforce/types';
import { MEMORY_IMPORT_PATH } from '@/src/features/memory/services/memoryImport';
import {
  assertMemoryImportOperationCurrent,
  MEMORY_IMPORT_UNCERTAIN_MESSAGE,
  type MemoryImportOperation,
} from '@/src/features/memory/services/memoryImportOperation';

export type { MemoryFact };

export type MemoryEntry = MemoryFact;

interface MemoryState {
  entries: MemoryFact[];
  filteredEntries: MemoryFact[];
  loading: boolean;
  error: string | null;
  searchQuery: string;

  fetchMemories: () => Promise<void>;
  addMemory: (fact: string) => Promise<string | null>;
  updateMemory: (id: string, fact: string) => Promise<string | null>;
  deleteMemory: (id: string) => Promise<void>;
  /** `workspaceScope` is the workspace the person was told about; the listed one when left out. */
  resetMemories: (workspaceScope?: WorkspaceScope) => Promise<boolean>;
  togglePin: (id: string) => Promise<void>;
  setSearchQuery: (query: string) => void;
  bulkInsert: (
    facts: string[],
    sourceName: string,
    operation: MemoryImportOperation,
  ) => Promise<{ inserted: number; skipped: number }>;
  clearError: () => void;
  resetVisibleState: () => void;
}

const MIN_IMPORTED_FACT_CHARS = 3;
const ALREADY_SAVED_MESSAGE = 'That memory is already saved.';
const SIGN_IN_REQUIRED_MESSAGE = 'Sign in to manage Cloud memories';
const ADD_FAILED_MESSAGE = 'Could not add this memory. Try again.';
const UPDATE_FAILED_MESSAGE = 'Could not update this memory. Try again.';
const MEMORY_OFF_ADD_MESSAGE = 'Memory is off. Turn on Memory to add memories.';

function cloudMemoryAcceptsNewEntries(): boolean {
  return (
    useCloudSettingsStore.getState().memoryEnabled &&
    useMemorySyncStateStore.getState().accountMemoryEnabled !== false
  );
}

function keptExistingMessage(keeper: string | undefined): string {
  return keeper
    ? `Kept “${keeper}” instead, because it outranks the new fact. Unpin or edit it to change what is remembered.`
    : 'Kept an existing memory instead, because it outranks the new fact.';
}
function cloudMemoryOrigin(entry: CloudMemoryEntry): MemoryFactSource {
  const raw = entry.origin ?? entry.source;
  if (raw === 'auto') return 'learned';
  return raw.startsWith('imported') ? 'imported' : 'typed';
}

function cloudMemoryFact(entry: CloudMemoryEntry): MemoryFact {
  return {
    id: entry.id,
    fact: entry.content,
    source_conversation_id: entry.sourceConversationId ?? null,
    source_conversation_title: entry.sourceConversationTitle ?? null,
    project_id: entry.projectId ?? null,
    project_name: entry.projectName ?? null,
    pinned: entry.pinned,
    created_at: new Date(entry.createdAt).getTime(),
    updated_at: new Date(entry.updatedAt).getTime(),
    source: cloudMemoryOrigin(entry),
    category: entry.category,
  };
}

function captureMemoryOperationScope(): AccountScopedUiState | null {
  return captureAccountScopedUiState(useChatAppModeStore.getState().appMode);
}

function isMemoryOperationScopeCurrent(
  scope: AccountScopedUiState | null | undefined,
): scope is AccountScopedUiState {
  return isAccountScopedUiStateCurrent(scope, useChatAppModeStore.getState().appMode);
}

export const useMemoryStore = create<MemoryState>()((set, get) => ({
  entries: [],
  filteredEntries: [],
  loading: false,
  error: null,
  searchQuery: '',

  fetchMemories: async () => {
    const operationScope = captureMemoryOperationScope();
    if (!operationScope) {
      set({
        entries: [],
        filteredEntries: [],
        loading: false,
        error: null,
        searchQuery: '',
      });
      return;
    }
    set({ loading: true, error: null });
    try {
      const isCloud = operationScope.scope === 'cloud';
      let entries: MemoryFact[];
      if (isCloud) {
        const cloudEntries = useCloudMemoryStore
          .getState()
          .entries.filter((e) => !e.isDeleted)
          .map(cloudMemoryFact)
          .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.created_at - a.created_at);
        entries = cloudEntries;
      } else {
        entries = await listMemoryFacts({ limit: 500 });
      }
      if (!isMemoryOperationScopeCurrent(operationScope)) return;
      set({ entries, loading: false });

      const { searchQuery } = get();
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        set({ filteredEntries: entries.filter((e) => e.fact.toLowerCase().includes(q)) });
      } else {
        set({ filteredEntries: [] });
      }
    } catch (err) {
      if (!isMemoryOperationScopeCurrent(operationScope)) return;
      set({
        loading: false,
        error: 'Could not load memories. Try again.',
      });
    }
  },

  addMemory: async (fact) => {
    const operationScope = captureMemoryOperationScope();
    if (!operationScope) {
      set({ error: SIGN_IN_REQUIRED_MESSAGE });
      return SIGN_IN_REQUIRED_MESSAGE;
    }
    set({ error: null });
    try {
      const isCloud = operationScope.scope === 'cloud';
      if (isCloud) {
        if (!cloudMemoryAcceptsNewEntries()) {
          set({ error: MEMORY_OFF_ADD_MESSAGE });
          return MEMORY_OFF_ADD_MESSAGE;
        }
        const id = uuidv7();
        const now = new Date().toISOString();
        const cloudEntry = {
          id,
          content: fact.trim(),
          category: null,
          source: 'mobile' as const,
          pinned: false,
          isDeleted: false,
          createdAt: now,
          updatedAt: now,
        };
        useCloudMemoryStore.getState().upsertCloudMemory(cloudEntry);
        markMemoryForSync(id);
        set((state) => {
          if (state.entries.some((existing) => existing.id === id)) return state;
          const entry: MemoryFact = {
            id,
            fact: fact.trim(),
            source_conversation_id: null,
            pinned: false,
            created_at: Date.now(),
            source: 'typed',
          };
          const q = state.searchQuery.trim().toLowerCase();
          const matchesSearch = q.length > 0 && entry.fact.toLowerCase().includes(q);
          return {
            entries: [entry, ...state.entries],
            filteredEntries: matchesSearch
              ? [entry, ...state.filteredEntries]
              : state.filteredEntries,
          };
        });
      } else {
        const result = await writeLocalMemoryFact({ fact: fact.trim(), source: 'typed' });
        if (!isMemoryOperationScopeCurrent(operationScope)) return null;
        if (result.refusedCategory) {
          const refusal = prohibitedMemoryMessage(result.refusedCategory);
          set({ error: refusal });
          return refusal;
        }
        if (result.outcome === 'already_known' || !result.fact) {
          set({ error: ALREADY_SAVED_MESSAGE });
          return null;
        }
        if (result.outcome === 'kept_existing') {
          const keeper = get().entries.find((entry) => entry.id === result.fact?.superseded_by);
          set({ error: keptExistingMessage(keeper?.fact) });
          return null;
        }
        const entry = result.fact;
        const replaced = new Set(result.replacedIds);
        set((state) => {
          const q = state.searchQuery.trim().toLowerCase();
          const matchesSearch = q.length > 0 && entry.fact.toLowerCase().includes(q);
          const remaining = state.entries.filter((existing) => !replaced.has(existing.id));
          const remainingFiltered = state.filteredEntries.filter(
            (existing) => !replaced.has(existing.id),
          );
          return {
            entries: [entry, ...remaining],
            filteredEntries: matchesSearch ? [entry, ...remainingFiltered] : remainingFiltered,
          };
        });
      }
    } catch (err) {
      if (!isMemoryOperationScopeCurrent(operationScope)) return null;
      set({ error: ADD_FAILED_MESSAGE });
      return ADD_FAILED_MESSAGE;
    }
    return null;
  },

  updateMemory: async (id, rawFact) => {
    const fact = rawFact.trim();
    const operationScope = captureMemoryOperationScope();
    if (!operationScope) {
      set({ error: SIGN_IN_REQUIRED_MESSAGE });
      return SIGN_IN_REQUIRED_MESSAGE;
    }
    set({ error: null });
    const isCloud = operationScope.scope === 'cloud';

    if (isCloud) {
      const existing = useCloudMemoryStore.getState().entries.find((e) => e.id === id);
      if (!existing) {
        const missing = 'Memory entry not found in cloud store';
        set({ error: missing });
        return missing;
      }
    }

    const editedAt = Date.now();
    set((state) => ({
      entries: state.entries.map((e) => (e.id === id ? { ...e, fact, updated_at: editedAt } : e)),
      filteredEntries: state.filteredEntries.map((e) =>
        e.id === id ? { ...e, fact, updated_at: editedAt } : e,
      ),
    }));

    try {
      if (isCloud) {
        const existing = useCloudMemoryStore.getState().entries.find((e) => e.id === id);
        if (existing) {
          useCloudMemoryStore.getState().upsertCloudMemory({
            ...existing,
            content: fact,
            updatedAt: new Date().toISOString(),
          });
          markMemoryForSync(id);
        }
      } else {
        await updateMemoryFact(id, fact);
      }
    } catch (err) {
      if (!isMemoryOperationScopeCurrent(operationScope)) return null;
      await get().fetchMemories();
      if (!isMemoryOperationScopeCurrent(operationScope)) return null;
      set({ error: UPDATE_FAILED_MESSAGE });
      return UPDATE_FAILED_MESSAGE;
    }
    return null;
  },

  deleteMemory: async (id) => {
    const operationScope = captureMemoryOperationScope();
    if (!operationScope) {
      set({ error: 'Sign in to manage Cloud memories' });
      return;
    }
    set({ error: null });
    const prev = get().entries;
    const prevFiltered = get().filteredEntries;
    set((state) => ({
      entries: state.entries.filter((e) => e.id !== id),
      filteredEntries: state.filteredEntries.filter((e) => e.id !== id),
    }));
    try {
      const isCloud = operationScope.scope === 'cloud';
      if (isCloud) {
        const existing = useCloudMemoryStore.getState().entries.find((e) => e.id === id);
        if (existing) {
          useCloudMemoryStore.getState().upsertCloudMemory({
            ...existing,
            isDeleted: true,
            updatedAt: new Date().toISOString(),
          });
          markMemoryForSync(id);
        }
      } else {
        await deleteMemoryFact(id);
      }
    } catch (err) {
      if (!isMemoryOperationScopeCurrent(operationScope)) return;
      set({
        entries: prev,
        filteredEntries: prevFiltered,
        error: 'Could not delete this memory. Try again.',
      });
    }
  },

  resetMemories: async (workspaceScope = useCloudMemoryStore.getState().workspaceScope) => {
    const operationScope = captureMemoryOperationScope();
    if (!operationScope) {
      set({ error: 'Sign in to manage Cloud memories' });
      return false;
    }
    set({ error: null });
    let listCleared = true;
    try {
      if (operationScope.scope === 'cloud') {
        await api.delete('/api/memory', ...workspaceRequest(workspaceScope));
        const dirtyIds = new Set(useMemorySyncStateStore.getState().dirtyMemoryIds);
        const cloudMemory = useCloudMemoryStore.getState();
        const listedScope = cloudMemory.workspaceScope;
        listCleared = listedScope === null || listedScope === workspaceScope;
        const deletedEntries = listCleared
          ? cloudMemory.entries
          : cloudMemory.heldEntries
              .filter((held) => held.workspaceScope === workspaceScope)
              .map((held) => held.row);
        const now = new Date().toISOString();
        for (const entry of deletedEntries) {
          if (dirtyIds.has(entry.id)) {
            cloudMemory.upsertCloudMemory({ ...entry, isDeleted: true, updatedAt: now });
          } else {
            cloudMemory.hardDeleteCloudMemory(entry.id);
          }
        }
        void syncNow().catch(() => undefined);
      } else {
        await deleteAllMemoryFacts();
      }
      if (listCleared && isMemoryOperationScopeCurrent(operationScope)) {
        set({ entries: [], filteredEntries: [] });
      }
      return true;
    } catch {
      return false;
    }
  },

  togglePin: async (id) => {
    const operationScope = captureMemoryOperationScope();
    if (!operationScope) {
      set({ error: 'Sign in to manage Cloud memories' });
      return;
    }
    const current = get().entries.find((e) => e.id === id);
    if (!current) return;
    const pinned = !current.pinned;
    set((state) => ({
      entries: state.entries
        .map((e) => (e.id === id ? { ...e, pinned } : e))
        .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.created_at - a.created_at),
      filteredEntries: state.filteredEntries
        .map((e) => (e.id === id ? { ...e, pinned } : e))
        .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.created_at - a.created_at),
    }));
    try {
      const isCloud = operationScope.scope === 'cloud';
      if (isCloud) {
        const existing = useCloudMemoryStore.getState().entries.find((e) => e.id === id);
        if (existing) {
          useCloudMemoryStore.getState().upsertCloudMemory({
            ...existing,
            pinned,
            updatedAt: new Date().toISOString(),
          });
          markMemoryForSync(id);
        }
      } else {
        await togglePinMemoryFact(id, pinned);
      }
    } catch (err) {
      if (!isMemoryOperationScopeCurrent(operationScope)) return;
      await get().fetchMemories();
      if (!isMemoryOperationScopeCurrent(operationScope)) return;
      set({ error: 'Could not update this memory. Try again.' });
    }
  },

  setSearchQuery: (query) => {
    set({ searchQuery: query });
    if (!query.trim()) {
      set({ filteredEntries: [] });
      return;
    }
    const q = query.toLowerCase();
    set((state) => ({
      filteredEntries: state.entries.filter((e) => e.fact.toLowerCase().includes(q)),
    }));
  },

  bulkInsert: async (facts, sourceName, operation) => {
    assertMemoryImportOperationCurrent(operation);
    const operationScope = operation.scope;
    const candidates = facts
      .map((fact) => fact.trim())
      .filter((fact) => fact.length >= MIN_IMPORTED_FACT_CHARS);
    let inserted = 0;
    let skipped = facts.length - candidates.length;

    if (operationScope.scope === 'cloud') {
      for (let start = 0; start < candidates.length; start += MAX_IMPORT_ITEMS) {
        assertMemoryImportOperationCurrent(operation);
        const result = parseManagedMemoryImportCommitResponse(
          await api.post<unknown>(
            MEMORY_IMPORT_PATH,
            {
              mode: 'commit',
              items: candidates.slice(start, start + MAX_IMPORT_ITEMS),
              sourceName,
            },
            { accountEpoch: operationScope.account },
          ),
        );
        assertMemoryImportOperationCurrent(operation);
        if (!result) throw new Error('The memory import result could not be read.');
        inserted += result.insertedCount;
        skipped += result.skippedDuplicateCount + result.blockedCount + result.excludedCount;
      }
      assertMemoryImportOperationCurrent(operation);
      await syncNow().catch(() => undefined);
      assertMemoryImportOperationCurrent(operation);
      await get().fetchMemories();
      assertMemoryImportOperationCurrent(operation);
      return { inserted, skipped };
    }

    let known = await listMemoryFacts({ limit: 5_000 });
    for (const trimmed of candidates) {
      assertMemoryImportOperationCurrent(operation);
      try {
        const result = await writeLocalMemoryFact({ fact: trimmed, source: 'imported', known });
        assertMemoryImportOperationCurrent(operation);
        if (!result.fact) {
          skipped++;
          continue;
        }
        const written = result.fact;
        known = [
          ...known.filter((entry) => !result.replacedIds.includes(entry.id)),
          ...(result.outcome === 'inserted' ? [written] : []),
        ];
        inserted++;
      } catch {
        throw new Error(MEMORY_IMPORT_UNCERTAIN_MESSAGE);
      }
    }
    assertMemoryImportOperationCurrent(operation);
    await get().fetchMemories();
    assertMemoryImportOperationCurrent(operation);
    return { inserted, skipped };
  },

  clearError: () => set({ error: null }),

  resetVisibleState: () =>
    set({
      entries: [],
      filteredEntries: [],
      loading: false,
      error: null,
      searchQuery: '',
    }),
}));

const MEMORY_QUERY_STOPWORDS = new Set([
  'the',
  'a',
  'an',
  'is',
  'are',
  'was',
  'were',
  'do',
  'does',
  'did',
  'i',
  'you',
  'your',
  'my',
  'me',
  'in',
  'on',
  'of',
  'to',
  'for',
  'and',
  'or',
  'what',
  'which',
  'who',
  'whom',
  'this',
  'that',
  'these',
  'those',
  'be',
  'am',
  'it',
  'its',
  'with',
  'from',
  'at',
  'as',
  'but',
  'if',
  'so',
  'we',
  'they',
  'he',
  'she',
  'him',
  'her',
  'his',
  'their',
  'our',
  'can',
  'could',
  'would',
  'should',
  'will',
  'shall',
  'about',
  'between',
  'into',
  'than',
  'then',
  'there',
  'here',
  'how',
  'when',
  'where',
  'why',
  'based',
  'memory',
  'prefer',
]);

function memoryLexicalSimilarity(fact: string, query: string): number {
  const factKey = normalizeMemoryKey(fact);
  const queryKey = normalizeMemoryKey(query);
  if (!queryKey) return 0;
  if (factKey.includes(queryKey) || queryKey.includes(factKey)) return 1;
  const words = Array.from(
    new Set(
      queryKey
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length > 2 && !MEMORY_QUERY_STOPWORDS.has(word)),
    ),
  );
  if (words.length === 0) return 0;
  const matchingWords = words.filter((word) => factKey.includes(word)).length;
  return matchingWords / words.length;
}

export async function retrieveMemoryContext(query: string, k = 5): Promise<MemoryFact[]> {
  if (useChatAppModeStore.getState().appMode === 'cloud') {
    const queryKey = normalizeMemoryKey(query);
    const activeEntries = useCloudMemoryStore.getState().entries.filter((e) => !e.isDeleted);
    const toFact = (e: (typeof activeEntries)[number]): MemoryFact => ({
      id: e.id,
      fact: e.content,
      source_conversation_id: null,
      pinned: e.pinned,
      created_at: new Date(e.createdAt).getTime(),
    });

    if (queryKey) {
      const now = Date.now();
      const ranked = activeEntries
        .map((entry) => {
          const lexicalSimilarity = memoryLexicalSimilarity(entry.content, queryKey);
          const accessedAt = Date.parse(entry.updatedAt || entry.createdAt);
          const daysSinceAccess = Number.isFinite(accessedAt)
            ? Math.max(0, (now - accessedAt) / 86_400_000)
            : 30;
          return {
            entry,
            lexicalSimilarity,
            score: memoryRelevanceScore({
              lexicalSimilarity,
              importance: entry.pinned ? 10 : 5,
              daysSinceAccess,
            }),
          };
        })
        .filter(({ lexicalSimilarity }) => lexicalSimilarity > 0)
        .sort((left, right) => right.score - left.score);
      if (ranked.length > 0) return ranked.slice(0, k).map(({ entry }) => toFact(entry));
    }

    return activeEntries
      .filter((e) => e.pinned)
      .slice(0, k)
      .map(toFact);
  }

  const textResults = await searchMemoryByText(query, k);
  if (textResults.length > 0) return textResults;

  return listMemoryFacts({ pinned: true, limit: k });
}
