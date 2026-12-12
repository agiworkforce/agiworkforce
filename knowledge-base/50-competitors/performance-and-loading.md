---
id: "COMP-performance-and-loading"
type: "competitor-trace"
title: "Performance and loading"
gemini_evidence_checked: "2026-12-07"
basis: "official competitor pages (Claude and ChatGPT saved 2026-11-22, Gemini and the added capabilities read 2026-12-07); AGI status from code inspection"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# Performance and loading: competitors to requirements

Capabilities in this topic that Claude, ChatGPT or Gemini offer and the first catalogue of 2026-11-24 did not list. Added by the three-leader study of 2026-12-07.

**How the products divide this topic.** This topic did not exist in the first catalogue. Every capability here is study-added: competitor evidence only, with no AGI requirement or implementation trace yet.

Each capability below is traced: competitor evidence from Claude, ChatGPT and Gemini, AGI requirement, current implementation, gap, acceptance criteria, verification. Claude and ChatGPT behaviour comes from the pages saved 2026-11-22; Gemini behaviour, and every capability marked as added by the study, from official pages read on 2026-12-07. A capability that all three leaders have and AGI lacks or has only in part is marked **All three leaders have this: build now** (see [build-now.md](build-now.md)).

| ID | Capability | Claude | ChatGPT | Gemini | AGI today | Verified | Priority |
|---|---|---|---|---|---|---|---|
| [CAP-performance-and-loading-01](#cap-performance-and-loading-01) | Public status page with per-feature components | yes | yes | partly | unknown | not traced |  |
| [CAP-performance-and-loading-02](#cap-performance-and-loading-02) | Subscribe to incident updates | yes | partly | partly | unknown | not traced |  |
| [CAP-performance-and-loading-03](#cap-performance-and-loading-03) | Long task keeps running and notifies when done | partly | unknown | yes | unknown | not traced |  |
| [CAP-performance-and-loading-04](#cap-performance-and-loading-04) | Steer or interrupt a task while it runs | unknown | yes | yes | unknown | not traced |  |
| [CAP-performance-and-loading-05](#cap-performance-and-loading-05) | Visible progress while thinking, searching and running tools | unknown | partly | unknown | unknown | not traced |  |
| [CAP-performance-and-loading-06](#cap-performance-and-loading-06) | Stop generating and resume after interruption | unknown | unknown | unknown | unknown | not traced |  |
| [CAP-performance-and-loading-07](#cap-performance-and-loading-07) | Progress display for image and video generation | unknown | unknown | unknown | unknown | not traced |  |
| [CAP-performance-and-loading-08](#cap-performance-and-loading-08) | Offline or poor-network behaviour | unknown | unknown | partly | unknown | not traced |  |

## CAP-performance-and-loading-01 Public status page with per-feature components

A public page shows current state and history for named parts of the product.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **status.claude.com: yes**
  - [https://status.claude.com/](https://status.claude.com/) (checked 2026-12-07): Components include claude.ai, Claude Code, Claude Cowork and the API with 90-day uptime and an incident list. Plans: public.
- **status.openai.com: yes**
  - [https://status.openai.com/](https://status.openai.com/) (checked 2026-12-07): ChatGPT has 16 components (Conversations, Login, Voice mode, Deep Research and others) next to API and Codex groups, with per-component uptime for Sep to Dec 2026. Plans: public.
- **Google Workspace Status Dashboard: partly**
  - [https://www.google.com/appsstatus/dashboard/](https://www.google.com/appsstatus/dashboard/) (checked 2026-12-07): The Workspace dashboard lists Gemini, Gemini Admin Console and Gemini Notebook; no separate consumer Gemini app status page is referenced. Plans: public.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-performance-and-loading-02 Subscribe to incident updates

Users can be notified of outages by email, feed or webhook.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **status.claude.com: yes**
  - [https://status.claude.com/](https://status.claude.com/) (checked 2026-12-07): Subscriptions by email, SMS, Slack, Microsoft Teams, webhook and RSS or Atom. Plans: public.
- **status.openai.com: partly**
  - [https://status.openai.com/](https://status.openai.com/) (checked 2026-12-07): A Subscribe to updates option exists; the page does not state its channels. Plans: public.
- **Workspace Status Dashboard: partly**
  - [https://www.google.com/appsstatus/dashboard/](https://www.google.com/appsstatus/dashboard/) (checked 2026-12-07): RSS (Atom) and JSON history and catalog feeds are offered; email is not mentioned. Plans: public.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-performance-and-loading-03 Long task keeps running and notifies when done

A long job continues in the background and the user is alerted on completion.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **Claude with MCP and Code on the web: partly**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): MCP tool calls can start background tasks in new chats and in Claude Code on the web (2026-11-24); a completion notification was not described in the entries read. Plans: not stated.
- **ChatGPT Deep Research: unknown**
  - [https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt](https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt) (checked 2026-12-07): Progress can be followed and the run interrupted; the snippet read does not describe background running or a completion notification. Plans: not stated.
- **Gemini app Deep Research and Tasks: yes**
  - [https://support.google.com/gemini/answer/15719111](https://support.google.com/gemini/answer/15719111) (checked 2026-12-07): Deep Research keeps running while you do other things and the mobile app sends a device notification when the report is ready (Workspace version emails you). Plans: not stated.
  - [https://gemini.google/release-notes/](https://gemini.google/release-notes/) (checked 2026-12-07): Tasks run in the background with results sent as notifications and became free for many users on 2026-11-17. Plans: Free for many.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-performance-and-loading-04 Steer or interrupt a task while it runs

The user can redirect or stop a running long task without starting over.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: unknown**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): Not described in the entries read. Plans: n/a.
- **ChatGPT Deep Research: yes**
  - [https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt](https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt) (checked 2026-12-07): A running research can be interrupted to refine its focus or source access. Plans: not stated.
- **Gemini app Tasks: yes**
  - [https://gemini.google/release-notes/](https://gemini.google/release-notes/) (checked 2026-12-07): On 2026-11-17 Gemini added texting it to hand off and steer tasks mid-run; Mac computer use tasks need per-action approval. Plans: Free for many.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-performance-and-loading-05 Visible progress while thinking, searching and running tools

The interface shows what the assistant is doing before the final answer.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: unknown**
  - [https://support.claude.com/en/articles/8114491-get-started-with-claude](https://support.claude.com/en/articles/8114491-get-started-with-claude) (checked 2026-12-07): The page mentions an extended-thinking toggle but no description of the progress display. Plans: n/a.
- **ChatGPT Deep Research: partly**
  - [https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt](https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt) (checked 2026-12-07): Progress can be followed as research runs; the ordinary chat thinking display was not read. Plans: not stated.
- **gemini.google.com: unknown**
  - [https://support.google.com/gemini/answer/15719111](https://support.google.com/gemini/answer/15719111) (checked 2026-12-07): The Deep Research page describes the finished report and notification, not the live progress display. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-performance-and-loading-06 Stop generating and resume after interruption

A stop control halts a reply and a dropped reply can continue.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: unknown**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): Not described in the entries read. Plans: n/a.
- **chatgpt.com: unknown**
  - [https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt](https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt) (checked 2026-12-07): Only Deep Research interruption is documented on pages read. Plans: n/a.
- **gemini.google.com: unknown**
  - [https://support.google.com/gemini/answer/15719111](https://support.google.com/gemini/answer/15719111) (checked 2026-12-07): Not described; Esc stops a Speak to Window session on the Mac app. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-performance-and-loading-07 Progress display for image and video generation

Waiting states while media is generated.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai: unknown**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): Not described. Plans: n/a.
- **chatgpt.com: unknown**
  - [https://status.openai.com/](https://status.openai.com/) (checked 2026-12-07): Status page lists image-related API components but no loading-state description. Plans: n/a.
- **Gemini app: unknown**
  - [https://gemini.google/release-notes/](https://gemini.google/release-notes/) (checked 2026-12-07): Release notes announce conversational video creation and editing (Gemini Omni, 2026-05-19) without describing the waiting display. Plans: n/a.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## CAP-performance-and-loading-08 Offline or poor-network behaviour

What the app does without a connection or on a weak one.

**Competitor evidence** (Claude and ChatGPT: pages saved 2026-11-22; evidence lines of this capability were read 2026-12-07)

- **claude.ai and apps: unknown**
  - [https://claude.com/changelog](https://claude.com/changelog) (checked 2026-12-07): Not described. Plans: n/a.
- **chatgpt.com and apps: unknown**
  - [https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) (checked 2026-12-07): Not described. Plans: n/a.
- **Gemini Mac app: partly**
  - [https://support.google.com/gemini/answer/17011627](https://support.google.com/gemini/answer/17011627) (checked 2026-12-07): The Mac app requires a stable internet connection; no offline mode is described. Plans: Google Account.

**AGI status as of no trace date: unknown.** Basis: not traced: the study found this capability after the 2026-11-24 trace and no AGI code was read for it.

**AGI requirement.** Not yet written: the first catalogue did not list this capability. Write the requirement, acceptance criteria and verification when it is planned.

## Unresolved product choices

Decisions this topic needs from the owner. Nothing here has been decided.

- none listed

## Could not establish

- nothing listed
