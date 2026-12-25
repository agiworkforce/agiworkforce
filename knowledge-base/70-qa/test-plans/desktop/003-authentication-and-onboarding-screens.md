---
id: "PLAN-desktop-003"
type: "test-plan"
title: "Desktop · 3. Authentication and onboarding screens"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "3"
---
# Desktop · 3. Authentication and onboarding screens

28 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S3.01 Sign-in screen.

- **Expected:** The surface offers a sign-in entry that authenticates the user to their AGI account, in-app or through a browser/device handoff that returns a session to the surface.
- **Code:** done. Evidence moved: apps/web/app/login/page.tsx:51 (quoted code not found in the file now); apps/web/features/auth/IdentityAuthAdapter.tsx:429
- **Where to find it:** Open AGI Desktop > Continue in browser (sign-in screen). On the web, /login > Log in or sign up (labels found in the code)
- **Needs:** an AGI account and a browser on the Mac

## S3.02 Create-account screen.

- **Expected:** A new user can create an account (email or provider) from a sign-up screen on the surface, or is handed to one.
- **Code:** done. Evidence moved: apps/web/app/signup/page.tsx:43 (quoted code not found in the file now); apps/web/features/auth/IdentityAuthAdapter.tsx:481
- **Where to find it:** Log in or sign up (sign-in screen) > type a new email > Continue (labels found in the code)
- **Needs:** a new email address that has no AGI account

## S3.03 Email verification screen.

- **Expected:** After sign-up the user must confirm their email address on a verification screen before the account is usable.
- **Code:** done. Evidence present: apps/web/features/auth/AuthFlow.tsx:291; apps/web/features/auth/IdentityAuthAdapter.tsx:452
- **Where to find it:** Log in or sign up > new email address > Continue > Confirm your email address (labels found in the code)
- **Needs:** a new email address you can read

## S3.04 Verification-code input.

- **Expected:** A code-entry field accepts an emailed or authenticator code (with resend and one-time-code autofill) and verifies it.
- **Code:** done. Evidence moved: apps/web/features/auth/AuthCodeStep.tsx:154; apps/web/features/auth/IdentityAuthAdapter.tsx:336 (quoted code not found in the file now)
- **Where to find it:** Log in or sign up > email > Continue > Verify this device (code step) (labels found in the code)
- **Needs:** an account whose email you can read

## S3.06 Password-reset request.

- **Expected:** From sign-in the user can request a password reset and receives a reset code or link by email.
- **Code:** done. Evidence present: apps/web/features/auth/AuthPasswordStep.tsx:103; apps/web/features/auth/IdentityAuthAdapter.tsx:549
- **Where to find it:** Log in or sign up > email > Continue > Forgot password? (labels found in the code)
- **Needs:** an account with a password and an inbox you can read

## S3.07 Password-reset completion.

- **Expected:** After verifying the reset code the user sets a new password and is signed in.
- **Code:** done. Evidence present: apps/web/features/auth/AuthNewPasswordStep.tsx:107; apps/web/features/auth/IdentityAuthAdapter.tsx:603
- **Where to find it:** Log in or sign up > email > Continue > Forgot password? > emailed code > Continue (new password step) (labels found in the code)
- **Needs:** an account with a password and an inbox you can read

## S3.08 Social-provider sign-in choices.

- **Expected:** Sign-in and sign-up offer social providers (e.g. Google, GitHub) that complete sign-in on this surface.
- **Code:** done. Evidence present: apps/desktop/electron/windowPolicy.ts:47
- **Where to find it:** Log in or sign up > Continue with Google (or Continue with GitHub) (labels found in the code)
- **Needs:** an outside account (Google or GitHub)

## S3.09 Enterprise SSO entry.

- **Expected:** A user of an SSO-enabled organization can start enterprise single sign-on from the sign-in screen and land signed in.
- **Code:** done. Evidence moved: apps/desktop/electron/browserSignIn.ts:18 (quoted code not found in the file now); apps/desktop/electron/main.ts:698; apps/web/features/auth/IdentityAuthAdapter.tsx:288; apps/web/app/auth/desktop/DesktopSignInHandoff.tsx:65 (quoted code not found in the file now); apps/web/app/api/auth/desktop/grant/route.ts:19; apps/web/app/api/auth/desktop/redeem/route.ts:38; apps/web/lib/server/desktop-sign-in.ts:56; apps/web/app/auth/desktop/complete/DesktopSignInComplete.tsx:75
- **Where to find it:** Log in or sign up > work email > Continue (web). On AGI Desktop: Continue in browser, then sign in with your organization's single sign-on (labels found in the code)
- **Needs:** an account in an organization that uses single sign-on

## S3.10 Organization-domain discovery.

- **Expected:** Entering a work email discovers the organization's sign-in by the email domain and routes the user to it.
- **Code:** done. Evidence present: apps/web/features/auth/IdentityAuthAdapter.tsx:288; apps/desktop/electron/browserSignIn.ts:71; apps/web/features/desktop-host/components/DesktopBrowserSignIn.tsx:65
- **Where to find it:** Log in or sign up > type a work email > Continue (labels found in the code)
- **Needs:** a work email of an organization with single sign-on, and a personal email

## S3.11 Passkey enrollment.

- **Expected:** A signed-in user can register a passkey for their account and see it listed (with rename/removal).
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** electron-build
- **Where to find it:** Settings > Account > Security > Passkeys > Add a passkey (labels found in the code)
- **Needs:** a signed-in account and a Mac or device that supports passkeys

## S3.12 Passkey sign-in.

- **Expected:** A user with a registered passkey can sign in with it instead of a password or code.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** electron-build
- **Where to find it:** Log in or sign up > Sign in with a passkey or security key (labels found in the code)
- **Needs:** an account with a registered passkey and a passkey-capable device

## S3.13 Multifactor authentication setup.

- **Expected:** A user can enroll an authenticator (QR + setup key, confirm code, backup codes) and from then on sign-in asks for that second factor.
- **Code:** done. Evidence moved: apps/web/app/api/settings/2fa/verify/route.ts:26 (quoted code not found in the file now); apps/web/lib/mfa-policy-gate.ts:79
- **Where to find it:** Settings > Account > Security > Authenticator app > Set up authenticator app (labels found in the code)
- **Needs:** a signed-in account and an authenticator app on a phone

## S3.14 Multifactor challenge.

- **Expected:** At sign-in an account with MFA is challenged for its second factor (with alternatives such as backup codes) before a session is issued.
- **Code:** done. Evidence moved: apps/web/app/api/settings/2fa/verify/route.ts:26 (quoted code not found in the file now); apps/web/lib/mfa-policy-gate.ts:79
- **Where to find it:** Log in or sign up > email > Continue > password (or code) > Confirm it is you (labels found in the code)
- **Needs:** an account with two-factor on and its authenticator app

## S3.15 Recovery-code display and download.

- **Expected:** When MFA is enabled (or codes are regenerated) the user is shown one-time recovery codes once and can copy, print or download them.
- **Code:** done. Evidence moved: apps/web/features/settings/components/Settings/TwoFactorEnrollment.tsx:448; apps/web/app/api/settings/2fa/backup-codes/route.ts:45 (quoted code not found in the file now)
- **Where to find it:** Settings > Account > Security > Authenticator app > Set up authenticator app (codes appear after the code is accepted) (labels found in the code)
- **Needs:** an account where two-factor is being set up, and an authenticator app

## S3.16 Account-recovery flow.

- **Expected:** A user who has lost their password, email or second factor can start and complete an account-recovery flow that restores access.
- **Code:** done. Evidence moved: apps/web/features/auth/AuthSecondFactorStep.tsx:130 (quoted code not found in the file now); apps/web/features/auth/AuthPasswordStep.tsx:96 (quoted code not found in the file now); apps/web/app/recover/page.tsx:37; apps/web/lib/support/tickets/recovery.ts:69; apps/web/lib/support/tickets/recovery.ts:55; apps/web/lib/support/tickets/recovery.ts:130; apps/web/lib/support/tickets/recovery.ts:148; apps/web/features/admin/components/SupportTicketQueuePanel.tsx:254
- **Where to find it:** Log in or sign up > email > Continue > Enter your password > Can’t reach this email? (or Lost the device with your codes? on the Confirm it is you step) (labels found in the code)
- **Needs:** an account you can no longer fully sign in to

## S3.17 Account-linking flow.

- **Expected:** A signed-in user can link another sign-in method (e.g. Google, GitHub) to the same account and see or unlink linked methods.
- **Code:** done. Evidence moved: apps/web/features/settings/sections/SecuritySection.tsx:126 (quoted code not found in the file now); apps/web/features/settings/components/Settings/SignInMethodsPanel.tsx:216 (quoted code not found in the file now)
- **Where to find it:** Settings > Account > Security > Sign-in methods > Connect (labels found in the code)
- **Needs:** an outside account (Google or GitHub) to link

## S3.18 Conflicting-account resolution.

- **Expected:** When sign-up or provider sign-in hits an existing account (or sign-in hits none), the user is told and offered the right path (sign in instead, or create).
- **Code:** done. Evidence moved: apps/web/features/auth/AuthEmailStep.tsx:80 (quoted code not found in the file now); apps/web/features/auth/IdentityAuthAdapter.tsx:301 (quoted code not found in the file now)
- **Where to find it:** not found in the code. Searched apps/web/features/auth, apps/web/app/login and apps/web/app/signup for already exists, already registered, already linked, no account, not registered, sign in instead and sign up instead; no matching copy was found. The cited lines (AuthEmailStep.tsx:80, IdentityAuthAdapter.tsx:301) hold no such message.
- **Needs:** an existing account and a second email address

## S3.19 Terms-acceptance screen.

- **Expected:** Before first use the user reviews and accepts the current Terms (versioned), acceptance is recorded, and a terms change re-prompts.
- **Code:** done. Evidence present: apps/web/lib/server/terms.ts:12; apps/web/lib/server/terms.ts:93; apps/web/app/login/complete/page.tsx:109
- **Where to find it:** Log in or sign up > new email > Continue (sign-up gate on /signup shows the I agree to the checkbox) (labels found in the code)
- **Needs:** a new email for sign-up; a re-prompt needs a Terms version change, which you cannot cause from the UI

## S3.21 Profile setup.

- **Expected:** During onboarding the user sets up basic profile details (at least the name the assistant uses) and they are saved to the account.
- **Code:** done. Evidence present: apps/web/features/onboarding/components/OnboardingWizard.tsx:159; apps/web/features/onboarding/lib/onboarding-preferences.ts:65
- **Where to find it:** Sign in as a new account > Welcome screen (/welcome) > Preferred name (labels found in the code)
- **Needs:** a new account (first run)

## S3.23 Role or use-case selection.

- **Expected:** Onboarding asks the user their role or intended use and uses the answer (e.g. to tailor replies or suggestions).
- **Code:** done. Evidence present: apps/web/features/onboarding/components/OnboardingWizard.tsx:172; apps/web/features/onboarding/components/OnboardingWizard.tsx:217; apps/web/features/onboarding/lib/onboarding-preferences.ts:65
- **Where to find it:** Sign in as a new account > Welcome screen (/welcome) > What best describes your work? > Continue > What do you want to do first? (labels found in the code)
- **Needs:** a new account (first run)

## S3.24 Personalization setup.

- **Expected:** Onboarding lets the user set personalization (name to use, what they do, preferred style) that then shapes replies.
- **Code:** done. Evidence present: apps/web/features/onboarding/components/OnboardingWizard.tsx:159; apps/web/features/onboarding/components/OnboardingWizard.tsx:45; apps/web/features/onboarding/lib/onboarding-preferences.ts:65
- **Where to find it:** Settings > Personalization > Response style (labels found in the code)
- **Needs:** a signed-in account

## S3.26 Import-from-another-assistant flow.

- **Expected:** The user can bring memories or history over from another assistant (ChatGPT, Claude, Gemini) through a guided import flow.
- **Code:** done. Evidence moved: apps/web/features/settings/components/ImportMemoryDialog.tsx:34; apps/web/features/settings/components/ImportMemoryDialog.tsx:81 (quoted code not found in the file now); apps/web/app/api/memory/import/route.ts:192
- **Where to find it:** Settings > Personalization > Import memory from other AI providers > Start import (labels found in the code)
- **Needs:** an account on another assistant to copy memories from

## S3.27 Recommended-app connection flow.

- **Expected:** New users are shown a few recommended apps/connectors (e.g. based on their role) and can connect them in a guided flow.
- **Code:** done. Evidence present: apps/web/features/settings/components/WebSettingsModal.tsx:309; apps/web/features/settings/components/WebSettingsModal.tsx:337
- **Where to find it:** not found in the code. Searched apps/web for recommend (onboarding, connectors, settings, chat); no recommended-app list or guided connector flow was found. WebSettingsModal.tsx lines 309 and 337 only load the Connectors panel through the adapter, with no recommendations.
- **Needs:** a new account

## S3.29 Desktop permission setup.

- **Expected:** The app walks the user through the local permissions it needs (folders, commands, screen control) with guidance, and records the grants.
- **Code:** done. Evidence present: apps/web/features/desktop-host/components/ComputerUseSettings.tsx:255; apps/desktop/electron/runtime/systemPermissions.ts:48; apps/web/features/settings/sections/CapabilitiesSection.tsx:213; apps/web/features/desktop-host/components/DesktopSettingsSection.tsx:449
- **Where to find it:** Settings > Computer use (AGI Desktop app only) > Allowed apps > Manage (labels found in the code)
- **Needs:** the AGI Desktop app on a Mac

## S3.30 Browser-extension pairing.

- **Expected:** The browser extension can be paired with the desktop app (or account) through a guided code/confirm step, with a way to unpair.
- **Code:** done. Evidence present: apps/web/features/desktop-host/components/BrowserPairingSection.tsx:92; apps/desktop/electron/runtime/dispatcher.ts:3129
- **Where to find it:** Settings > Capabilities > Chrome (labels found in the code)
- **Needs:** Chrome with the AGI extension and the AGI Desktop app on a Mac

## S3.31 Mobile device pairing.

- **Expected:** A phone can be paired with the desktop app by QR or short code, and the pairing is bound to the signed-in account.
- **Code:** done. Evidence moved: apps/web/features/desktop-host/components/RemoteControlSection.tsx:50 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2659
- **Where to find it:** Settings > Capabilities > Remote Control > Pair a phone (desktop app only, paid plan) (labels found in the code)
- **Needs:** the AGI desktop app on a paid plan, a phone with AGI Mobile signed in to the same account, phone camera for the QR code

## S3.32 Optional notification setup.

- **Expected:** The user is offered an optional, declinable way to turn on notifications (primer or setup step), and can change it later.
- **Code:** done. Evidence present: apps/web/features/chat/pages/WebChatPage.tsx:7613; apps/web/features/chat/pages/WebChatPage.tsx:2279; apps/desktop/electron/permissionPolicy.ts:24
- **Where to find it:** Chat > long-running answer > banner 'Get notified when the response is ready.' > Enable (or the X to dismiss). To change later: Settings > Notifications > Browser notifications (labels found in the code)
- **Needs:** none (a request long enough that the answer is still generating; the banner does not show again once the browser permission is decided or the banner was dismissed)

## S3.35 First-conversation introduction.

- **Expected:** New users get an introduction to their first conversation (what to try, how it works) that leads into a first chat.
- **Code:** done. Evidence present: apps/web/features/onboarding/components/OnboardingWizard.tsx:250; apps/web/features/chat/pages/WebChatPage.tsx:1323
- **Where to find it:** Sign in with a new account > welcome screen 'What should we call you?' > Continue > 'What do you want to do first?' > a prompt under 'Start with one of these' (or Skip for now) (labels found in the code)
- **Needs:** a brand-new account that has never finished onboarding
