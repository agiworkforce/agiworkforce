export {
  Sidebar,
  SidebarPageRow,
  SidebarRow,
  SidebarUsage,
  MOBILE_NAV_DRAWER_WIDTH,
  newChatShortcutLabel,
  openSearchAriaKeyShortcuts,
  openSearchShortcutLabel,
  type SidebarProps,
} from './Sidebar';
export {
  FoldedListRow,
  SidebarTopRow,
  type FoldedListRowProps,
  type SidebarTopRowProps,
} from './SidebarHead';
export { NEW_CHAT_SHORTCUT, OPEN_SEARCH_SHORTCUT, TOGGLE_SIDEBAR_SHORTCUT } from './searchShortcut';
export type { SidebarSectionId } from './section-order';
export { SIDEBAR_EXPANDED_WIDTH, SIDEBAR_WINDOW_MIN_WIDTH } from './width';
export { SurfaceSwitch, type ProductSurface, type SurfaceSwitchProps } from './SurfaceSwitch';
export { endAnsweredRename, endRename } from './rename-draft';
export { SessionItem, type SessionItemProps, type SessionItemHandlers } from './SessionItem';
export { Menu, MenuItem, MenuSeparator, type MenuProps, type MenuItemProps } from './Menu';
export {
  isBehindModalLayer,
  isInlineEditActive,
  isMenuPanelOpen,
  isTransientSidebarLayerOpen,
  keepOpenForMenuEscape,
  INLINE_EDIT_ATTRIBUTE,
  MENU_PANEL_ATTRIBUTE,
} from './escape-guard';
export { adjacentSidebarSessionId, sidebarSessionOrder } from './order';
export {
  PROJECT_ICON_REGISTRY,
  DEFAULT_PROJECT_ICON_ID,
  resolveProjectIcon,
  hasKnownProjectIcon,
  PROJECT_ACCENT_REGISTRY,
  DEFAULT_PROJECT_ACCENT_ID,
  resolveProjectAccentHex,
  nearestProjectAccentId,
  type ProjectIconEntry,
  type ProjectAccentEntry,
} from './project-icons';
export type {
  SidebarSession,
  SidebarProject,
  SidebarMode,
  SidebarNavItem,
  SidebarIconComponent,
} from './types';
