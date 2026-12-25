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
  runState?: 'running';
  /**
   * The row is an Work task rather than an ordinary chat. Both leaders mark
   * this inline in the one shared list (ChatGPT a text badge, Claude a filled
   * dot) instead of filing tasks somewhere else.
   */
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

export type SidebarTemporalGroup =
  'today' | 'yesterday' | 'thisWeek' | 'last7Days' | 'last30Days' | 'older';

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: SidebarIconComponent;
  onClick: () => void;
  isActive?: boolean;
  badge?: string | number;
  /**
   * A status dot after the label, as an agent's Working or Needs input. The
   * label is read out with it, so the dot never carries meaning by colour alone.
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
