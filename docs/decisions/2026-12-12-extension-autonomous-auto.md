# The Chrome extension acts on its own in Auto, with two permission modes

Status: Current
Owner: Founder
Last updated: 2026-12-12

The founder's direction of 2026-12-12 on how often the Chrome extension stops to ask during a
browser task. Until this record the extension offered four modes (Ask first, Auto, Full access and
YOLO), and Auto, the default, still stopped before every form submit, send, post, upload, terms box,
unrequested download and tab close.

The founder's words, 2026-12-12: "I want it to be fully autonomous, that is what I want my extension
to be, not a tool to keep on asking questions, also check the permission modes of other extensions
and only keep few options."

Seen for this record on 2026-12-12, in each product's own panel or settings: Claude in Chrome
offers two modes in its composer, Manual ("asks before using new tools or opening new sites") and
Auto ("runs on its own and pauses to ask if anything looks unsafe"), with Auto selected; in the
same session Claude's Auto filled and submitted a practice job application, ticking its consent box,
without a question. Perplexity offers one setting, "Let Computer use your local browsers", shown as
"Ask for permission", plus a per-site list. Evidence:
`docs/specs/chrome-leader-parity/spec.md` and the owner's QA folder
(`competitor-extensions/40-modes/`).

## Decisions

- **D-2026-12-12-01 Two modes: Auto, the default, and Ask first.** The composer menu and Options
  offer Auto and Ask first only. Full access is removed; its stored value reads as Auto, which now
  asks before fewer steps than Full access did. YOLO stays as the unattended run mode that the
  `-yolo` and `--always-approve` composer commands start; it is shown only while it is the mode,
  never offered as a choice, and it still never takes a step that would ask.
- **D-2026-12-12-02 What Auto does on its own, and what still stops it.** Auto completes the task:
  it navigates, clicks, types, fills and submits forms, sends and posts, uploads a file the person
  attached, ticks the terms or consent a form needs, downloads a file that cannot run code, and opens,
  switches and closes its tabs, without a question. It still asks before a payment or a subscription,
  signing in, granting access, changing a permission, a step on a sensitive site (a bank, a health
  portal, an identity provider, a password manager or a local address), deleting, removing,
  unsubscribing, deactivating or cancelling something of the person's, a download that can run code
  or whose address cannot be read, a download a page pushes that the agent did not start, a tool the
  website supplies, and an input it cannot identify. It never completes a purchase and never types a
  password, a card number, a security code, a one-time code or a government identifier; those are
  handed to the person in every mode. Ask first confirms every step that acts. Text on a page never
  grants any of this. This replaces, in D-2026-12-09-12, the rules that a submitted form, a send, a
  terms box, an upload and an unrequested download ask in Auto.

- **D-2026-12-12-03 Releases accept the store's broad host warning.** The owner keeps all-sites
  access ("yes I want broad access, I want as much automatic as possible", 2026-12-12), as Claude,
  ChatGPT, Perplexity and Merlin hold it (each manifest read 2026-12-12). The publish script submits
  with warnings blocked, and when the store holds the submission only for `BROAD_HOST_USAGE` it
  resubmits once past it; any other warning still stops the release for a person. The review may take
  longer. This closes EXT-STORE-PUBLISH-BLOCKS-ON-WARNINGS-01; narrowing the content script
  (EXT-CONTENT-SCRIPT-ALL-SITES-01) is not required by it.

- **D-2026-12-12-04 Auto asks only before the steps the owner named, and the person's words can
  answer first.** The owner, later on 2026-12-12: "I need very less questions asked for something like
  payments, deletion, final submission, etc. apart from that I don't want anything asked to users",
  keeping as questions downloading programs, granting app access, signing in and bank and health
  sites, "but if the user already instructs that in his input that he is allowing to be fully
  autonomous, or submit, or download, or enter username, it's ok then." Auto therefore asks before a
  payment or subscription, deleting or cancelling something of the person's, the final send of a form
  or message (Submit, Send, Apply, Post or Enter in a message field; not Next, Continue or Save), a
  download that can run code, granting an app access or changing a permission, signing in, and any
  step on a sensitive-class site, and before nothing else (a website's own tool and an input it cannot
  identify now run). The person's own message answers the final send ("submit", "send", "apply"), a
  program download ("download ..."), signing in ("sign in", "enter my username"), app access
  ("connect", "authorize") or all of these and a sensitive site at once ("do it fully autonomously");
  a delete only by a request to delete (D-2026-12-09-12 keeps permanent removal on the person's
  explicit word); a payment, a purchase and a protected field never. Negations, questions and
  explanations answer nothing, a negation of a step anywhere in the message wins over "fully
  autonomous", and conditional or quoted wording ("if it looks fine, submit", an email that says
  "please submit") is not an answer. Nor is a step the person says they will take themselves ("I'll
  read it and send it", "leave it for me to submit"); it wins over "fully autonomous" as a negation
  does. A verb after "and" or "then" belongs to the subject of the clause it continues, so "I want to
  read it and submit it" is the person's step; a sentence that could mean either asks. A send on a banking site is a payment, so words never answer it.
  An independent review on 2026-12-12 found these gaps before release; each input is a regression test
  in `job-application-approvals.test.ts`. This replaces the final-send part of D-2026-12-12-02.

## Where it is enforced

`asksInAutoMode` in `apps/extension/src/features/computer-use/crucialActions.ts` lists what Auto
stops for; `ownWordsAllow` in `askBeforeActing.ts` reads the person's own words for an answer; `approvalRequirement` in `approvalPolicy.ts` marks a destructive control, a download that
can run code and a step on a sensitive-class site; `askBeforeActing.ts` owns the modes.
`ACCEPTED_STORE_WARNINGS` in `apps/extension/scripts/publish-chrome-web-store.mjs`, pinned by
`scripts/check-ci-guardrails.mjs`, holds the accepted store warning. Tests:
`auto-permission-mode.test.ts`, `job-application-approvals.test.ts`, `browser-approval-modes.test.ts`.
