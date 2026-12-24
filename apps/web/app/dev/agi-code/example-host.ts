import {
  DEVELOPER_RUNTIME_CAPABILITIES,
  runtimeFailure,
  runtimeSuccess,
  type DesktopRuntimeResponse,
  type DeveloperActiveTurn,
  type DeveloperHostModel,
  type DeveloperRuntimeModels,
  type DeveloperRuntimeStatus,
  type DeveloperSessionGroup,
  type DeveloperSessionTranscript,
  type HostBridge,
  type LocalDeveloperSession,
} from '@agiworkforce/local-runtime-contract';
import { getSelectableModels } from '@agiworkforce/types';

const ROOT_ID = 'example-root';
const THREAD_ID = 'example-thread';
const TURN_ID = 'example-turn';
const STARTED_AT = '2026-12-24T10:00:00Z';
const UPDATED_AT = '2026-12-24T10:06:00Z';

export type ExampleTurn = 'idle' | 'running' | 'question' | 'approval';

function modelsOf(provider: string, count: number): string[] {
  return getSelectableModels()
    .filter((model) => model.provider === provider)
    .slice(0, count)
    .map((model) => model.id);
}

function reachable(
  provider: string,
  count: number,
  trustMode: DeveloperHostModel['trustMode'],
): DeveloperHostModel[] {
  return modelsOf(provider, count).map((id) => ({
    id,
    provider,
    trustMode,
    reachable: true,
    unreachable: null,
  }));
}

const NEEDS_SIGN_IN: DeveloperHostModel[] = modelsOf('deepseek', 2).map((id) => ({
  id,
  provider: 'deepseek',
  trustMode: 'byok',
  reachable: false,
  unreachable: {
    code: 'provider_auth_missing',
    action: 'sign_in_provider',
    provider: 'deepseek',
  },
}));

export const EXAMPLE_RUNTIME: DeveloperRuntimeModels = {
  models: [{ id: 'example-model:27b', provider: 'ollama', local: true }],
  hostModels: [
    ...reachable('openai', 3, 'managed'),
    ...reachable('anthropic', 4, 'managed'),
    ...reachable('google', 2, 'byok'),
    {
      id: 'example-model:27b',
      provider: 'ollama',
      trustMode: 'local',
      reachable: true,
      unreachable: null,
    },
    ...NEEDS_SIGN_IN,
  ],
  defaultModelId: null,
  defaultAgentMode: 'ask',
  defaultReasoningEffort: 'medium',
  managedSignedIn: true,
  features: { maxTurns: false, memory: true },
};

export const EXAMPLE_SESSION: LocalDeveloperSession = {
  id: THREAD_ID,
  rootId: ROOT_ID,
  title: 'Retry failed webhooks',
  cwd: 'orders-api',
  model: null,
  provider: null,
  trustMode: 'managed',
  status: 'idle',
  createdAt: STARTED_AT,
  updatedAt: UPDATED_AT,
  origin: 'desktop',
};

export const EXAMPLE_GROUP: DeveloperSessionGroup = {
  rootId: ROOT_ID,
  name: 'orders-api',
  path: 'orders-api',
  branch: 'fix/webhook-retries',
  sessions: [EXAMPLE_SESSION],
};

const STATUS: DeveloperRuntimeStatus = {
  available: true,
  name: 'agi',
  version: null,
  path: null,
  hint: null,
  accountSyncError: null,
  capabilities: [...DEVELOPER_RUNTIME_CAPABILITIES],
};

function activeTurn(turn: ExampleTurn): DeveloperActiveTurn | null {
  if (turn === 'idle') return null;
  return {
    turnId: TURN_ID,
    partialResponse:
      'Deliveries are sent from one place, so I am adding the retries there and the waits in a small file of their own.',
    approvals:
      turn === 'approval'
        ? [
            {
              requestId: 'example-approval',
              kind: 'Exec',
              summary: 'Push this branch to GitHub',
              detail: '',
              command: 'git push --set-upstream origin fix/webhook-retries',
              riskLevel: 'medium',
              reversible: true,
              proposedCommandPrefix: ['git', 'push'],
              askReason: 'permission_mode',
              agentMode: 'ask',
              sessionAllowSaved: true,
            },
          ]
        : [],
    questions:
      turn === 'question'
        ? [
            {
              requestId: 'example-question',
              question: 'What should happen after the fifth failed try?',
              questions: [
                {
                  id: 'after-fifth',
                  header: 'Failed deliveries',
                  question: 'What should happen after the fifth failed try?',
                  multiSelect: false,
                  options: [
                    {
                      label: 'Keep it and mark it as failed',
                      description: 'You can send it again from the delivery log.',
                    },
                    {
                      label: 'Move it to a separate list',
                      description: 'Someone has to look at the list and clear it.',
                    },
                    {
                      label: 'Delete it',
                      description: 'The delivery and its data cannot be recovered.',
                    },
                  ],
                },
              ],
            },
          ]
        : [],
  };
}

function transcript(turn: ExampleTurn): DeveloperSessionTranscript {
  return {
    session: { ...EXAMPLE_SESSION, status: turn === 'idle' ? 'idle' : 'running' },
    truncated: false,
    activeTurn: activeTurn(turn),
    messages: [
      {
        role: 'user',
        turnId: TURN_ID,
        text: 'Webhook deliveries that fail are dropped. Retry them with a longer wait each time, and stop after five tries.',
      },
      ...(turn === 'idle'
        ? [
            {
              role: 'assistant' as const,
              turnId: TURN_ID,
              text: 'Failed deliveries are now retried up to five times, with a longer wait before each one.\n\n- **Wait.** 2, 4, 8 and 16 seconds, set in `backoff.ts`.\n- **Stop.** After the fifth try, `deliver.ts` marks the delivery as failed.\n- **No duplicates.** Every retry carries the same delivery ID.',
            },
          ]
        : []),
    ],
  };
}

export function exampleHost(turn: ExampleTurn): HostBridge {
  const answers: Record<string, () => unknown> = {
    developer_runtime_status: () => STATUS,
    developer_model_list: () => EXAMPLE_RUNTIME,
    developer_session_list: () => ({ groups: [EXAMPLE_GROUP] }),
    developer_session_read: () => transcript(turn),
    developer_session_changes: () => null,
    developer_branches_list: () => ({
      current: 'main',
      branches: ['main', 'fix/webhook-retries'],
      remoteUrl: null,
      baseBranch: null,
    }),
    developer_turn_start: () => ({ turnId: TURN_ID }),
    developer_turn_steer: () => ({ turnId: TURN_ID }),
    developer_turn_interrupt: () => true,
    developer_approval_answer: () => true,
    developer_user_input_answer: () => true,
  };
  return {
    platform: 'electron-darwin',
    shell: 'electron',
    appVersion: '0.0.0',
    invokeRuntime: async <T>(command: string): Promise<DesktopRuntimeResponse<T>> => {
      const answer = answers[command];
      return answer
        ? runtimeSuccess(answer() as T)
        : runtimeFailure('unsupported-platform', 'The example host does not answer this.');
    },
    onDeepLink: () => () => undefined,
    onVoiceHotkey: () => () => undefined,
    onRuntimeEvent: () => () => undefined,
    onHostCommand: () => () => undefined,
    openExternal: async () => undefined,
    notify: async () => undefined,
  } satisfies Partial<HostBridge> as unknown as HostBridge;
}
