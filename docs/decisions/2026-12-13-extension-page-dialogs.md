# How the Chrome extension answers a website's own dialogs

Status: Current
Owner: Chrome surface
Last updated: 2026-12-13

Until this record the browser agent did not handle a website's native dialogs (`alert`, `confirm`,
`prompt`, `beforeunload`). While a dialog is open Chrome freezes the page, so a task stalled behind
any confirmation, and the agent was never told what the site asked. In a live run on the local CRM
fixture the agent then pressed "Delete contact" three times and reported that the button did not
work. This record applies D-2026-12-12-02 and D-2026-12-12-04
(`2026-12-12-extension-autonomous-auto.md`) to those dialogs. The engineering decision was taken by
the readiness team lead on 2026-12-13 and reviewed twice by an independent security reviewer.

## Decisions

- **D-2026-12-13-01.** A dialog's requirement starts from the class of the step that raised it, and
  the dialog's text can only make it stricter. Money in the text (a purchase, subscription, payment,
  bid, transfer, credits or coins, a currency or crypto amount, or a number beside a money verb) is a
  payment: the person's words never answer it and no earlier approval covers it. Any other confirm
  that contains a number and cannot be classified gets its own card.
- **D-2026-12-13-02.** An approval the person gave on the card for a step also covers the confirm
  that this exact step raises, once, in the same class, while the step's input is in flight. It never
  covers a money dialog, a dialog that both deletes and sends, a second question in the same step, or
  any dialog on a sensitive-class site, which always gets its own card. A request to delete in the
  person's own words answers that delete's confirm.
- **D-2026-12-13-03.** A question the step's own input did not raise (a timer or a delayed handler)
  is cancelled and reported, except that a step the person approved on a card may show one such late
  question on a card while the step is still running. The person decides it; words and Auto never do.
- **D-2026-12-13-04.** A `prompt` is never typed into by the agent. A control whose dialog was
  cancelled or declined is never pressed again in that run, by any route.
- **D-2026-12-13-05.** Dialog text is untrusted page content. It reaches the model fenced and
  encoded, never as the extension's own words, and each dialog and its answer is kept as its own step
  in the task's record. While the person has taken over, dialogs are left to them.

## Evidence

- Code: `apps/extension/src/features/computer-use/` (`pageDialogs.ts`, `approvalPolicy.ts`
  `dialogRequirement` and `triggerApprovalCoversDialog`, `agentLoop.ts`, `debuggerSession.ts`).
- Tests: `apps/extension/__tests__/computer-use-page-dialogs.test.ts`, run through the real approval
  gate.
- Live runs on the CRM fixture, 2026-12-13: a requested delete removed one record after one confirm;
  an unrequested delete asked once, and Skip left the record intact; a declined confirm's control was
  not pressed again.
