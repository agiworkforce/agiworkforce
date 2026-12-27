import type { ReactNode } from 'react';

export interface SidebarSession {
  id: string;
  title: string;
  updatedAt: Date | string;
  lastMessage?: string;
  preview?: string;
  pinned?: boolean;
  starred?: boolean;
  archived?: boolean;
  projectId?: string;
  incognito?: boolean;
  messageCount?: number;
  /** The longest name the host can save for this row. */
  titleMaxLength?: number;
  /**
   * Set while this conversation has a turn in flight, so the recents list can
   * say so (shell-04 / agentic-modes-gap-03). Undefined means "nothing known",
   * not "idle", a host that cannot observe run state simply omits it rather
   * than asserting a conversation is idle when it may not be.
   */
  runState?: 'running' | 'failed';
  /** The chat ran a task. The row looks the same and says so in its accessible name. */
  agiWork?: boolean;
  /** Marked unread from the row menu; renders the title with more weight. */
  unread?: boolean;
  needsYou?: boolean;
}

export interface SidebarProject {
  id: string;
  name: string;
  color?: string;
  accentColor?: string;
  iconEmoji?: string;
  description?: string;
  conversationCount?: number;
  pinned?: boolean;
  /** The caller's role; the row offers only what it allows. Left out, the caller owns the project. */
  access?: 'owner' | 'editor' | 'viewer';
}

export type SidebarMode = 'local' | 'cloud';

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: SidebarIconComponent;
  /** The page the row leads to. With it the row is a link, and `onClick` answers a plain press. */
  href?: string;
  onClick: () => void;
  isActive?: boolean;
  badge?: string | number;
  /**
   * A state after the label in one word, as an agent's Working or Needs input.
   */
  indicator?: SidebarNavIndicator;
  group?: 'more';
}

export interface SidebarNavIndicator {
  label: string;
  tone: 'info' | 'attention' | 'muted';
}

export type SidebarIconComponent = (props: {
  className?: string;
  'aria-hidden'?: boolean | 'true' | 'false';
}) => ReactNode;
