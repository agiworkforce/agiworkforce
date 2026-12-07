---
id: "DOC-70-qa-frontend-audit-claude-code-prompts"
type: "qa"
title: "Claude Code prompts for what is still open on Web"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
---
# Claude Code prompts for what is still open on Web

Written: 2026-11-26, after the final Web pass on branch `qa/web` (worktree `~/.cache/agi-audit/worktrees/qa-web`).

Paste one prompt per Claude Code session. Each prompt stands on its own. Run them from the `qa-web` worktree, never from `~/Desktop/agiworkforce`.

## Rules every prompt carries

Paste this block at the top of each prompt:

```text
Work in ~/.cache/agi-audit/worktrees/qa-web on branch qa/web. Read AGENTS.md and CLAUDE.md first and obey them.

Before you touch anything:
- Never open, call or change production.
- Never push, deploy or tag.
- Local test accounts and synthetic data only.
- Run heavy jobs (builds, typecheck, full suites) one at a time through scripts/dev/heavy-job.sh, and scoped tests through scripts/dev/light-job.sh.

How to build and check:
- Build and start the local app with:
  knowledge-base/70-qa/setup/web-local-kit/server.sh stop
  scripts/dev/heavy-job.sh knowledge-base/70-qa/setup/web-local-kit/install-build.sh skip-install
  knowledge-base/70-qa/setup/web-local-kit/server.sh start 4
- The app is then at http://localhost:3000.
- A fix counts only when you have seen it work in that running app. Reproduce the problem first, fix it, rebuild, then see it fixed.
- Save screenshots under knowledge-base/70-qa/evidence/web/<date>-<topic>/.

How to commit:
- One focused commit per fix, lower-case conventional subject.
- Commits carry only the owner's name: no Co-Authored-By, no tool or AI lines.

When you finish:
- Add a line to knowledge-base/70-qa/results/web/coverage.md.
- Say what you saw in the app.
```

---

## 1. A hand-granted plan stops working when its period date passes (MANUAL-PLAN-PERIOD)

```text
Problem:
- A paid plan granted by hand (manual billing, no Stripe subscription) is refused once its current_period_end passes.
- Nothing ever rolls that period forward. Only the Stripe webhook and the mobile store services do.

The full root cause and a reviewed fix design are in knowledge-base/70-qa/defects/root-causes/MANUAL-PLAN-PERIOD.md. Follow that design:
- give hand-granted active plans a rolling monthly period at read time (resolveGrantedPlanPeriod plus a SubscriptionService.resolvePeriod used by the chat gate and the usage summary);
- fix the usage summary hiding a real lapse.

Reproduce:
- Make a fresh local test user with knowledge-base/70-qa/setup/web-local-kit/make-free-user.sh.
- Grant it a manual paid plan in the local database agi_qa_web_1125, with current_period_end in the past.
- Sign in with the dev code and send a chat. Today it is refused with "Your plan's billing period ended…".

After the fix:
- The same account chats.
- Settings > Usage shows the rolled period.
- A Stripe-backed plan whose period really lapsed is still refused, and shows the notice added in commit 743a53a914, not a raw error.

Add unit tests for the period roll.
```

## 2. Free users see no Work switch and no reason (WORK-FREE-AND-RELOAD)

```text
Problem, seen 2026-11-26:
- A Free account on /chat has no Chat/Work switch at all, and nothing says Work exists on paid plans.
- The project page's Work tab promises a switch that is not there.

Root cause and design: knowledge-base/70-qa/defects/root-causes/WORK-FREE-AND-RELOAD.md. Follow parts 2.1 and 2.2:
- show a locked Work segment on Free and Basic;
- clicking it opens the existing upgrade dialog (handleOpenUpgradeDialog) with one line on what Work does;
- correct the project Work tab copy.
Parts 2.4 and 2.5 (an approval resume overwriting the user's message, a stale plan card after reload) are in the same file. Do them too, with tests.

Check in the app:
- as the Free test account agi-qa-web-free1125+clerk_test@example.com;
- and as the Premium account (Work must behave as today).
```

## 3. Voice mode with the microphone denied exits silently (VOICE-MIC)

```text
Problem, seen 2026-11-26: on /chat, clicking "Start voice mode" without microphone access shows nothing at all.

Cause:
- Voice start creates a conversation, then asks for the mic.
- On failure the catch in features/chat/hooks/use-voice-session.ts discards the new conversation first.
- So destinationIsCurrent() is false, and it throws before dispatching the failure message.

Design, with exact edits: knowledge-base/70-qa/defects/root-causes/VOICE-MIC.md, section 3:
- add discardedConversationId;
- let destinationIsCurrent accept the discarded id;
- route before delete in handleVoiceDiscardConversation;
- add the two clearer mic messages in live-voice-session.ts.
Add the tests in its section 4.

Verify with section 5 of that file. Use a real Chrome profile with the site's microphone set to Block: headless Chrome does not return NotAllowedError, it just shows nothing. Ask the owner before changing his browser settings.
```

## 4. The first turn of a new cloud coding task is cancelled (CLOUD-CODE-FIRST-TURN)

```text
Problem:
- Starting a new task from /code creates the session, router.push()es to /code/<id>, then POSTs the turn.
- The remount aborts that request about 1 s after start.
- The session stays blank until a reload, and a user Stop is labelled as a provider error.

Root cause and reviewed design: knowledge-base/70-qa/defects/root-causes/CLOUD-CODE-FIRST-TURN.md. Follow section 3:
- detach the turn from the request in lib/services/cloud-code-turn-transport.ts and cloud-code-agent-loop.ts;
- make features/code/CloudCodePage.tsx watch the stored turn;
- stop calling a user Stop a provider error.
Add the regression tests in section 4.

A live check needs the GitHub App, which is not set up locally. Write the code and tests. Then tell the owner exactly which local GitHub App settings are needed to see it run. Do not create a GitHub App on his account yourself.
```

## 5. A stopped artifact still looks finished (ARTIFACT-AFTER-STOP, the rest)

```text
Already fixed in commit 0288a2a4d9: the raw HTML no longer shows in the chat after Stop or a reload.

Still wrong, seen 2026-11-26:
- After asking "Make an HTML page with a working calculator as an artifact", pressing Stop and reloading, the message shows "Created a file" and a normal "Desk Calculator · Artifact" card.
- Nothing says the artifact is partial.
- The step row reads "Writing response" with an empty box.

Design: knowledge-base/70-qa/defects/root-causes/ARTIFACT-AFTER-STOP.md, sections 3a and 3b:
- a store action that re-sets the partial flag on a cold open when the message's last fence never closed;
- the hook change, so the existing interrupted-artifact notice (MessageBubble testid interrupted-artifact-notice) and the partial card show after a reload too.
Also stop showing the "Created a file" row for an artifact that was interrupted.

Test file to extend: features/chat/components/messages/__tests__/MessageBubble.interruptedArtifact.test.tsx.
```

## 6. Work panel title repeats the whole prompt

```text
In Work mode, the Work panel's title is the user's full prompt, for example "Make a CSV file listing three fruits with their prices: apple 1.20, banana 0.90, cherry 2.10." (seen 2026-11-26). It should be a short task title, the same one the sidebar shows for the chat ("CSV file of fruit prices").

Find where the Work panel heading is set (search features/agi-work and features/chat for the panel header) and use the conversation title or the plan's title. Until a title exists, fall back to a truncated first line.

Check in the app with that prompt in Work mode.
```

## 7. Screen reader text disagrees with the screen after Stop

```text
After pressing Stop on a streaming answer, the screen shows "Response stopped." with Try again.

The page's hidden live region instead says:
- "Response cancelled. Partial response saved.";
- and "Agent activity stopped";
- and it repeats the last lines of the answer a second time.
A screen reader hears different words from what is shown, and hears the answer twice.

Find the announcer (search for "Partial response saved" and the aria-live regions in features/chat). Make it use the same words as the visible notice ("Response stopped."), announce once, and not re-announce answer text.

Check with Playwright by reading the live region text after Stop. Run the axe checks in knowledge-base/70-qa/evidence/tmp or /tmp/axe-run.mjs if present.
```

## 8. A lapsed paid plan: check the new notice in the app (LIMIT-DENIAL-RAW)

```text
Commit 743a53a914 added billing_period_not_renewed to MANAGED_QUOTA_BLOCKS in packages/contracts/types/src/billing-catalog.ts, so the web client should show a notice instead of a raw error. It is unit-tested but has not been seen in the app.

How to check:
1. On a local test user with a Stripe-style paid plan whose current_period_end is in the past (local DB only), send a chat.
2. Confirm the composer shows the notice with one working button: Manage billing, or Contact support on a plan with no Stripe subscription.
3. Confirm there is no "Response failed", no "Error:" prefix and no red Retry banner.

If the button is missing, follow knowledge-base/70-qa/defects/root-causes/LIMIT-DENIAL-RAW.md.
```

## 9. Slow first words on Auto with reasoning (SLOW-FIRST-WORDS)

```text
On the default (model name) (Direct), first words arrive in about a second (checked 2026-11-26).

The open case is Auto with reasoning on Premium: earlier the reasoning label and the answer arrived together after 4 to 8 s. The cause is that the reasoning summary is held until the first answer word. Design: knowledge-base/70-qa/defects/root-causes/SLOW-FIRST-WORDS.md, section 3.

Steps:
1. Measure first. Pick Auto, ask a one-line question five times, and record the time to the first visible reasoning text and to the first answer word.
2. Fix only if the first reasoning text still waits for the answer. Keep failover and the output-limit retry intact.
```

## 10. Image edit on Premium: confirm it keeps the picture (IMAGE-EDIT-AND-LIMIT)

```text
The composer and ImageGenerationCard now check supports_edit before editing. The run that showed a full regeneration on edit has not been repeated.

Steps:
1. On the Premium account, create an image of a red bicycle by a blue wall.
2. Ask to "make the wall green".
3. Confirm the bicycle and composition stay the same and only the wall changes. If the selected model cannot edit, the card must say so and offer an edit-capable model.
4. Then check the limit path in section 1 of knowledge-base/70-qa/defects/root-causes/IMAGE-EDIT-AND-LIMIT.md: at the credit limit an image send must show the limit notice, not an empty reply.
5. Fix per that file if either fails.
```

## 11. Small leftovers from the screen pass

```text
Fix these and check each in the running app (coverage rows are in knowledge-base/70-qa/results/web/coverage.md):
a. Row 41: the workspace audit table scrolls sideways at 1440 px wide. Fit it: wrap or truncate long cells with a tooltip.
b. Row 46: two controls are under 44 px touch targets. Find them with the keyboard and focus check in that row's evidence folder.
c. Chat pages log a 404 for a resource on load (seen 2026-11-26 in the search and browser runs). Find the URL from the network log and remove or fix the request.
d. Row 45: Deep Research logs two failed requests in the console. Find and fix them.
e. Row 33: Publish makes an artifact public in one click. Add a confirm step that says who can see it, unless the owner says otherwise.
```

---

## Feature work, not defects (only when the owner says build)

### A. Skills the way Claude uses them

```text
Read knowledge-base/70-qa/frontend-audit/OFFICE_SKILLS_REFERENCE.md.

Then:
1. List every product file skill (name and description) on every tool-capable web turn instead of only keyword matches, with descriptions rewritten as clear triggers.
2. Keep the format auto-load from commit cd9162bc49 as a fallback for models that do not call tools reliably.
3. Copy each skill's folder into the E2B sandbox so its scripts can run.
4. Then grow docx, pptx, xlsx and pdf into code-first skills with a render-and-inspect loop and recalculation checks, as section 4 of that file describes.
Building the E2B template on the owner's account needs his yes.
```

### B. Plugins that do more than add skills

```text
Plugin manifests (packages/contracts/types/src/plugins.ts) already declare commands, agents, mcpServers, apps and dependencies, and the directory inspects hooks. On web only a plugin's skills take effect.

Wire the rest into chat:
- a plugin's commands appear in the / menu;
- its MCP servers are offered as tools after the user connects them;
- its agents can be selected;
- its hooks run, with the permission review that 0232_plugin_package_signing_and_permission_review.sql started.
The declared capabilities must become enforced before any of this ships.
```

### C. Suggestion chips and install cards under answers

```text
Under a finished answer, show at most one follow-up chip and one install card, as Claude does:
- a chip such as "Create a spreadsheet" sends a short prompt with skill_name set;
- a card offers a connector, plugin pack, skill, desktop app or Chrome extension the user does not have, with Install and dismiss.
Only after streaming ends. Never for something installed. Remember a dismissal per chat.
Reuse ConnectorSuggestionCard and officeFormatsForTurn in apps/web/app/api/llm/v1/chat/completions/lib/skill-offer.ts.
```
