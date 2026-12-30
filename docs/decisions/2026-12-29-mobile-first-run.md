# The phone app's first run follows the website, and says each thing once

Status: Current
Owner: Founder
Last updated: 2026-12-29

On 2026-12-29 the founder saw the page "Keep Cloud work going when you're on the go" on an iPad, called it
unprofessional there and on the phone, and asked for two things: that page repaired, and "the entire
onboarding of our app" repaired, without duplication and in the look of the new website.

- **D-2026-12-29-04 The first run is two pages: the age, then one welcome page.** The welcome page holds the
  two ways to chat with one line each, the notice that this is an AI and can make mistakes, and the
  agreement to the Terms. "Continue with AGI Cloud" comes first and "Chat on this device" second, because
  a phone without a built-in model has nothing to try before a download of gigabytes, which is also the
  likely reason why a store reviewer found nothing to use. Nobody is asked to sign in for Local Mode, and it
  stays the mode of whoever closes sign-in. The model page appears only when a model has to be downloaded.
- **D-2026-12-29-05 Everything the app introduces by itself is one sheet.** Tasks, the Library tip, AGI Code's
  approval note and the App Lock offer share one shape: a sheet on a phone, a card on an iPad, over the screen the person is on.
  None has a page of its own, and none takes the whole screen.
- **D-2026-12-29-06 These pages take the website's paper, card, letters and buttons.** Their colours and
  corners are `agiMobileEntryColors` and `agiEntryRadii` in `packages/ui/design-tokens`, and the sign-in
  marks of Google, GitHub, Microsoft and Apple have one owner there for the website and the phone. System
  questions on Android are drawn in the same colours (`apps/mobile/native/android/withAGIDialogLook.cjs`).

## What this changes in older decisions

- D-2026-12-27-07 (the Expo app follows the website in its values only, no moved controls) stands for the
  rest of the app. The first run, sign-in and those introductions are the exception the founder asked
  for.
- D-2026-11-10-03: the welcome page draws the symbol in its header like the website, no longer at the size
  of the launch image. The symbol stays without a wordmark.
- D-2026-11-13-01: the Terms link and the notice that the assistant can make mistakes stay on the first run.

## What was said more than once, and where it is now

| Said before                                                           | Now                                                                  |
| --------------------------------------------------------------------- | -------------------------------------------------------------------- |
| The agreement to the Terms, in four wordings, and four footer links   | One sentence, on the welcome page and on sign-in, which each need it |
| What Cloud receives, on the welcome page and again before Cloud opens | One line on the welcome page, the full list one tap away             |
| Local or Cloud, on the welcome page, the setup page and in the chat   | On the welcome page; in the chat only when no model can answer       |
| A setup page that says a model is ready                               | No page: the chat opens                                              |
| Two headings and two ways to close on the Tasks page                  | One heading and one x                                                |

The line "Made by AGI Automation LLC, USA" left the welcome page; the company is named in Settings, About. The
App Lock offer takes its answer only from its own controls: a touch beside it does nothing, because a
refusal is kept.

The sentence about the Terms stays on two pages because an account needs its own agreement, and a person can
reach sign-in without passing the welcome page.

## Not decided here

The website's typeface is not in the app: its web files may not be converted, and the original app files are
a download the founder has not approved. The pages use the phone's own typeface until then.
