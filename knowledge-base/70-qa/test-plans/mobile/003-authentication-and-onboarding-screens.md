---
id: "PLAN-mobile-003"
type: "test-plan"
title: "Mobile · 3. Authentication and onboarding screens"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "3"
---
# Mobile · 3. Authentication and onboarding screens

22 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S3.01 Sign-in screen.

- **Expected:** The surface offers a sign-in entry that authenticates the user to their AGI account, in-app or through a browser/device handoff that returns a session to the surface.
- **Code:** done. Evidence moved: apps/mobile/app/(auth)/login.tsx:207 (quoted code not found in the file now); apps/mobile/src/integrations/clerk.ts:67 (quoted code not found in the file now)
- **Where to find it:** Menu icon (top left of the chat screen) > Cloud > Log in or sign up (labels found in the code)
- **Needs:** signed out; an email inbox or a Google account

## S3.02 Create-account screen.

- **Expected:** A new user can create an account (email or provider) from a sign-up screen on the surface, or is handed to one.
- **Code:** done. Evidence moved: apps/mobile/app/(auth)/login.tsx:207 (quoted code not found in the file now); apps/mobile/src/integrations/clerk.ts:67 (quoted code not found in the file now)
- **Where to find it:** Menu icon > Cloud > Log in or sign up > type a new email > Continue (labels found in the code)
- **Needs:** signed out; an email address with no AGI account

## S3.03 Email verification screen.

- **Expected:** After sign-up the user must confirm their email address on a verification screen before the account is usable.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** device
- **Where to find it:** Menu icon > Cloud > Log in or sign up > new email > Continue > Continue (labels found in the code)
- **Needs:** signed out; an email inbox you can read

## S3.04 Verification-code input.

- **Expected:** A code-entry field accepts an emailed or authenticator code (with resend and one-time-code autofill) and verifies it.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** device
- **Where to find it:** Menu icon > Cloud > Log in or sign up > new email > Continue > Continue > Verify your email (labels found in the code)
- **Needs:** signed out; an email inbox you can read

## S3.06 Password-reset request.

- **Expected:** From sign-in the user can request a password reset and receives a reset code or link by email.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** device
- **Where to find it:** Menu icon > Cloud > Log in or sign up > your email > Continue > Enter your password > Forgot password or try another way (labels found in the code)
- **Needs:** signed out; an account with a password; an email inbox

## S3.07 Password-reset completion.

- **Expected:** After verifying the reset code the user sets a new password and is signed in.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** device
- **Where to find it:** Open the password-reset link from your email on this phone > Recover your AGI account > Open Web Account (labels found in the code)
- **Needs:** signed out; a reset link from email on this phone

## S3.08 Social-provider sign-in choices.

- **Expected:** Sign-in and sign-up offer social providers (e.g. Google, GitHub) that complete sign-in on this surface.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Where to find it:** Menu icon > Cloud > Log in or sign up (labels found in the code)
- **Needs:** signed out; a Google or GitHub account (an outside account)

## S3.09 Enterprise SSO entry.

- **Expected:** A user of an SSO-enabled organization can start enterprise single sign-on from the sign-in screen and land signed in.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Where to find it:** Menu icon > Cloud > Log in or sign up > Email address > Continue (labels found in the code)
- **Needs:** signed out; an account in an SSO organisation

## S3.10 Organization-domain discovery.

- **Expected:** Entering a work email discovers the organization's sign-in by the email domain and routes the user to it.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Where to find it:** no screen of its own. The domain lookup runs on Clerk's side; the app only reads the enterprise_sso answer (apps/mobile/src/features/auth/components/MobileSignIn.tsx:202-203).
- **Needs:** a work email on an SSO domain

## S3.12 Passkey sign-in.

- **Expected:** A user with a registered passkey can sign in with it instead of a password or code.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** device
- **Where to find it:** not found in the code. Searched for passkey sign-in: passkeySignInEnabled (packages/client/client-runtime/src/authProviders.ts) is not called by any file in apps/mobile, and the sign-in screen has no passkey button; only the error text in apps/mobile/src/features/auth/components/authErrorMessage.ts:48-49 mentions it.
- **Needs:** a passkey registered on this phone

## S3.14 Multifactor challenge.

- **Expected:** At sign-in an account with MFA is challenged for its second factor (with alternatives such as backup codes) before a session is issued.
- **Code:** partial. Evidence moved: apps/mobile/app/(auth)/login.tsx:207 (quoted code not found in the file now); apps/mobile/src/features/settings/account-security/service.ts:68
- **Known to be unfinished:** Owner: enable Authenticator and Backup codes in the Clerk Dashboard, then a live second-factor sign-in check; code path (MobileSignIn onNativeFallback) unchanged.
- **Where to find it:** Menu icon > Cloud > Log in or sign up > your email > Continue > Enter your password > Continue (labels found in the code)
- **Needs:** an account with two-step sign-in turned on

## S3.16 Account-recovery flow.

- **Expected:** A user who has lost their password, email or second factor can start and complete an account-recovery flow that restores access.
- **Code:** done. Evidence present: apps/mobile/app/(auth)/reset-password.tsx:79
- **Where to find it:** Open the password-reset link from your email on this phone > Recover your AGI account > Lost Your Email or Two-Factor Device? (labels found in the code)
- **Needs:** signed out; a reset link from email on this phone

## S3.18 Conflicting-account resolution.

- **Expected:** When sign-up or provider sign-in hits an existing account (or sign-in hits none), the user is told and offered the right path (sign in instead, or create).
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** device
- **Where to find it:** Menu icon > Cloud > Log in or sign up > type an email > Continue (labels found in the code)
- **Needs:** signed out; one unused email and one email with an account

## S3.19 Terms-acceptance screen.

- **Expected:** Before first use the user reviews and accepts the current Terms (versioned), acceptance is recorded, and a terms change re-prompts.
- **Code:** done. Evidence present: apps/mobile/src/features/auth/store/termsAcceptanceStore.ts:96
- **Where to find it:** Menu icon > Cloud > sign in (S3.01) > Review the Terms for AGI Cloud (labels found in the code)
- **Needs:** a Cloud account whose Terms are not yet accepted

## S3.20 Age or eligibility verification where applicable.

- **Expected:** Where age limits apply, the user must confirm age or eligibility before use, and under-age users are blocked or restricted.
- **Code:** done. Evidence moved: apps/mobile/app/(public)/age-gate.tsx:205 (quoted code not found in the file now); apps/mobile/src/features/auth/services/ageGate.ts:138; apps/mobile/src/features/auth/services/rootRouting.ts:25 (quoted code not found in the file now)
- **Where to find it:** First launch > Your age (labels found in the code)
- **Needs:** a fresh install; a throwaway install for the under-age test

## S3.21 Profile setup.

- **Expected:** During onboarding the user sets up basic profile details (at least the name the assistant uses) and they are saved to the account.
- **Code:** done. Evidence present: apps/mobile/app/(public)/onboarding.tsx:314
- **Where to find it:** First launch > Start chatting > I understand, continue > What should AGI call you? (labels found in the code)
- **Needs:** a fresh install; no account needed

## S3.23 Role or use-case selection.

- **Expected:** Onboarding asks the user their role or intended use and uses the answer (e.g. to tailor replies or suggestions).
- **Code:** done. Evidence present: apps/mobile/app/(public)/onboarding.tsx:315
- **Where to find it:** First launch > Start chatting > I understand, continue > What best describes your work? (labels found in the code)
- **Needs:** a fresh install; no account needed

## S3.26 Import-from-another-assistant flow.

- **Expected:** The user can bring memories or history over from another assistant (ChatGPT, Claude, Gemini) through a guided import flow.
- **Code:** done. Evidence moved: apps/mobile/app/(app)/settings/memory-import.tsx:116 (quoted code not found in the file now); apps/mobile/src/features/memory/services/memoryImport.ts:58 (quoted code not found in the file now)
- **Where to find it:** Settings > Customize > Memory > Import memories icon (top right of the Memory screen) (labels found in the code)
- **Needs:** a text or JSON export from another assistant, or pasted text

## S3.31 Mobile device pairing.

- **Expected:** A phone can be paired with the desktop app by QR or short code, and the pairing is bound to the signed-in account.
- **Code:** done. Evidence present: apps/mobile/services/manualPairing.ts:165; apps/mobile/lib/dispatchHmac.ts:306; apps/mobile/stores/connectionStore.ts:233; apps/mobile/__tests__/connection-control-session.test.ts:188
- **Where to find it:** not found in the code. The pairing screen sits under Settings > AGI Code > Remote control, but FEATURES.companion is false (apps/mobile/lib/v1FeatureFlags.ts:16), so the row is hidden and the Remote screen shows FeatureUnavailable (apps/mobile/app/(app)/companion/index.tsx:183); the pairing screen cannot be reached in this build.
- **Needs:** a desktop app signed in to Managed Cloud, and a phone

## S3.32 Optional notification setup.

- **Expected:** The user is offered an optional, declinable way to turn on notifications (primer or setup step), and can change it later.
- **Code:** done. Evidence moved: apps/mobile/src/features/settings/notifications/index.tsx:309; apps/mobile/services/notifications.ts:121 (quoted code not found in the file now)
- **Where to find it:** Settings > Notifications > Turn on notifications (labels found in the code)
- **Needs:** a phone where notifications are not yet allowed

## S3.35 First-conversation introduction.

- **Expected:** New users get an introduction to their first conversation (what to try, how it works) that leads into a first chat.
- **Code:** done. Evidence present: apps/mobile/app/(public)/onboarding.tsx:569; apps/mobile/app/(public)/onboarding.tsx:256
- **Where to find it:** First launch > Start chatting (labels found in the code)
- **Needs:** a fresh install

## S3.37 Guest experience and guest-to-account conversion.

- **Expected:** Without an account the user can try the product (guest/local use), and later sign up with their guest work carried over or still available.
- **Code:** done. Evidence moved: apps/mobile/app/(auth)/login.tsx:158 (quoted code not found in the file now); apps/mobile/src/features/settings/data-controls/localCloudSyncService.ts:28 (quoted code not found in the file now)
- **Where to find it:** First launch > Continue without downloading > chat in Local mode; later Settings > Data controls > Sync to AGI Cloud > Sync Local Chats to Cloud (labels found in the code)
- **Needs:** a fresh install for the guest step; a Cloud account for the sync step
