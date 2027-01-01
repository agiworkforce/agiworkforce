import type { ComponentType, ReactNode } from 'react';

export type DirectorySectionKey = 'skills' | 'connectors' | 'plugins';

export type DirectoryBadgeKind =
  'first-party' | 'official' | 'verified' | 'community' | 'custom' | 'update' | 'unreviewed';

export type DirectorySortKey = 'popular' | 'updated' | 'name';

export type DirectoryConnectableMode =
  'connect' | 'api-key-form' | 'desktop-and-cli' | 'needs-setup' | 'unavailable' | 'coming-soon';

export interface DirectoryLockNotice {
  label: string;
  message: string;
}

export interface DirectoryToggle {
  id: string;
  label: string;
}

export interface DirectoryQuery {
  search: string;
  sourceId: string | null;
  selection: DirectoryFilterSelection;
  sort: DirectorySortKey;
  toggles: Readonly<Record<string, boolean>>;
}

export interface DirectoryFilterOption {
  value: string;
  label: string;
}

export interface DirectoryFilterGroup {
  id: string;
  label: string;
  options: DirectoryFilterOption[];
  exclusive?: boolean;
  /**
   * Renders as a chip row above the list rather than inside the Filter by
   * menu, for the one facet a reader is expected to switch constantly.
   */
  chips?: boolean;
  /** Reads as selected while the group has no selection of its own. */
  defaultValue?: string;
}

export type DirectoryFilterSelection = Readonly<Record<string, readonly string[]>>;

export interface DirectorySourceChip {
  id: string;
  label: string;
  heading?: string;
  removable?: boolean;
  /** A source the server can re-fetch. False for one the account supplied. */
  refreshable?: boolean;
  /** The plugins that leave the directory when this source is removed. */
  pluginNames?: readonly string[];
}

export interface DirectoryEntry {
  id: string;
  name: string;
  /** The account's own, so it can be removed for good. */
  deletable?: boolean;
  slashName?: boolean;
  publisher?: string;
  description: string;
  /**
   * Words search matches that the card does not show, such as the full text the
   * short description was taken from. Never rendered.
   */
  searchText?: string;
  brandId?: string;
  iconUrl?: string | null;
  monogram?: string;
  badges?: readonly DirectoryBadgeKind[];
  isNew?: boolean;
  installed?: boolean;
  popular?: boolean;
  /** Measured installs; set only when at least one account installed it. */
  installs?: number;
  /** Measured popularity position, 1 for the most connected. */
  popularRank?: number;
  sourceId?: string;
  groupId?: string;
  updatedAt?: string;
  facets?: Readonly<Record<string, readonly string[]>>;
  installable?: boolean;
  editable?: boolean;
  connectableMode?: DirectoryConnectableMode;
  /** The account started connecting this entry and never finished. */
  setupPending?: boolean;
  statusLabel?: string;
  installNotice?: string;
  mutating?: boolean;
  error?: string;
}

export interface DirectoryGroup {
  id: string;
  heading: string;
}

export type DirectoryManageColumn = 'name' | 'author' | 'skills' | 'updated';

export interface DirectoryManageRow {
  id: string;
  name: string;
  slashName?: boolean;
  author?: string;
  skillCount?: number;
  updatedAt?: string;
  groupId?: string;
  /** Present only when the row carries its own on/off switch. */
  enabled?: boolean;
}

export interface DirectoryManageAction {
  id: string;
  label: string;
  description?: string;
  icon?: ComponentType<{ className?: string }>;
  onSelect: () => void;
}

export interface DirectoryManageSection {
  rows: readonly DirectoryManageRow[];
  groups?: readonly DirectoryGroup[];
  loading?: boolean;
  error?: string | null;
  actions?: readonly DirectoryManageAction[];
  retry?: () => Promise<void> | void;
}

export interface DirectorySection {
  entries: readonly DirectoryEntry[];
  manage?: DirectoryManageSection;
  groups?: readonly DirectoryGroup[];
  installable?: boolean;
  loading?: boolean;
  error?: string | null;
  notice?: string | null;
  createLabel?: string;
  sources?: readonly DirectorySourceChip[];
  sourcesHeading?: string;
  filterGroups?: readonly DirectoryFilterGroup[];
  sortOptions?: readonly DirectorySortKey[];
  retry?: () => Promise<void> | void;
  noticeRetry?: () => Promise<void> | void;
  remote?: boolean;
  total?: number;
  hasMore?: boolean;
  loadingMore?: boolean;
  countLabel?: string;
  /** Overrides the section's default empty copy, for a filtered view whose
   *  emptiness means something other than "nothing matched the search". */
  emptyCopy?: string;
  emptyHint?: string;
  catalogHeading?: string;
  toggles?: readonly DirectoryToggle[];
  toggleDefaults?: Readonly<Record<string, boolean>>;
  /** The whole section is not open yet: shown above a read-only catalog. */
  locked?: DirectoryLockNotice;
}

export interface DirectoryDetailFile {
  path: string;
  content?: string;
  previewable?: boolean;
  downloadHref?: string;
}

export interface DirectorySkillDetail {
  kind: 'skill';
  id: string;
  name: string;
  publisher?: string;
  description: string;
  license?: string;
  provenance?: string;
  addedAt?: string;
  version?: string;
  requiredTools?: readonly string[];
  requiredConnectors?: readonly DirectoryPluginConnectorSetting[];
  files: readonly DirectoryDetailFile[];
  readFile?: (path: string) => Promise<string>;
  editable?: boolean;
  installed?: boolean;
  href?: string;
}

export interface DirectoryConnectorDetail {
  kind: 'connector';
  id: string;
  name: string;
  summary: string;
  description?: string;
  badge?: DirectoryBadgeKind;
  brandId?: string;
  iconUrl?: string | null;
  monogram?: string;
  tools?: readonly string[];
  categories?: readonly string[];
  permissions?: readonly string[];
  publisher?: string;
  publisherUrl?: string | null;
  authorName?: string | null;
  authorUrl?: string | null;
  connectorUrl?: string | null;
  documentationUrl?: string | null;
  websiteUrl?: string | null;
  supportUrl?: string | null;
  privacyPolicyUrl?: string | null;
  repositoryUrl?: string | null;
  signInRequired?: boolean;
  addedAt?: string;
  listingNote?: string;
  related?: readonly DirectoryEntry[];
  termsHref?: string;
  connected?: boolean;
  /** An authorization was started for this connector and never finished. */
  authorizationPending?: boolean;
  needsReauthorization?: boolean;
  /** Names the actual connection path when it is not a plain Connect. */
  connectLabel?: string;
  /** Installed plugins that declare this connector in their requirements. */
  requiredByPlugins?: readonly string[];
  connectable?: boolean;
  connectableMode?: DirectoryConnectableMode;
  setupNotice?: string;
  desktopHref?: string;
}

export interface DirectoryPluginMcpServer {
  name: string;
  transport: string;
}

export interface DirectoryPluginComponents {
  skills: readonly string[];
  commands: number;
  commandNames?: readonly string[];
  agents: number;
  agentNames?: readonly string[];
  hooks: boolean;
  mcpServers: readonly DirectoryPluginMcpServer[];
  lspServers: readonly string[];
}

export interface DirectoryPluginSkillSetting {
  name: string;
  enabled: boolean;
  description?: string;
}

export type DirectoryConnectorStatus = 'connected' | 'not-connected' | 'not-added';

export interface DirectoryPluginConnectorSetting {
  id: string;
  name: string;
  connected: boolean;
  /** Absent when the account's state for this connector cannot be read. */
  status?: DirectoryConnectorStatus;
  /** A server the plugin ships itself, added as a connector only by installing it. */
  bundled?: boolean;
  /** This connector cannot be connected here (not released, or not set up in this deployment): the row reads this label and offers no action. */
  lockedLabel?: string;
}

export interface DirectoryPluginSettings {
  pluginId: string;
  skills: readonly DirectoryPluginSkillSetting[];
  connectors: readonly DirectoryPluginConnectorSetting[];
  repairs?: readonly DirectoryPluginRepair[];
  loading: boolean;
  saving: boolean;
  error: string | null;
}

export type DirectoryPluginScanVerdict = 'pass' | 'review' | 'block';

export interface DirectoryPluginScan {
  verdict: DirectoryPluginScanVerdict;
  findings: readonly string[];
  scannedAt: string;
}

export interface DirectoryPluginVersionOption {
  version: string;
  publishedAt: string | null;
  changelog: string;
  newPermissions: readonly string[];
  addedSkills: readonly string[];
  removedSkills: readonly string[];
}

export interface DirectoryPluginVersions {
  installed: string;
  latest: string | null;
  options: readonly DirectoryPluginVersionOption[];
}

export interface DirectoryPluginRepair {
  id: string;
  label: string;
  actionLabel: string;
  run: () => Promise<void> | void;
}

export interface DirectoryPluginPublisher {
  id: string;
  name: string;
  kindLabel?: string;
  url?: string | null;
}

export interface DirectoryPluginDetail {
  kind: 'plugin';
  id: string;
  name: string;
  deletable?: boolean;
  publisher?: string;
  publisherProfile?: DirectoryPluginPublisher;
  description: string;
  verified?: boolean;
  community?: boolean;
  category?: string;
  permissions?: readonly string[];
  scan?: DirectoryPluginScan | null;
  versions?: DirectoryPluginVersions;
  editable?: boolean;
  customizable?: boolean;
  version?: string;
  enabled?: boolean;
  examplePrompts: readonly string[];
  components?: DirectoryPluginComponents;
  installCommand?: string | null;
  runtimeNote?: string | null;
  homepageUrl?: string | null;
  repositoryUrl?: string | null;
  marketplaceName?: string | null;
  marketplaceUrl?: string | null;
  sourceLabel?: string;
  sourceUrl?: string | null;
  updatedAt?: string;
  worksWith?: readonly string[];
  installed?: boolean;
  installable?: boolean;
  removable?: boolean;
  locked?: boolean;
  managedNote?: string;
  submittable?: boolean;
  submission?: DirectoryPluginSubmission;
  availabilityNote?: string;
  /** Why the MCP servers this plugin bundles will not be added as connectors. */
  connectorsNote?: string;
  connectors?: readonly DirectoryPluginConnectorSetting[];
  /** No connector here is open yet: every row reads as locked, with no action. */
  connectorsLocked?: DirectoryLockNotice;
  /** Added by the account itself rather than listed in a reviewed directory. */
  unreviewed?: boolean;
  href?: string;
}

export interface DirectoryPluginSubmission {
  statusLabel: string;
  note: string | null;
  withdrawable: boolean;
}

export type DirectoryDetail =
  DirectorySkillDetail | DirectoryConnectorDetail | DirectoryPluginDetail;

export interface DirectoryMarketplaceInput {
  repositoryUrl: string;
  ref?: string;
}

export interface DirectoryMarketplaceEntry {
  id: string;
  name: string;
  description: string;
}

export interface DirectoryMarketplaceResult {
  id: string;
  name: string;
  entries: readonly DirectoryMarketplaceEntry[];
}

export interface DirectoryOpenEntry {
  section: DirectorySectionKey;
  entryId: string;
}

export interface DirectoryUploadResult {
  title: string;
  lines: readonly string[];
}

export interface DirectoryPluginDraftSkill {
  name: string;
  description: string;
  body: string;
  path?: string;
}

export interface DirectoryPluginDraft {
  name: string;
  description: string;
  skills: readonly DirectoryPluginDraftSkill[];
}

export interface DirectoryAdapter {
  openEntry?: DirectoryOpenEntry | null;
  sections: readonly DirectorySectionKey[];
  skills?: DirectorySection;
  connectors?: DirectorySection;
  plugins?: DirectorySection;
  loadSection?: (section: DirectorySectionKey) => Promise<void> | void;
  queryEntries?: (section: DirectorySectionKey, query: DirectoryQuery) => Promise<void> | void;
  loadMore?: (section: DirectorySectionKey) => Promise<void> | void;
  loadDetail?: (section: DirectorySectionKey, id: string) => Promise<DirectoryDetail | null>;
  install?: (section: DirectorySectionKey, id: string) => Promise<string | void> | void;
  uninstall?: (section: DirectorySectionKey, id: string) => Promise<void> | void;
  deleteEntry?: (section: DirectorySectionKey, id: string) => Promise<void> | void;
  openSettings?: (section: DirectorySectionKey, id: string) => Promise<void> | void;
  createEntry?: (section: DirectorySectionKey) => void;
  renderDetailFooter?: (
    section: DirectorySectionKey,
    id: string,
    detail: DirectoryDetail,
  ) => ReactNode;
  requestCredentials?: (section: DirectorySectionKey, id: string) => void;
  renderCredentialForm?: (section: DirectorySectionKey, id: string) => ReactNode;
  /** Draws a skill's Markdown as the host's answers do; without it the text shows plain. */
  renderMarkdown?: (content: string) => ReactNode;
  copyLink?: (section: DirectorySectionKey, id: string) => Promise<void> | void;
  openHref?: (href: string) => Promise<void> | void;
  copyValue?: (value: string) => Promise<void> | void;
  downloadSkillFile?: (skillId: string, path: string) => Promise<void> | void;
  addMarketplace?: (input: DirectoryMarketplaceInput) => Promise<DirectoryMarketplaceResult>;
  removeMarketplace?: (id: string) => Promise<void>;
  refreshMarketplace?: (id: string) => Promise<void>;
  browseMarketplaceSources?: () => Promise<void> | void;
  uploadPluginArchive?: (
    file: File,
    acknowledgedScans?: readonly string[],
  ) => Promise<DirectoryUploadResult>;
  uploadSkillFile?: (
    file: File,
    acknowledgedScans?: readonly string[],
  ) => Promise<DirectoryUploadResult>;
  createPlugin?: (draft: DirectoryPluginDraft) => Promise<DirectoryUploadResult>;
  loadPluginDraft?: (id: string) => Promise<DirectoryPluginDraft>;
  updatePlugin?: (id: string, draft: DirectoryPluginDraft) => Promise<DirectoryUploadResult>;
  customizePlugin?: (id: string) => Promise<string>;
  submitPlugin?: (id: string) => Promise<string | void>;
  withdrawPluginSubmission?: (id: string) => Promise<string | void>;
  pluginSettings?: DirectoryPluginSettings;
  setPluginEnabled?: (id: string, enabled: boolean) => Promise<void> | void;
  setPluginVersion?: (
    id: string,
    version: string,
    acknowledgedPermissions: readonly string[],
  ) => Promise<void>;
  setPluginSkillEnabled?: (id: string, skill: string, enabled: boolean) => Promise<void> | void;
  openConnector?: (connectorId: string) => void;
  setSkillEnabled?: (id: string, enabled: boolean) => Promise<void> | void;
  trySkillInChat?: (id: string) => void;
}
