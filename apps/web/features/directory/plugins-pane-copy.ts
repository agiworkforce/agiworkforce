import type { PluginsFilter } from '@/features/settings/lib/web-settings-sections';

export const PLUGINS_PANE_TITLE = 'Plugins';
export const PLUGINS_PANE_INTRO = 'Connectors, skills and plugins that bundle them, in one list.';

export const PLUGINS_FILTER_GROUP_LABEL = 'Show';
export const PLUGINS_FILTERS: ReadonlyArray<{ value: PluginsFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'connectors', label: 'Connectors' },
  { value: 'skills', label: 'Skills' },
];

export const PLUGINS_SEARCH_LABEL = 'Filter your plugins';
export const PLUGINS_SEARCH_PLACEHOLDER = 'Filter your plugins';
export const PLUGINS_DIRECTORY_SEARCH_LABEL = 'Search the directory';

export const PLUGINS_GROUP_HEADINGS = {
  attention: 'Needs attention',
  active: 'Active',
  inactive: 'Not active',
} as const;

export const PLUGINS_KIND_LABELS = {
  connectors: 'Connector',
  skills: 'Skill',
  plugins: 'Plugin',
} as const;

export const PLUGINS_CONNECT_LABEL = 'Connect';
export const PLUGINS_API_KEY_LABEL = 'Add API key';
export const PLUGINS_RECONNECT_LABEL = 'Reconnect';
export const PLUGINS_FINISH_SETUP_LABEL = 'Finish setup';
export const PLUGINS_ADD_PLUGIN_LABEL = 'Add';
export const PLUGINS_COMING_SOON_LABEL = 'Coming soon';
export const PLUGINS_NEEDS_SETUP_LABEL = 'Needs setup';
export const PLUGINS_DESKTOP_AND_CLI_LABEL = 'Desktop and CLI';
export const PLUGINS_UNAVAILABLE_LABEL = 'Not available yet';
/** A connector row in a section the plan does not include; the notice above says how to get it. */
export const PLUGINS_NOT_IN_PLAN_LABEL = 'Not in your plan';
export const PLUGINS_REQUIRED_LABEL = 'Required';
export const PLUGINS_SIGN_IN_EXPIRED_LABEL = 'Sign-in expired';
export const PLUGINS_NOT_RESPONDING_LABEL = 'Not responding';

export const PLUGINS_BROWSE_LABEL = 'Browse plugins';
export const PLUGINS_ADD_MENU_LABEL = 'Add';
export const PLUGINS_ADD_UPLOAD_PLUGIN = 'Upload a plugin';
export const PLUGINS_ADD_CREATE_PLUGIN = 'Create a plugin';
export const PLUGINS_ADD_CUSTOM_CONNECTOR = 'Add custom connector';
export const PLUGINS_ADD_MARKETPLACE = 'Add a marketplace';
export const PLUGINS_ADD_UPLOAD_SKILL = 'Upload a skill';

export const PLUGINS_ROW_MENU_LABEL = 'More actions for';
export const PLUGINS_ROW_OPEN_DETAILS = 'Open details';
export const PLUGINS_ROW_TRY_IN_CHAT = 'Try in chat';
export const PLUGINS_ROW_EDIT_SKILL = 'Edit skill';
export const PLUGINS_ROW_DELETE_PLUGIN = 'Delete plugin';
export const PLUGINS_ROW_SWITCH_PREFIX = 'Use';
export const PLUGINS_ROW_INCLUDED_LABEL = 'Included';
export const PLUGINS_ROW_INCLUDED_SKILLS = 'Skills';
export const PLUGINS_ROW_INCLUDED_CONNECTORS = 'Connectors';
export const PLUGINS_ROW_PUBLISHER_PREFIX = 'by';

export const PLUGINS_SHOW_MORE_PREFIX = 'Show';
export const PLUGINS_SHOW_MORE_SUFFIX = 'more';

export const PLUGINS_EMPTY_COPY = 'Nothing here yet. Browse plugins to add a connector or a skill.';
export const PLUGINS_NO_MATCH_COPY = 'Nothing in your list matches that.';
export const PLUGINS_LOADING_LABEL = 'Loading your plugins';
export const PLUGINS_RETRY_LABEL = 'Try again';
export const PLUGINS_KIND_FAILED_COPY: Readonly<
  Record<'connectors' | 'skills' | 'plugins', string>
> = {
  connectors: 'Connectors could not be loaded.',
  skills: 'Skills could not be loaded.',
  plugins: 'Plugins could not be loaded.',
};

export const PLUGINS_DIRECTORY_TITLE = 'Browse plugins';
export const PLUGINS_DIRECTORY_BACK_LABEL = 'Plugins';
export const PLUGINS_ENTRY_BACK_LABEL = 'Back to the list';
export const PLUGINS_DIRECTORY_YOURS_HEADING = 'Yours';
export const PLUGINS_DIRECTORY_POPULAR_HEADING = 'Most used';
export const PLUGINS_DIRECTORY_NEW_HEADING = 'New';
export const PLUGINS_DIRECTORY_SHOW_ALL_LABEL = 'Show all';
export const PLUGINS_DIRECTORY_YOURS_LINK = 'Your plugins';
export const PLUGINS_DIRECTORY_KIND_HEADINGS = {
  plugins: 'Plugins',
  connectors: 'Connectors',
  skills: 'Skills',
} as const;
export const PLUGINS_DIRECTORY_ADDED_LABEL = 'Added';
export const PLUGINS_DIRECTORY_CONNECTED_LABEL = 'Connected';
export const PLUGINS_DIRECTORY_EMPTY_COPY = 'The directory has nothing to show yet.';

export const PLUGINS_UPLOAD_PLUGIN_TITLE = 'Upload plugin';
export const PLUGINS_UPLOAD_PLUGIN_INTRO =
  'Choose a zip of your plugin. It needs a skills folder, and may carry a plugin manifest folder.';
export const PLUGINS_UPLOAD_PLUGIN_ACCEPT = '.zip,application/zip';
export const PLUGINS_UPLOAD_PLUGIN_FAILED = 'The plugin could not be uploaded.';
export const PLUGINS_UPLOAD_SKILL_INTRO =
  'Zip the skill folder with SKILL.md inside, then upload the .zip or .skill file.';
export const PLUGINS_UPLOAD_SKILL_ACCEPT = '.zip,.skill,.md,application/zip,text/markdown';
export const PLUGINS_UPLOAD_SKILL_FAILED = 'The skill could not be uploaded.';
