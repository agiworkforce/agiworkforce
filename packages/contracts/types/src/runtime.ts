/**
 * Shared Runtime Activity and Approval Contracts
 *
 * Platform-agnostic interfaces for tracking tool execution activity and
 * user approval requests across all surfaces.
 *
 * Desktop is the source of truth for runtime activity (tools execute there).
 * Other surfaces (web dashboard, mobile, VS Code) consume these shapes
 * via sync or real-time channels for monitoring and approval.
 *
 * @module runtime
 * @packageDocumentation
 */

import type { WorkLifecycleStatus } from './lifecycle-status';

export const AGI_WORK_MODE = 'agiwork' as const;
export const CLOUD_WORK_MODES = ['chat', AGI_WORK_MODE] as const;

export type CloudWorkMode = (typeof CLOUD_WORK_MODES)[number];

export function isCloudWorkMode(value: unknown): value is CloudWorkMode {
  return typeof value === 'string' && (CLOUD_WORK_MODES as readonly string[]).includes(value);
}

/**
 * Request-only: the server decides chat or Work for the turn and stores the
 * decision, so this value never appears on a run, a conversation or a message.
 */
export const CLOUD_WORK_MODE_AUTO = 'auto' as const;
export const CLOUD_WORK_MODE_REQUESTS = [...CLOUD_WORK_MODES, CLOUD_WORK_MODE_AUTO] as const;

export type CloudWorkModeRequest = (typeof CLOUD_WORK_MODE_REQUESTS)[number];

export type RuntimeActivityType = 'tool_call' | 'agent_action' | 'system_event' | 'mcp_request';

export type RuntimeActivityStatus = WorkLifecycleStatus;

export interface RuntimeActivity {
  id: string;

  type: RuntimeActivityType;

  status: RuntimeActivityStatus;

  toolName?: string;

  displayName?: string;

  args?: Record<string, unknown>;

  result?: string;

  startedAt: string;

  completedAt?: string;

  durationMs?: number;

  error?: string;

  conversationId?: string;

  agentSessionId?: string;
}

export type RoutingTaskType =
  | 'coding'
  | 'reasoning'
  | 'general'
  | 'agentic'
  | 'multimodal'
  | 'research'
  | 'computer-use'
  | 'image_generation'
  | 'creative_writing'
  | 'long_context'
  | 'simple_chat';

export interface RoutingDecision {
  routedModelId: string;
  taskType: RoutingTaskType;
  reason: string;
  wasRouted: boolean;
  timestamp: number;
}

export type BrowserAgentStatus = 'idle' | 'planning' | 'executing' | 'done' | 'error';

export interface BrowserActivityState {
  currentPageUrl: string | null;
  currentPageTitle: string | null;
  lastAction: string | null;
  agentStatus: BrowserAgentStatus;
  hasError: boolean;
  lastError: string | null;
  lastTaskActionsPerformed: number;
  extensionConnected: boolean;
}

export interface BrowserActivityEventDetail {
  active: boolean;
  url: string;
  title?: string | null;
  status?: BrowserAgentStatus;
  lastAction?: string | null;
  extensionConnected?: boolean;
  hasError?: boolean;
}

export type ApprovalStatus = 'pending' | 'approved' | 'denied' | 'expired';

export interface ApprovalRequest {
  id: string;

  toolName: string;

  displayName?: string;

  params: Record<string, unknown>;

  status: ApprovalStatus;

  riskTier?: 'low' | 'medium' | 'high' | 'critical';

  reason?: string;

  requestedAt: string;

  respondedAt?: string;

  respondedFrom?: string;

  conversationId?: string;
}
