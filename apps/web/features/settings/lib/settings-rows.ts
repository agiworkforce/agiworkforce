import type { SettingsNavKey } from '@agiworkforce/ui';
import { translateUi } from '@agiworkforce/ui/translate';

/**
 * The name of every setting of the settings window. A page draws its rows with these names and the
 * search of the window looks through them, so what stands on a page is always found.
 */
export interface SettingsRow {
  section: SettingsNavKey;
  label: string;
  keywords?: string[];
  /** Drawn only inside the desktop app. */
  hosted?: true;
}

export const SETTINGS_ROWS = {
  profilePhoto: { section: 'general', label: 'Profile photo', keywords: ['avatar', 'picture'] },
  fullName: { section: 'general', label: 'Full name', keywords: ['display name'] },
  sidebarItems: {
    section: 'general',
    label: 'Sidebar items',
    keywords: ['hide from the list', 'left rail'],
  },
  displayLanguage: {
    section: 'general',
    label: 'Display language',
    keywords: ['interface language', 'translation', 'locale'],
  },
  defaultModel: { section: 'general', label: 'Default model', keywords: ['choose a model'] },
  imageModel: { section: 'general', label: 'Image model' },
  videoModel: { section: 'general', label: 'Video model' },
  showModelName: { section: 'general', label: 'Show model name under responses' },
  reasoningEffort: { section: 'general', label: 'Reasoning effort', keywords: ['thinking'] },
  followUpSuggestions: {
    section: 'general',
    label: 'Suggest follow-ups after web searches',
    keywords: ['suggested replies'],
  },
  readAloudVoice: { section: 'general', label: 'Read-aloud voice' },
  readAloudBackupVoice: { section: 'general', label: 'Backup read-aloud voice' },
  readAloudSpeed: { section: 'general', label: 'Read-aloud speed' },
  voicePace: { section: 'general', label: 'Voice conversation pace' },
  sendWithEnter: {
    section: 'general',
    label: 'Send with Enter',
    keywords: ['enter key', 'new line'],
  },
  followUpBehavior: { section: 'general', label: 'Follow-up behavior' },
  codeFollowUps: {
    section: 'general',
    label: 'Follow-ups while a coding agent works',
    hosted: true,
  },
  customCommands: { section: 'general', label: 'Custom commands' },
  openSourceLicenses: {
    section: 'general',
    label: 'Open source licenses',
    keywords: ['third-party notices'],
  },
  keyboardShortcuts: { section: 'keyboard', label: 'Keyboard shortcuts' },
  theme: { section: 'appearance', label: 'Theme', keywords: ['dark mode', 'light mode'] },
  accentColor: { section: 'appearance', label: 'Accent color', keywords: ['accent color'] },
  contrast: { section: 'appearance', label: 'Contrast', keywords: ['high contrast'] },
  motion: { section: 'appearance', label: 'Motion', keywords: ['reduce motion', 'animation'] },
  chatFont: {
    section: 'appearance',
    label: 'Chat font',
    keywords: ['typeface', 'sans serif', 'dyslexic', 'dyslexia'],
  },
  chatTextSize: { section: 'appearance', label: 'Chat text size', keywords: ['font size'] },
  wrapCode: {
    section: 'appearance',
    label: 'Wrap long code lines',
    keywords: ['code block', 'word wrap'],
  },
  codeTheme: { section: 'appearance', label: 'Code theme', keywords: ['syntax highlighting'] },
  email: { section: 'account', label: 'Email', keywords: ['email address', 'change email'] },
  apiKeys: { section: 'account', label: 'API keys', keywords: ['developer key', 'access token'] },
  deleteAccount: {
    section: 'account',
    label: 'Delete account',
    keywords: ['close account', 'erase account'],
  },
  userId: { section: 'account', label: 'User ID', keywords: ['support id'] },
  organizationId: { section: 'account', label: 'Organization ID' },
  linkedDevices: { section: 'account', label: 'Linked devices', keywords: ['unlink device'] },
  activeSessions: {
    section: 'account',
    label: 'Active sessions',
    keywords: ['signed-in devices', 'revoke session'],
  },
  recentActivity: { section: 'account', label: 'Recent activity', keywords: ['sign-in history'] },
  signInMethods: {
    section: 'security',
    label: 'Sign-in methods',
    keywords: ['connected accounts', 'login methods'],
  },
  password: {
    section: 'security',
    label: 'Password',
    keywords: ['change password', 'set a password'],
  },
  passkeys: {
    section: 'security',
    label: 'Passkeys',
    keywords: ['passkey', 'fingerprint', 'face id'],
  },
  advancedSecurity: {
    section: 'security',
    label: 'Advanced Account Security',
    keywords: ['security key', 'recovery keys'],
  },
  authenticatorApp: {
    section: 'security',
    label: 'Authenticator app',
    keywords: ['two-factor', '2fa', 'mfa', 'backup codes'],
  },
  inactivitySignOut: {
    section: 'security',
    label: 'Sign out after inactivity',
    keywords: ['session timeout'],
  },
  logOutEverywhere: {
    section: 'security',
    label: 'Sign out of all devices',
    keywords: ['sign out everywhere', 'log out everywhere'],
  },
  securityActivity: { section: 'security', label: 'Security activity', keywords: ['audit log'] },
  deviceCodeSignIn: {
    section: 'security',
    label: 'Approve sign-in from a device code',
    keywords: ['device sign-in'],
  },
  privacyPolicy: { section: 'privacy', label: 'Privacy Policy' },
  dataProtection: {
    section: 'privacy',
    label: 'How we protect your data',
    keywords: ['encryption'],
  },
  dataLocations: { section: 'privacy', label: 'Where your data goes' },
  dataUse: { section: 'privacy', label: 'How we use your data' },
  crashReports: {
    section: 'privacy',
    label: 'Share crash and error reports',
    keywords: ['telemetry'],
  },
  noTrainingModels: {
    section: 'privacy',
    label: 'Only use models that don’t train on your chats',
    keywords: ['training', 'opt out'],
  },
  modelImprovement: {
    section: 'privacy',
    label: 'Help improve AGI models',
    keywords: ['training'],
  },
  useMyChats: { section: 'privacy', label: 'Use my chats', keywords: ['improve models'] },
  useMyVoice: { section: 'privacy', label: 'Use my voice', keywords: ['voice recordings'] },
  productAnalytics: {
    section: 'privacy',
    label: 'Product analytics',
    keywords: ['statistics'],
  },
  usProviders: {
    section: 'privacy',
    label: 'Only use AI providers based in the US',
    keywords: ['region'],
  },
  sharedLinks: {
    section: 'privacy',
    label: 'Shared links',
    keywords: ['public links', 'published'],
  },
  archivedChats: { section: 'privacy', label: 'Archived chats', keywords: ['archive'] },
  recentlyDeleted: {
    section: 'privacy',
    label: 'Recently deleted',
    keywords: ['trash', 'restore chat'],
  },
  archiveAllChats: { section: 'privacy', label: 'Archive all chats in this workspace' },
  deleteAllChats: {
    section: 'privacy',
    label: 'Delete all chats in this workspace',
    keywords: ['clear history'],
  },
  temporaryChats: {
    section: 'privacy',
    label: 'Start new chats as temporary',
    keywords: ['incognito'],
  },
  privacyRequests: {
    section: 'privacy',
    label: 'Privacy requests',
    keywords: ['gdpr', 'access my data', 'correct my data'],
  },
  uploadedFiles: { section: 'privacy', label: 'Uploaded files', keywords: ['my files'] },
  exportData: { section: 'privacy', label: 'Export data', keywords: ['download my data'] },
  reduceSensitive: {
    section: 'safety',
    label: 'Reduce sensitive content',
    keywords: ['adult content', 'filter'],
  },
  payment: { section: 'billing', label: 'Payment', keywords: ['card', 'payment method'] },
  invoices: { section: 'billing', label: 'Invoices', keywords: ['receipts'] },
  autoReload: { section: 'billing', label: 'Auto-reload', keywords: ['automatic top-up'] },
  creditHistory: { section: 'billing', label: 'Credit history' },
  inviteLink: { section: 'referrals', label: 'Your invite link', keywords: ['invite friends'] },
  creditBalances: {
    section: 'usage',
    label: 'Credit balances',
    keywords: ['bonus credits', 'purchased credits'],
  },
  limitResets: { section: 'usage', label: 'Resets' },
  monthlySpendLimit: {
    section: 'usage',
    label: 'Monthly spend limit',
    keywords: ['spending limit', 'monthly limit'],
  },
  usageHistory: { section: 'usage', label: 'Where your usage went', keywords: ['usage history'] },
  planUsageLimits: {
    section: 'usage',
    label: 'Plan usage limits',
    keywords: ['weekly limit', 'session limit'],
  },
  cloudCodeExecution: {
    section: 'capabilities',
    label: 'Cloud code execution and file creation',
    keywords: ['sandbox', 'run code', 'file creation'],
  },
  artifacts: { section: 'capabilities', label: 'Artifacts' },
  inlineVisualizations: {
    section: 'capabilities',
    label: 'Inline visualizations',
    keywords: ['charts', 'diagrams'],
  },
  toolAccess: { section: 'capabilities', label: 'Tool access', keywords: ['load tools'] },
  toolApprovals: {
    section: 'capabilities',
    label: 'Default approval for tool actions',
    keywords: ['approvals', 'ask before'],
  },
  approvalHistory: { section: 'capabilities', label: 'Approval history' },
  lockdown: { section: 'capabilities', label: 'Lockdown mode', keywords: ['refuse tools'] },
  voiceChoice: { section: 'voice', label: 'Voice' },
  voiceLanguage: { section: 'voice', label: 'Language', keywords: ['spoken language'] },
  dictation: { section: 'voice', label: 'Dictation' },
  microphone: { section: 'voice', label: 'Microphone' },
  dictationLanguage: { section: 'voice', label: 'Dictation language' },
  responseStyle: { section: 'personalization', label: 'Response style' },
  responseLength: { section: 'personalization', label: 'Response length' },
  technicalLevel: { section: 'personalization', label: 'Technical level' },
  preferredFormatting: {
    section: 'personalization',
    label: 'Preferred formatting',
    keywords: ['markdown'],
  },
  responseLanguage: {
    section: 'personalization',
    label: 'Response language',
    keywords: ['reply language'],
  },
  warmth: { section: 'personalization', label: 'Warmth' },
  enthusiasm: { section: 'personalization', label: 'Enthusiasm' },
  headersLists: { section: 'personalization', label: 'Headers and lists' },
  emoji: { section: 'personalization', label: 'Emoji' },
  applyInstructions: { section: 'personalization', label: 'Apply instructions for AGI' },
  callYou: {
    section: 'personalization',
    label: 'What should AGI call you?',
    keywords: ['nickname'],
  },
  yourWork: {
    section: 'personalization',
    label: 'What best describes your work?',
    keywords: ['occupation', 'job', 'profession'],
  },
  moreAboutYou: { section: 'personalization', label: 'More about you', keywords: ['interests'] },
  persistentMemory: { section: 'personalization', label: 'Persistent memory' },
  saveMemories: { section: 'personalization', label: 'Save memories from chats' },
  searchPastChats: {
    section: 'personalization',
    label: 'Search past chats',
    keywords: ['chat history', 'reference chats'],
  },
  sensitiveMemory: { section: 'personalization', label: 'Include sensitive topics in memory' },
  toolAssistedMemory: {
    section: 'personalization',
    label: 'Allow memory generation from tool-assisted chats',
  },
  importMemory: {
    section: 'personalization',
    label: 'Import memory from other AI providers',
    keywords: ['switch from another assistant'],
  },
  memoryScope: { section: 'personalization', label: 'Where a memory applies' },
  memorySummary: {
    section: 'personalization',
    label: 'What AGI knows about you',
    keywords: ['memory summary'],
  },
  neverRemember: {
    section: 'personalization',
    label: 'Never remember',
    keywords: ['exclude from memory'],
  },
  memorySources: { section: 'personalization', label: 'Where memories come from' },
  replyReady: { section: 'notifications', label: 'Reply ready' },
  scheduledFinished: {
    section: 'notifications',
    label: 'Scheduled task finished',
    keywords: ['scheduled tasks'],
  },
  securityAlerts: {
    section: 'notifications',
    label: 'Security alerts',
    keywords: ['sign-in alert', 'new device'],
  },
  usageAlerts: { section: 'notifications', label: 'Usage', keywords: ['limit reset'] },
  agentRunUpdates: {
    section: 'notifications',
    label: 'Agent run updates',
    keywords: ['push notifications'],
  },
  breakReminder: { section: 'time-focus', label: 'Break reminder', keywords: ['screen time'] },
  quietHours: { section: 'time-focus', label: 'Quiet hours', keywords: ['do not disturb'] },
  slackApprovals: { section: 'slack', label: 'Waiting for your approval' },
  slackAccounts: { section: 'slack', label: 'Your Slack accounts' },
  slackWorkspaces: { section: 'slack', label: 'Slack workspaces you added' },
  activeWorkspace: { section: 'team', label: 'Active workspace', keywords: ['switch workspace'] },
  createWorkspace: { section: 'team', label: 'Create your workspace', keywords: ['new team'] },
  workspaceDetails: { section: 'team', label: 'Workspace details', keywords: ['workspace name'] },
  seatsBilling: { section: 'team', label: 'Seats & billing', keywords: ['add seats'] },
  inviteTeammate: { section: 'team', label: 'Invite teammate', keywords: ['add member'] },
  pendingInvitations: { section: 'team', label: 'Pending invitations' },
  members: { section: 'team', label: 'Members', keywords: ['roles'] },
  workspaceOwnership: {
    section: 'team',
    label: 'Workspace ownership',
    keywords: ['transfer ownership'],
  },
  deleteWorkspace: { section: 'team', label: 'Delete this workspace' },
  workspaceMembership: {
    section: 'team',
    label: 'Workspace membership',
    keywords: ['leave workspace'],
  },
  remoteControl: {
    section: 'capabilities',
    label: 'Remote Control',
    keywords: ['phone', 'pair', 'control remotely'],
    hosted: true,
  },
  chromePairing: {
    section: 'capabilities',
    label: 'Chrome',
    keywords: ['browser pairing', 'pair browser'],
    hosted: true,
  },
  // Its other rows show only while it is on, so a search for one of them lands on the switch that
  // shows them.
  writeAnywhere: {
    section: 'desktop',
    label: 'Write anywhere',
    keywords: [
      'quick write',
      'dictate into other apps',
      'dictate key',
      'speak key',
      'type key',
      'hold to talk',
      'clean up dictation',
      'show words as you speak',
      'words to recognize',
      'custom words',
      'writing model',
      'read the window for context',
      'recognize speech',
      'speech on this mac',
      'mute other audio while you speak',
      'apps quick write never types into',
      'keep a list of requests',
      'hands-free',
      'tap twice to keep listening',
    ],
    hosted: true,
  },
  runOnStartup: {
    section: 'desktop',
    label: 'Run on startup',
    keywords: ['launch at login', 'open at login'],
    hosted: true,
  },
  menuBar: { section: 'desktop', label: 'Menu bar', keywords: ['tray'], hosted: true },
  keepAwake: {
    section: 'desktop',
    label: 'Keep computer awake',
    keywords: ['prevent sleep', 'sleep', 'caffeinate'],
    hosted: true,
  },
  askWhereToSave: {
    section: 'desktop',
    label: 'Ask where to save downloads',
    keywords: ['download folder', 'save location'],
    hosted: true,
  },
  pauseUpdatesOnLowData: {
    section: 'desktop',
    label: 'Pause updates on low-data networks',
    keywords: ['personal hotspot', 'low data mode'],
    hosted: true,
  },
  taskFinishedAlerts: {
    section: 'desktop',
    label: 'Task finished alerts',
    keywords: ['notification'],
    hosted: true,
  },
  approvalAlerts: {
    section: 'desktop',
    label: 'Approval alerts',
    keywords: ['notification'],
    hosted: true,
  },
  quickAskShortcut: {
    section: 'desktop',
    label: 'Quick Ask shortcut',
    keywords: ['global shortcut'],
    hosted: true,
  },
  newChatShortcut: { section: 'desktop', label: 'New chat shortcut', hosted: true },
  screenshotShortcut: { section: 'desktop', label: 'Screenshot to chat shortcut', hosted: true },
  windowShortcut: { section: 'desktop', label: 'Window to chat shortcut', hosted: true },
  voiceShortcut: { section: 'desktop', label: 'Voice shortcut', hosted: true },
  voiceNewChatShortcut: { section: 'desktop', label: 'Dictate new chat shortcut', hosted: true },
  pasteLastShortcut: { section: 'desktop', label: 'Paste last Quick Write shortcut', hosted: true },
  stopAgentsShortcut: { section: 'desktop', label: 'Stop agents shortcut', hosted: true },
  agentNotifications: {
    section: 'desktop',
    label: 'Agent notifications',
    keywords: ['alerts'],
    hosted: true,
  },
  notificationSound: { section: 'desktop', label: 'Notification sound', hosted: true },
  drawAttention: {
    section: 'desktop',
    label: 'Draw attention',
    keywords: ['dock', 'taskbar'],
    hosted: true,
  },
  anyApp: {
    section: 'computer-use',
    label: 'Any app',
    keywords: ['control apps', 'mouse', 'keyboard'],
    hosted: true,
  },
  allowedApps: {
    section: 'computer-use',
    label: 'Allowed apps',
    keywords: ['app permissions'],
    hosted: true,
  },
  refusedApps: {
    section: 'computer-use',
    label: 'Refused apps',
    keywords: ['denied apps', 'block app', 'add app'],
    hosted: true,
  },
  allowedSites: {
    section: 'browser-pane',
    label: 'Allowed sites',
    keywords: ['site permissions'],
    hosted: true,
  },
  blockedSites: {
    section: 'browser-pane',
    label: 'Blocked sites',
    keywords: ['block site'],
    hosted: true,
  },
  clearBrowsingData: {
    section: 'browser-pane',
    label: 'Clear browsing data',
    keywords: ['cookies', 'sign out of sites'],
    hosted: true,
  },
  localMcpServers: {
    section: 'local-mcp',
    label: 'Local MCP servers',
    keywords: ['add mcp server', 'mcp config'],
    hosted: true,
  },
  webCache: { section: 'storage', label: 'Web cache', keywords: ['clear cache'], hosted: true },
  oldLogs: { section: 'storage', label: 'Old logs', keywords: ['delete logs'], hosted: true },
  oldArchivedSessions: { section: 'storage', label: 'Old archived sessions', hosted: true },
  temporaryCommandFiles: {
    section: 'storage',
    label: 'Temporary command files',
    keywords: ['scratch', 'temp files'],
    hosted: true,
  },
  dataFolder: { section: 'storage', label: 'Data folder', hosted: true },
} satisfies Record<string, SettingsRow>;

export type SettingsRowId = keyof typeof SETTINGS_ROWS;

export function isSettingsRowId(id: string | undefined): id is SettingsRowId {
  return id !== undefined && Object.hasOwn(SETTINGS_ROWS, id);
}

const TRANSLATION_PREFIX = 'rows.';

/** The name of a setting in the language of the reader, for the pages that are drawn in it. */
export function settingsRowName(id: SettingsRowId): string {
  return translateUi('settings', TRANSLATION_PREFIX + id, SETTINGS_ROWS[id].label);
}
