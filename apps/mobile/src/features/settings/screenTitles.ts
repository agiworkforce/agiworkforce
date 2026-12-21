import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';

/**
 * The page under Account that the row showing the email address opens. It holds the sessions,
 * sync, IDs, export, log out and account deletion, not just an address (mobile/VQ-9), and Account
 * is its parent, so it is named for both.
 */
export const ACCOUNT_DETAILS_SCREEN_TITLE = 'Account details';
export const SUBSCRIPTION_SCREEN_TITLE = NATIVE_PURCHASES_AVAILABLE ? 'Subscription' : 'Plan';
export const SHARED_LINKS_SCREEN_TITLE = 'Shared Links';
export const NOTIFICATIONS_SCREEN_TITLE = 'Notifications';
export const SECURITY_LOGIN_SCREEN_TITLE = 'Security and login';
export const MEDIA_SCREEN_TITLE = 'Media';
export const TIME_AND_FOCUS_SCREEN_TITLE = 'Time and focus';
export const ACCOUNT_SCREEN_TITLE = 'Account';
export const SWITCH_ACCOUNT_SCREEN_TITLE = 'Switch account';
export const PROFILE_SCREEN_TITLE = 'Profile';
export const CUSTOMIZE_SCREEN_TITLE = 'Customize';
export const GENERAL_SCREEN_TITLE = 'General';
export const SAFETY_SCREEN_TITLE = 'Safety';
export const DATA_CONTROLS_SCREEN_TITLE = 'Data controls';
export const ACCENT_COLOR_SCREEN_TITLE = 'Accent color';
export const PRIVACY_SCREEN_TITLE = 'Privacy';
export const USAGE_SCREEN_TITLE = 'Usage';
export const WORKSPACE_SCREEN_TITLE = 'Workspace';
// The name the web page /terms carries, shared by About, Privacy and the Settings help menu.
export const TERMS_OF_SERVICE_LABEL = 'Terms of Service';
export const PRIVACY_POLICY_LABEL = 'Privacy Policy';
