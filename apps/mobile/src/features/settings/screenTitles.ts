import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';

/** The page and the Settings row that opens it hold the profile, sessions, sync, export and log out, not just an address. */
export const ACCOUNT_SCREEN_TITLE = 'Account';
export const SUBSCRIPTION_SCREEN_TITLE = NATIVE_PURCHASES_AVAILABLE ? 'Subscription' : 'Plan';
export const SHARED_LINKS_SCREEN_TITLE = 'Shared Links';
export const NOTIFICATIONS_SCREEN_TITLE = 'Notifications';
export const SECURITY_LOGIN_SCREEN_TITLE = 'Security and login';
export const MEDIA_SCREEN_TITLE = 'Media';
export const TIME_AND_FOCUS_SCREEN_TITLE = 'Time and focus';
