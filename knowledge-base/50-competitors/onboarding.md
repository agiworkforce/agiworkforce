---
id: "COMP-onboarding"
type: "competitor-trace"
title: "Onboarding"
gemini_evidence_checked: "2026-12-07"
basis: "official competitor pages (Claude and ChatGPT saved 2026-11-22, Gemini and the added capabilities read 2026-12-07); AGI status from code inspection"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# Onboarding: competitors to requirements

Capabilities in this topic that Claude, ChatGPT or Gemini offer and the first catalogue of 2026-11-24 did not list. Added by the three-leader study of 2026-12-07.

**How the products divide this topic.** This topic did not exist in the first catalogue. Every capability here is study-added: competitor evidence only, with no AGI requirement or implementation trace yet.

Each capability below is traced: competitor evidence from Claude, ChatGPT and Gemini, AGI requirement, current implementation, gap, acceptance criteria, verification. Claude and ChatGPT behaviour comes from the pages saved 2026-11-22; Gemini behaviour, and every capability marked as added by the study, from official pages read on 2026-12-07. A capability that all three leaders have and AGI lacks or has only in part is marked **All three leaders have this: build now** (see [build-now.md](build-now.md)).

| ID | Capability | Claude | ChatGPT | Gemini | AGI today | Verified | Priority |
|---|---|---|---|---|---|---|---|
| [CAP-onboarding-01](#cap-onboarding-01) | Account sign-up options | unknown | yes | yes | unknown | not traced |  |
| [CAP-onboarding-02](#cap-onboarding-02) | Use without an account | unknown | partly | partly | unknown | not traced |  |
| [CAP-onboarding-03](#cap-onboarding-03) | Import memory from another assistant | yes | unknown | yes | unknown | not traced |  |
| [CAP-onboarding-04](#cap-onboarding-04) | Import chat history from another assistant | no | partly | yes | unknown | not traced |  |
| [CAP-onboarding-05](#cap-onboarding-05) | Starter prompts and example questions | partly | unknown | unknown | unknown | not traced |  |
| [CAP-onboarding-06](#cap-onboarding-06) | First-run screens and guided tips | unknown | unknown | unknown | unknown | not traced |  |
| [CAP-onboarding-07](#cap-onboarding-07) | Name, role or personalization questions at start | unknown | unknown | unknown | unknown | not traced |  |
| [CAP-onboarding-08](#cap-onboarding-08) | Free-plan limit explained at start | yes | unknown | unknown | unknown | not traced |  |

## CAP-onboarding-01 Account sign-up options

The ways a new person can create an account and any age or verification gate.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: unknown**
  - [https://support.claude.com/en/articles/8114491-get-started-with-claude](https://support.claude.com/en/articles/8114491-get-started-with-claude) (checked 2026-12-07): The getting-started page says users must be 18 or older and in a supported location but does not list sign-up methods or verification. Plans: all.
- **chatgpt.com: yes**
  - [https://help.openai.com/en/articles/10388702-phone-only-signups](https://help.openai.com/en/articles/10388702-phone-only-signups) (checked 2026-12-07): Eligible new users in some regions can sign up with a phone number only; phone verification is otherwise not generally required to create a ChatGPT account (per search summary of OpenAI help). Plans: all; region-dependent.
- **gemini.google.com: yes**
  - [https://support.google.com/gemini/answer/13278668](https://support.google.com/gemini/answer/13278668) (checked 2026-12-07): Sign in with a personal Google Account, or a work account on a qualifying Workspace edition (18+ for work accounts) or a school account an admin enabled; Family Link accounts cannot use the web app. Plans: Google Account.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-onboarding-02 Use without an account

What a signed-out visitor can do before creating an account.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: unknown**
  - [https://support.claude.com/en/articles/8114491-get-started-with-claude](https://support.claude.com/en/articles/8114491-get-started-with-claude) (checked 2026-12-07): No signed-out use is described on the getting-started page. Plans: n/a.
- **chatgpt.com logged out: partly**
  - [https://help.openai.com/en/articles/11909943](https://help.openai.com/en/articles/11909943) (checked 2026-12-07): The models help page states logged-out users cannot use the newest model; search summaries of OpenAI help add that signed-out chats are one conversation at a time and must be signed in to save. Plans: signed out.
- **gemini.google.com: partly**
  - [https://support.google.com/gemini/answer/13278668](https://support.google.com/gemini/answer/13278668) (checked 2026-12-07): Some features of the web app work without signing in; signing in unlocks more and saves history. Plans: signed out.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-onboarding-03 Import memory from another assistant

Bring saved personal context from a different AI product into the new one.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai web and Claude Desktop: yes**
  - [https://support.claude.com/en/articles/12123587-import-and-export-your-memory-from-claude](https://support.claude.com/en/articles/12123587-import-and-export-your-memory-from-claude) (checked 2026-12-07): Settings > Your Claude, Start import: paste the memory text another assistant exported and Claude stores it as memory entries; marked experimental. Plans: Free, Pro, Max, Ultra, Team and Enterprise.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/9295112-memory-for-chatgpt-team-faq](https://help.openai.com/en/articles/9295112-memory-for-chatgpt-team-faq) (checked 2026-12-07): The memory help covers moving memory between OpenAI workspaces only; no import from another vendor was found. Plans: Business.
- **Gemini app web, Android, iOS: yes**
  - [https://support.google.com/gemini/answer/16868299](https://support.google.com/gemini/answer/16868299) (checked 2026-12-07): Import memory by pasting another assistant's answer to a suggested prompt into Menu > profile > Import memory to Gemini; personal Google Accounts only, not work, school or supervised accounts. Plans: personal account.
  - [https://gemini.google/release-notes/](https://gemini.google/release-notes/) (checked 2026-12-07): Importing memories and chat history from other AI apps was released on 2026-03-26. Plans: personal account.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-onboarding-04 Import chat history from another assistant

Upload a conversation export from a different AI product so past chats appear in the new one.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: no**
  - [https://support.claude.com/en/articles/12123587-import-and-export-your-memory-from-claude](https://support.claude.com/en/articles/12123587-import-and-export-your-memory-from-claude) (checked 2026-12-07): The help center states importing conversation history from another AI provider is not possible; only memory transfers. Plans: all.
- **chatgpt.com: partly**
  - [https://help.openai.com/en/articles/9106926-transfer-exported-conversations-between-chatgpt-accounts](https://help.openai.com/en/articles/9106926-transfer-exported-conversations-between-chatgpt-accounts) (checked 2026-12-07): Exported conversations from one ChatGPT account can be uploaded to another as reference only (no memories, instructions or GPTs); no import from other vendors was found. Plans: all.
- **Gemini app: yes**
  - [https://support.google.com/gemini/answer/16868299](https://support.google.com/gemini/answer/16868299) (checked 2026-12-07): Chat history imports as a .zip upload under Import chats (up to 5 GB, up to five files a day, up to a day to finish) and the chats are saved in Activity. Plans: personal account; not Business, Enterprise or under 18.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-onboarding-05 Starter prompts and example questions

Example prompts offered to a new person to start with.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai Help Center: partly**
  - [https://support.claude.com/en/articles/8114491-get-started-with-claude](https://support.claude.com/en/articles/8114491-get-started-with-claude) (checked 2026-12-07): The getting-started page gives simple and complex example prompts and tips (start simple, be specific, iterate); in-product suggestion chips were not described. Plans: all.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10388702-phone-only-signups](https://help.openai.com/en/articles/10388702-phone-only-signups) (checked 2026-12-07): No first-run suggestion screen is described on the sign-up pages read. Plans: n/a.
- **gemini.google.com: unknown**
  - [https://support.google.com/gemini/answer/13278668](https://support.google.com/gemini/answer/13278668) (checked 2026-12-07): No first-run suggestions are described on the sign-in page. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-onboarding-06 First-run screens and guided tips

Screens or tips shown the first time someone opens the product.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: unknown**
  - [https://support.claude.com/en/articles/8114491-get-started-with-claude](https://support.claude.com/en/articles/8114491-get-started-with-claude) (checked 2026-12-07): The page describes the chat interface (the plus button, slash for options, model picker) but not first-run screens. Plans: n/a.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10388702-phone-only-signups](https://help.openai.com/en/articles/10388702-phone-only-signups) (checked 2026-12-07): First-run screens are not described. Plans: n/a.
- **gemini.google.com: unknown**
  - [https://support.google.com/gemini/answer/13278668](https://support.google.com/gemini/answer/13278668) (checked 2026-12-07): First-run screens are not described. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-onboarding-07 Name, role or personalization questions at start

The product asks for a name, job or preferences during first use to tailor answers.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: unknown**
  - [https://support.claude.com/en/articles/8114491-get-started-with-claude](https://support.claude.com/en/articles/8114491-get-started-with-claude) (checked 2026-12-07): The page points to personalization features as a next step but does not describe a first-run questionnaire. Plans: n/a.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10388702-phone-only-signups](https://help.openai.com/en/articles/10388702-phone-only-signups) (checked 2026-12-07): Not described. Plans: n/a.
- **gemini.google.com: unknown**
  - [https://support.google.com/gemini/answer/16868299](https://support.google.com/gemini/answer/16868299) (checked 2026-12-07): The import page describes memory import but not a first-run questionnaire. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-onboarding-08 Free-plan limit explained at start

New people are told how much they can use before an upgrade is needed.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai Help Center: yes**
  - [https://support.claude.com/en/articles/8114491-get-started-with-claude](https://support.claude.com/en/articles/8114491-get-started-with-claude) (checked 2026-12-07): The free plan has a session limit that resets every five hours and message limits vary with demand. Plans: Free.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10388702-phone-only-signups](https://help.openai.com/en/articles/10388702-phone-only-signups) (checked 2026-12-07): Not described on the sign-up pages read. Plans: n/a.
- **gemini.google.com: unknown**
  - [https://support.google.com/gemini/answer/13278668](https://support.google.com/gemini/answer/13278668) (checked 2026-12-07): Not described. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## Unresolved product choices

Decisions this topic needs from the owner. Nothing here has been decided.

- none listed

## Could not establish

- nothing listed
