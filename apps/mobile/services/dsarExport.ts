import {
  cacheDirectory,
  deleteAsync,
  writeAsStringAsync,
  EncodingType,
} from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { MODEL_STORAGE_DIRS } from './modelStoragePaths';
import { TIMEOUTS } from '@/lib/constants';
import { purgeDsarTemporaryFiles, withDsarTemporaryFile } from './dsarTemporaryFile';
import Constants from 'expo-constants';
import { listConversations } from '@/storage/conversations';
import { getMessagesForConversation } from '@/storage/messages';
import { listMemoryFacts } from '@/storage/memory';
import { listCustomInstructions } from '@/storage/customInstructions';
import { getAllSettings } from '@/storage/settingsDb';
import { listInstalledModels } from '@/storage/installedModels';
import { CHINESE_HQ_PROVIDER_IDS, wrapTextExportWithMarker } from '@agiworkforce/compliance';
import { mmkvDisclosureLedger, mmkvConsentLedger } from '@/services/complianceLedger';
import type { Conversation, Message, MemoryFact, InstalledModel } from '@/storage/types';

export function buildMarkedTranscript(
  messages: Array<{
    role: string;
    content: string;
    provider: string | null;
    model: string | null;
    created_at: string;
  }>,
): string {
  const lines = messages.map((m) => {
    const ts = m.created_at.slice(0, 16).replace('T', ' ');
    const label = m.role === 'assistant' ? 'AGI' : m.role === 'user' ? 'You' : m.role.toUpperCase();
    return `[${ts}] ${label}: ${m.content}`;
  });
  const transcript = lines.join('\n\n');

  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  const provider = lastAssistant?.provider ?? 'unknown';
  const model = lastAssistant?.model ?? 'unknown';

  return wrapTextExportWithMarker({ text: transcript, provider, model });
}

const DSAR_SCHEMA_VERSION = 1;

export interface DsarMessage {
  id: string;
  role: string;
  content: string;
  mode: string;
  provider: string | null;
  model: string | null;
  tokens_in: number | null;
  tokens_out: number | null;
  duration_ms: number | null;
  created_at: string;
}

export interface DsarConversation {
  id: string;
  title: string;
  default_mode: string;
  default_provider: string | null;
  default_model: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  pinned: boolean;
  messages: DsarMessage[];
  marked_transcript: string;
}

export interface DsarLocalProject {
  id: string;
  name: string;
  description: string;
  instructions: string;
  created_at: string;
  updated_at: string;
  sources: Array<{
    id: string;
    name: string;
    mime_type: string;
    size_bytes: number;
    added_at: string;
  }>;
}

export interface DsarMobileSettings {
  app_mode: 'local' | 'cloud';
  selected_model: string;
  selected_provider: string;
  theme_mode: string;
  accent_color: string;
  font_preference: string;
  haptics_enabled: boolean;
  notifications_enabled: boolean;
  voice_enabled: boolean;
  reduce_sensitive_content: boolean;
  temporary_chat_enabled: boolean;
  personalization: {
    full_name: string;
    nickname: string;
    occupation: string;
    instructions: string;
    style: string;
    warmth: number;
    enthusiasm: number;
    headers_lists: number;
    emoji: number;
  };
  capabilities: Record<string, boolean>;
  chat_preferences: {
    mode: string;
    style: string;
    features: Record<string, boolean>;
  };
}

interface DsarMemoryFact {
  id: string;
  fact: string;
  source_conversation_id: string | null;
  pinned: boolean;
  created_at: string;
}

interface DsarInstalledModel {
  id: string;
  display_name: string;
  runtime: string;
  format: string;
  size_bytes: number | null;
  installed_at: string;
  last_used_at: string | null;
}

interface DsarComplianceLedger {
  disclosure: unknown;
  consents: Record<string, unknown>;
}

interface DsarExportPayload {
  _meta: {
    schema_version: number;
    exported_at: string;
    app_version: string | null;
    platform: 'ios' | 'android' | 'unknown';
    note: string;
  };
  conversations: DsarConversation[];
  memory_facts: DsarMemoryFact[];
  custom_instructions: Array<{
    id: string;
    name: string;
    content: string;
    active: boolean;
    created_at: string;
  }>;
  local_projects: DsarLocalProject[];
  settings: Record<string, string>;
  mobile_settings: DsarMobileSettings | null;
  local_artifacts: unknown[];
  installed_models_manifest: DsarInstalledModel[];
  compliance_ledger: DsarComplianceLedger;
}

export interface DsarSupplementalLocalData {
  assertAuthority?: () => void;
  conversations?: DsarConversation[];
  local_projects?: DsarLocalProject[];
  mobile_settings?: DsarMobileSettings | null;
  local_artifacts?: unknown[];
}

export interface WipeAllLocalDataOptions {
  afterPersistentWipe?: () => Promise<void> | void;
}

export interface DsarExportProgress {
  stage:
    | 'conversations'
    | 'memory'
    | 'instructions'
    | 'settings'
    | 'models'
    | 'compliance'
    | 'writing'
    | 'sharing';
  done: number;
  total: number;
}

export type DsarProgressCallback = (progress: DsarExportProgress) => void;

function tsToIso(ms: number): string {
  return new Date(ms).toISOString();
}

function getPlatform(): 'ios' | 'android' | 'unknown' {
  const p = Constants.platform;
  if (!p) return 'unknown';
  if (p.ios) return 'ios';
  if (p.android) return 'android';
  return 'unknown';
}

function getAppVersion(): string | null {
  return Constants.expoConfig?.version ?? null;
}

const EXPORT_PAGE_SIZE = 1_000;

async function collectAllPages<T extends { id: string }>(
  fetchPage: (offset: number, limit: number) => Promise<T[]>,
  assertActive: () => void,
): Promise<T[]> {
  const seen = new Set<string>();
  const all: T[] = [];
  for (let offset = 0; ; offset += EXPORT_PAGE_SIZE) {
    const page = await fetchPage(offset, EXPORT_PAGE_SIZE);
    assertActive();
    for (const item of page) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      all.push(item);
    }
    if (page.length < EXPORT_PAGE_SIZE) return all;
  }
}

async function collectConversations(assertActive: () => void): Promise<DsarConversation[]> {
  const convs = await collectAllPages(
    (offset, limit) => listConversations({ limit, offset }),
    assertActive,
  );
  const allArchived = await collectAllPages(
    (offset, limit) => listConversations({ archived: true, limit, offset }),
    assertActive,
  );
  const all: Conversation[] = [...convs, ...allArchived];

  const result: DsarConversation[] = [];
  for (const conv of all) {
    const msgs = await collectAllPages(
      (offset, limit) => getMessagesForConversation(conv.id, { limit, offset }),
      assertActive,
    );
    const dsarMessages: DsarMessage[] = msgs.map((m: Message): DsarMessage => ({
      id: m.id,
      role: m.role,
      content: m.content,
      mode: m.mode,
      provider: m.provider,
      model: m.model,
      tokens_in: m.tokens_in,
      tokens_out: m.tokens_out,
      duration_ms: m.duration_ms,
      created_at: tsToIso(m.created_at),
    }));

    const marked_transcript = buildMarkedTranscript(dsarMessages);

    result.push({
      id: conv.id,
      title: conv.title,
      default_mode: conv.default_mode,
      default_provider: conv.default_provider,
      default_model: conv.default_model,
      created_at: tsToIso(conv.created_at),
      updated_at: tsToIso(conv.updated_at),
      archived_at: conv.archived_at ? tsToIso(conv.archived_at) : null,
      pinned: conv.pinned,
      messages: dsarMessages,
      marked_transcript,
    });
  }

  return result;
}

async function collectMemoryFacts(assertActive: () => void): Promise<DsarMemoryFact[]> {
  const facts = await collectAllPages(
    (offset, limit) => listMemoryFacts({ limit, offset, includeReplaced: true }),
    assertActive,
  );
  return facts.map((f: MemoryFact): DsarMemoryFact => ({
    id: f.id,
    fact: f.fact,
    source_conversation_id: f.source_conversation_id,
    pinned: f.pinned,
    created_at: tsToIso(f.created_at),
  }));
}

async function collectInstalledModels(): Promise<DsarInstalledModel[]> {
  const models = await listInstalledModels();
  return models.map((m: InstalledModel): DsarInstalledModel => ({
    id: m.id,
    display_name: m.display_name,
    runtime: m.runtime,
    format: m.format,
    size_bytes: m.size_bytes,
    installed_at: tsToIso(m.installed_at),
    last_used_at: m.last_used_at ? tsToIso(m.last_used_at) : null,
  }));
}

function collectComplianceLedger(): DsarComplianceLedger {
  const disclosure = mmkvDisclosureLedger.read();

  const consents: Record<string, unknown> = {};
  for (const providerId of CHINESE_HQ_PROVIDER_IDS) {
    const consent = mmkvConsentLedger.getNamedProviderConsent(providerId);
    consents[providerId] = consent ?? null;
  }

  return {
    disclosure: disclosure ?? null,
    consents,
  };
}

const EXPORT_DIR = `${cacheDirectory}dsar_exports/`;

function mergeSupplementalConversations(
  conversations: DsarConversation[],
  supplemental: DsarConversation[] | undefined,
): DsarConversation[] {
  if (!supplemental || supplemental.length === 0) return conversations;
  const seen = new Set(conversations.map((conversation) => conversation.id));
  const novel = supplemental.filter((conversation) => !seen.has(conversation.id));
  return [...conversations, ...novel];
}

export async function exportAllUserData(
  onProgress?: DsarProgressCallback,
  supplemental: DsarSupplementalLocalData = {},
  assertCallerActive: () => void = () => {},
): Promise<void> {
  const assertActive = () => {
    assertCallerActive();
    supplemental.assertAuthority?.();
  };
  assertActive();
  const notify = (stage: DsarExportProgress['stage'], done: number, total: number) => {
    assertActive();
    onProgress?.({ stage, done, total });
  };

  notify('conversations', 0, 1);
  const conversations = mergeSupplementalConversations(
    await collectConversations(assertActive),
    supplemental.conversations,
  );
  notify('conversations', 1, 1);

  notify('memory', 0, 1);
  const memory_facts = await collectMemoryFacts(assertActive);
  notify('memory', 1, 1);

  notify('instructions', 0, 1);
  const custom_instructions = await listCustomInstructions(false);
  notify('instructions', 1, 1);

  notify('settings', 0, 1);
  const settings = await getAllSettings();
  const local_projects = supplemental.local_projects ?? [];
  const mobile_settings = supplemental.mobile_settings ?? null;
  const local_artifacts = supplemental.local_artifacts ?? [];
  notify('settings', 1, 1);

  notify('models', 0, 1);
  const installed_models_manifest = await collectInstalledModels();
  notify('models', 1, 1);

  notify('compliance', 0, 1);
  const compliance_ledger = collectComplianceLedger();
  notify('compliance', 1, 1);

  const payload: DsarExportPayload = {
    _meta: {
      schema_version: DSAR_SCHEMA_VERSION,
      exported_at: new Date().toISOString(),
      app_version: getAppVersion(),
      platform: getPlatform(),
      note: 'Device-side AGI data export per GDPR Article 20 / DPDP Act 2023. AI-generated messages may include machine-readable EU AI Act Article 50(2) provenance markers.',
    },
    conversations,
    memory_facts,
    custom_instructions: custom_instructions.map((ci) => ({
      id: ci.id,
      name: ci.name,
      content: ci.content,
      active: ci.active,
      created_at: tsToIso(ci.created_at),
    })),
    local_projects,
    settings,
    mobile_settings,
    local_artifacts,
    installed_models_manifest,
    compliance_ledger,
  };

  await withDsarTemporaryFile('agi_data_export.json', assertActive, async (uri) => {
    notify('writing', 0, 1);
    await writeAsStringAsync(uri, JSON.stringify(payload, null, 2), {
      encoding: EncodingType.UTF8,
    });
    notify('writing', 1, 1);
    notify('sharing', 0, 1);
    const canShare = await Sharing.isAvailableAsync();
    assertActive();
    if (!canShare) throw new Error('Sharing is not available on this device.');
    await Sharing.shareAsync(uri, {
      mimeType: 'application/json',
      dialogTitle: 'Save your AGI data export',
      UTI: 'public.json',
    });
  });
}

export async function wipeAllLocalData(options: WipeAllLocalDataOptions = {}): Promise<void> {
  const { withdrawSharingWithProviders } =
    await import('@/src/features/settings/cloud-privacy/CloudProviderSharingGroup');
  await withdrawSharingWithProviders('this-device');
  const { useAuthStore } = await import('@/src/features/auth/store');
  const { DeviceAccountError } = await import('@/src/features/accounts/deviceAccounts');
  // A session the server never heard about ending does not keep this device from being erased.
  await useAuthStore
    .getState()
    .signOutAllAccounts()
    .catch((error: unknown) => {
      if (!(error instanceof DeviceAccountError)) throw error;
      console.warn('[wipe] a session could not be ended on the server:', error);
    });
  // Without a server, or before the identity SDK has loaded, the sign-in is still stored here.
  const { forgetStoredSignIn } = await import('@/src/features/auth/services/storedSignIn');
  await forgetStoredSignIn();
  // The sign-out release is best effort, and the wipe below erases the record
  // of a release still owed and gives the phone a new device id, so nothing
  // would retry it. Retiring the phone's push token needs no server: whatever
  // registration the server still holds stops reaching this phone.
  // The native call has its own way of never settling, so it gets the
  // sign-out cleanup deadline: Erase must not hang on it.
  let retireDeadline: ReturnType<typeof setTimeout> | undefined;
  try {
    const { stopPushDeliveryToThisDevice } = await import('@/services/notifications');
    await Promise.race([
      stopPushDeliveryToThisDevice(),
      new Promise<never>((_, reject) => {
        retireDeadline = setTimeout(
          () => reject(new Error('Retiring the push token timed out')),
          TIMEOUTS.SIGN_OUT_CLEANUP,
        );
      }),
    ]);
  } catch (error) {
    console.warn('[wipe] could not retire this phone push token:', error);
  } finally {
    if (retireDeadline) clearTimeout(retireDeadline);
  }
  // Sign-out starts this removal without waiting; a wipe that fails below must not leave an export.
  await purgeDsarTemporaryFiles();

  const { closeDb, deleteSetAsideDatabases, getDb } = await import('@/storage/db');

  const db = await getDb();

  await db.withTransactionAsync(async () => {
    await db.execAsync('DELETE FROM telemetry_queue;');
    await db.execAsync('DELETE FROM memory_facts;');
    await db.execAsync('DELETE FROM custom_instructions;');
    await db.execAsync('DELETE FROM installed_models;');
    try {
      await db.execAsync('DELETE FROM provider_keys;');
    } catch {
      // Older private builds had this table. Current Mobile builds do not create it.
    }
    await db.execAsync('DELETE FROM settings;');
    await db.execAsync('DELETE FROM conversations;');
    await db.execAsync('DELETE FROM memory_vectors;');
  });

  await closeDb();
  await deleteSetAsideDatabases();

  const { deleteSetAsideStores, storage } = await import('@/lib/mmkv');
  storage.clearAll();
  await deleteSetAsideStores();

  await options.afterPersistentWipe?.();

  for (const directory of MODEL_STORAGE_DIRS) {
    await deleteAsync(directory, { idempotent: true });
  }

  await deleteAsync(EXPORT_DIR, { idempotent: true });

  const { removeAllLocalChatAttachments } = await import('@/services/localChatAttachments');
  await removeAllLocalChatAttachments();

  const { EXPORTS_DIR, removeViewerFileCopies } = await import('@/services/fileCreation');
  await deleteAsync(EXPORTS_DIR, { idempotent: true });
  await removeViewerFileCopies();
}
