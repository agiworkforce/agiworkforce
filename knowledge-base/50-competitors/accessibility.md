---
id: "COMP-accessibility"
type: "competitor-trace"
title: "Accessibility"
gemini_evidence_checked: "2026-12-07"
basis: "official competitor pages (Claude and ChatGPT saved 2026-11-22, Gemini and the added capabilities read 2026-12-07); AGI status from code inspection"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# Accessibility: competitors to requirements

Capabilities in this topic that Claude, ChatGPT or Gemini offer and the first catalogue of 2026-11-24 did not list. Added by the three-leader study of 2026-12-07.

**How the products divide this topic.** This topic did not exist in the first catalogue. Every capability here is study-added: competitor evidence only, with no AGI requirement or implementation trace yet.

Each capability below is traced: competitor evidence from Claude, ChatGPT and Gemini, AGI requirement, current implementation, gap, acceptance criteria, verification. Claude and ChatGPT behaviour comes from the pages saved 2026-11-22; Gemini behaviour, and every capability marked as added by the study, from official pages read on 2026-12-07. A capability that all three leaders have and AGI lacks or has only in part is marked **All three leaders have this: build now** (see [build-now.md](build-now.md)).

| ID | Capability | Claude | ChatGPT | Gemini | AGI today | Verified | Priority |
|---|---|---|---|---|---|---|---|
| [CAP-accessibility-01](#cap-accessibility-01) | Published accessibility conformance report | yes | unknown | unknown | unknown | not traced |  |
| [CAP-accessibility-02](#cap-accessibility-02) | Screen reader support | yes | unknown | partly | unknown | not traced |  |
| [CAP-accessibility-03](#cap-accessibility-03) | Keyboard-only operation without traps | yes | unknown | unknown | unknown | not traced |  |
| [CAP-accessibility-04](#cap-accessibility-04) | Plain-text screen reader mode in the terminal agent | yes | unknown | unknown | unknown | not traced |  |
| [CAP-accessibility-05](#cap-accessibility-05) | Dyslexia-friendly or alternative interface fonts | yes | unknown | unknown | unknown | not traced |  |
| [CAP-accessibility-06](#cap-accessibility-06) | Light, dark and system themes | yes | unknown | yes | unknown | not traced |  |
| [CAP-accessibility-07](#cap-accessibility-07) | Enlarged system text and reflow on phones | yes | unknown | unknown | unknown | not traced |  |
| [CAP-accessibility-08](#cap-accessibility-08) | Reduced-motion respect | partly | unknown | unknown | unknown | not traced |  |
| [CAP-accessibility-09](#cap-accessibility-09) | Read responses aloud | unknown | unknown | yes | unknown | not traced |  |
| [CAP-accessibility-10](#cap-accessibility-10) | Audio description of the camera view | unknown | unknown | yes | unknown | not traced |  |
| [CAP-accessibility-11](#cap-accessibility-11) | Voice dictation as an input method | unknown | unknown | yes | unknown | not traced |  |
| [CAP-accessibility-12](#cap-accessibility-12) | Closed captions and language coverage | partly | unknown | partly | unknown | not traced |  |

## CAP-accessibility-01 Published accessibility conformance report

A dated VPAT or accessibility conformance report for the product's apps.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude.ai Enterprise web, iOS, Android, Claude Code CLI: yes**
  - [https://trust.anthropic.com/updates](https://trust.anthropic.com/updates) (checked 2026-12-07): The Trust Center lists reports for Claude.ai Enterprise web (Apr 2026, replacing Dec 2025 which targeted WCAG 2.2 A and AA), Enterprise iOS (May 2026), Enterprise Android (May 2026) and Claude Code CLI (Oct 2026, WCAG 2.2 A and AA); none covers desktop apps. Plans: Enterprise reports; consumer plans not separately stated.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No OpenAI accessibility statement or VPAT was found by search of OpenAI's own domains; only community reports of screen-reader problems exist. Plans: n/a.
- **Gemini app: unknown**
  - [https://support.google.com/gemini/answer/18365638](https://support.google.com/gemini/answer/18365638) (checked 2026-12-07): Google's help describes Gemini accessibility features but no Gemini app conformance report was found in the pages searched. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-accessibility-02 Screen reader support

A stated level of support for VoiceOver, TalkBack, NVDA or JAWS in the product's apps.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai web, iOS, Android, Claude Code: yes**
  - [https://trust.anthropic.com/updates](https://trust.anthropic.com/updates) (checked 2026-12-07): Reports say web prompts, responses and menus are exposed with semantic structure and visualizations are labeled, iOS announces screen titles for VoiceOver, Android has better TalkBack labels, and the CLI was tested with VoiceOver and NVDA. Plans: Enterprise reports.
- **chatgpt.com and apps: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No official statement was found; the OpenAI developer forum has user reports of JAWS and TalkBack problems that are not documentation. Plans: n/a.
- **Gemini app on Android: partly**
  - [https://support.google.com/gemini/answer/18365638](https://support.google.com/gemini/answer/18365638) (checked 2026-12-07): Guided Vision in Gemini Live can be started from TalkBack's menu; the Gemini app's own screen reader support statement was not found. Plans: rolling out slowly.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-accessibility-03 Keyboard-only operation without traps

Every control can be reached and used by keyboard with managed focus.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai web and Android: yes**
  - [https://trust.anthropic.com/updates](https://trust.anthropic.com/updates) (checked 2026-12-07): The April 2026 web report says keyboard traps were resolved with operation across major UI components and managed focus; the May 2026 Android report removes keyboard traps. Plans: Enterprise reports.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No official statement; only community bug reports about arrow and page keys not scrolling. Plans: n/a.
- **gemini.google.com: unknown**
  - [https://support.google.com/gemini/answer/13666746](https://support.google.com/gemini/answer/13666746) (checked 2026-12-07): No keyboard accessibility statement appears on the help pages read. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-accessibility-04 Plain-text screen reader mode in the terminal agent

The terminal agent can render linear text without borders or animation for screen readers.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude Code CLI: yes**
  - [https://trust.anthropic.com/updates](https://trust.anthropic.com/updates) (checked 2026-12-07): The October 2026 report describes plain, linear text with numbered lists for menus and prompts and short status announcements. Plans: all with Claude Code.
- **Codex CLI: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No terminal accessibility statement found. Plans: n/a.
- **Antigravity CLI: unknown**
  - [https://antigravity.google/docs/getting-started/](https://antigravity.google/docs/getting-started/) (checked 2026-12-07): The CLI offers color scheme, Alt-Screen or Inline rendering, Vim mode and status-line options; no screen reader mode is named. Plans: all.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-accessibility-05 Dyslexia-friendly or alternative interface fonts

A setting to pick a readable font for the interface or responses.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai web, iOS response font: yes**
  - [https://support.claude.com/en/articles/8887527-customizing-your-appearance-settings](https://support.claude.com/en/articles/8887527-customizing-your-appearance-settings) (checked 2026-12-07): Settings > Appearance offers interface fonts Default, Anthropic Sans, System, OpenDyslexic and Atkinson Hyperlegible Next, and a response font; iOS offers a response-font choice. Plans: not tier-limited on the page.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No font setting is documented on pages read. Plans: n/a.
- **gemini.google.com: unknown**
  - [https://support.google.com/gemini/answer/13666746](https://support.google.com/gemini/answer/13666746) (checked 2026-12-07): No font setting is documented on pages read. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-accessibility-06 Light, dark and system themes

The user chooses a color theme or follows the device.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: yes**
  - [https://support.claude.com/en/articles/8887527-customizing-your-appearance-settings](https://support.claude.com/en/articles/8887527-customizing-your-appearance-settings) (checked 2026-12-07): Settings > Appearance > Theme offers System, Light or Dark. Plans: not tier-limited.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No theme page read today. Plans: n/a.
- **Gemini app: yes**
  - [https://gemini.google/release-notes/](https://gemini.google/release-notes/) (checked 2026-12-07): A dark theme shipped on 2023-05-10 (no later theme page read; high contrast not documented). Plans: all.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-accessibility-07 Enlarged system text and reflow on phones

The phone apps follow the device's larger text settings and reflow.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude iOS and Android (Enterprise reports): yes**
  - [https://trust.anthropic.com/updates](https://trust.anthropic.com/updates) (checked 2026-12-07): The iOS report says interactive elements meet minimum target sizes and enlarged text is better supported; the Android report notes improved content reflow and contrast. Plans: Enterprise reports.
- **ChatGPT mobile: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No statement found. Plans: n/a.
- **Gemini mobile: unknown**
  - [https://support.google.com/gemini/answer/18365638](https://support.google.com/gemini/answer/18365638) (checked 2026-12-07): No statement found on the page read. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-accessibility-08 Reduced-motion respect

The interface honours the operating system's reduce-motion setting.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude Admin Console: partly**
  - [https://claude.com/docs/government/changelog](https://claude.com/docs/government/changelog) (checked 2026-12-07): The government changelog notes improvements for reduce-motion and screen-reader users in the Admin Console (search summary); consumer apps are not covered. Plans: Claude for Government.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No statement found. Plans: n/a.
- **Gemini app: unknown**
  - [https://support.google.com/gemini/answer/18365638](https://support.google.com/gemini/answer/18365638) (checked 2026-12-07): No statement found. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-accessibility-09 Read responses aloud

The product speaks a written answer.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: unknown**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): Voice conversations on Apple Watch were added 2026-12-01, but a read-aloud control for written replies was not described on pages read. Plans: all plans for the watch voice.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No official read-aloud page read today. Plans: n/a.
- **Gemini app: yes**
  - [https://gemini.google/release-notes/](https://gemini.google/release-notes/) (checked 2026-12-07): Reading responses aloud launched on 2023-07-13 in over 40 languages. Plans: all.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-accessibility-10 Audio description of the camera view

Spoken help describing what the camera sees for blind or low-vision people.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude mobile: unknown**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): No camera description feature appears among the latest entries. Plans: n/a.
- **ChatGPT mobile: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No page read today. Plans: n/a.
- **Gemini Live, Android: yes**
  - [https://support.google.com/gemini/answer/18365638](https://support.google.com/gemini/answer/18365638) (checked 2026-12-07): Guided Vision gives audio descriptions and framing feedback while sharing the camera; start it from Settings, an accessibility shortcut or TalkBack's three-finger menu; it is rolling out slowly and is not a navigation aid. Plans: no plan stated.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-accessibility-11 Voice dictation as an input method

Speaking replaces typing in any app or in the chat box.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude desktop: unknown**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): No dictation feature among the latest 20 entries read. Plans: n/a.
- **ChatGPT: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No page read today. Plans: n/a.
- **Gemini desktop app (Mac): yes**
  - [https://support.google.com/gemini/answer/17011627](https://support.google.com/gemini/answer/17011627) (checked 2026-12-07): Speak to Window (hold fn or tap fn twice) dictates at the cursor and refines selected text; the release note of 2026-07-29 tags it as accessibility. Plans: Google Account.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-accessibility-12 Closed captions and language coverage

Captions for audio features and the languages the product works in, including right-to-left languages.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: partly**
  - [https://support.claude.com/en/articles/8114491-get-started-with-claude](https://support.claude.com/en/articles/8114491-get-started-with-claude) (checked 2026-12-07): Claude is strongest in English and performs well in many common languages; captions and right-to-left layout are not described. Plans: all.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): No page read today. Plans: n/a.
- **Gemini app and Gemini in Chrome: partly**
  - [https://support.google.com/gemini/answer/16283624](https://support.google.com/gemini/answer/16283624) (checked 2026-12-07): Gemini in Chrome needs a supported device language and offers closed captions (restricted for under 18s); the app's right-to-left layout is not described. Plans: select regions.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## Unresolved product choices

Decisions this topic needs from the owner. Nothing here has been decided.

- none listed

## Could not establish

- nothing listed
