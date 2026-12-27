# Chrome Web Store Publish Runbook

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

The defect gate was added on 2026-12-26. The rest was last read on
2026-12-12.

Canonical procedure for creating the store item once and releasing every
version after it.

## Release boundary

- Release tags use `v-ext-<semver>` and must match both `apps/extension/package.json` and `apps/extension/manifest.json`.
- `.github/workflows/release-chrome-extension.yml` builds the exact tagged commit, verifies one ZIP, and transfers that artifact to the protected publish job. It never rebuilds after approval.
- Chrome Web Store API v2 publication uses a linked Google Cloud service account and GitHub workload-identity federation. Do not add a service-account JSON key, OAuth client secret, refresh token, or access token to repository secrets or environment files.
- The API cannot create an item: the first version is uploaded in the Developer Dashboard, and the Store listing and Privacy tabs are completed there before the API can publish. Visibility and the one-time service-account link are Dashboard operations too.
- Every upload must carry a higher version than the one before it, including the first-draft upload below.

References (read 2026-11-11):

- <https://developer.chrome.com/docs/webstore/using-api>
- <https://developer.chrome.com/docs/webstore/service-accounts>
- <https://developer.chrome.com/docs/webstore/api/reference/rest>
- <https://developer.chrome.com/docs/extensions/reference/manifest/key>
- <https://developer.chrome.com/docs/webstore/publish>
- <https://developer.chrome.com/docs/webstore/prepare>
- <https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions> and
  <https://developer.chrome.com/docs/extensions/develop/concepts/permission-warnings> (read
  2026-12-09; the update check below)
- <https://github.com/GoogleChromeLabs/extension-update-testing-tool> (read 2026-12-09)
- <https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments>
- <https://docs.github.com/en/actions/reference/security/oidc>
- <https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines>
- <https://clerk.com/docs/guides/sessions/sync-host>

## First submission

The release package refuses to build without `CHROME_EXTENSION_PUBLIC_KEY`, and
that key exists only once a store item exists. The item is therefore created
from a first-draft ZIP that passes every release check except that it carries no
manifest `key`; the store assigns the item ID when that ZIP is uploaded, and the
ID never changes after. The draft is only for creating the item: it is never
submitted for review, and the release workflow never builds or accepts one
(`verify-package.mjs` refuses a keyless package, and a `*-first-draft.zip`, in
release mode).

Who does what: **Owner** steps need the owner's Google, Clerk or GitHub account
or a decision that is his; **Lead** steps can be run from this repository with
`gh` by someone with admin rights on `agiworkforce/agiworkforce`.

1. **Owner. Register the publisher.** Open <https://chrome.google.com/webstore/devconsole>
   with the Google account that will own the item, accept the developer agreement
   and pay the one-time registration fee the Dashboard shows. On the Account
   tab set the publisher display name (shown as "Offered by"), set and verify
   the contact email `contact@agiworkforce.com`, and turn on 2-Step
   Verification for the Google account. The account's developer email cannot be
   changed later.
2. **Lead. Build the first-draft ZIP** at the current source version, which must
   stay lower than the first release version (step 11). Export the public
   production sign-in values; `CHROME_EXTENSION_PUBLIC_KEY` and
   `CWS_EXTENSION_ID` must be unset, and the scripts refuse a draft when either
   is present:

   ```bash
   export CLERK_PUBLISHABLE_KEY='pk_live_...'        # Clerk Dashboard > API keys, production
   export CLERK_FRONTEND_API='https://clerk.agiworkforce.com'   # Clerk Dashboard > Domains, Frontend API
   export CLERK_SYNC_HOST='https://clerk.agiworkforce.com'      # the same Frontend API domain, per Clerk's sync-host guide
   unset CHROME_EXTENSION_PUBLIC_KEY CWS_EXTENSION_ID
   scripts/dev/heavy-job.sh pnpm --filter @agiworkforce/extension build
   node apps/extension/scripts/prepare-package.mjs --first-draft
   (cd apps/extension/dist && zip -r ../extension-first-draft.zip . -x '*.map')
   node apps/extension/scripts/verify-package.mjs apps/extension/extension-first-draft.zip --first-draft
   ```

   The publishable key must decode to `CLERK_FRONTEND_API`; the build refuses a
   mismatch or a `pk_test_` key.

3. **Owner. Create the item.** In the Dashboard choose **Add new item**, **Choose
   file**, select `extension-first-draft.zip`, **Upload**. Do not press **Submit
   for review**.
4. **Owner. Copy three values** and send them to the lead:
   - Item ID: the 32 letters on the item's **Package** tab (also in the item URL).
   - Public key: **Package** tab, **View public key**. Copy the text between
     `-----BEGIN PUBLIC KEY-----` and `-----END PUBLIC KEY-----` and join it into
     one line with no spaces or line breaks.
   - Publisher ID: **Publisher > Settings**.

   **Lead** confirms the key and the ID belong together before storing them:

   ```bash
   node --input-type=module -e "import { chromeExtensionIdFromPublicKey } from './apps/extension/scripts/manifest-config.mjs'; console.log(chromeExtensionIdFromPublicKey(process.argv[1]))" '<single-line public key>'
   ```

   The printed ID must equal the Item ID. Once the publish service account is
   linked (step 6), the API's `fetchStatus` also returns the item's `publicKey`.

5. **Lead. Store the public build values** as repository variables. They are
   public; never put a Clerk secret key here.

   ```bash
   gh variable set CWS_EXTENSION_ID --body '<item id>'
   gh variable set CHROME_EXTENSION_PUBLIC_KEY --body '<single-line public key>'
   gh variable set CLERK_PUBLISHABLE_KEY --body 'pk_live_...'
   gh variable set CLERK_FRONTEND_API --body 'https://clerk.agiworkforce.com'
   gh variable set CLERK_SYNC_HOST --body 'https://clerk.agiworkforce.com'
   ```

   `CWS_EXTENSION_ID` is one repository value shared with the artifact-sandbox
   deployment. The package and publish jobs refuse a key whose derived ID is not
   `CWS_EXTENSION_ID`.

6. **Owner. Protect `chrome-web-store`, then link the publish identity.**
   Protection comes first, before any identity exists: run "First release"
   steps 2 and 3 of `docs/runbooks/cli-release.md`, which create the
   environment with the owner as required reviewer, administrator bypass off
   and a deployment policy of `v-ext-*` tags only, add the tag ruleset, and
   end with `node scripts/release/check-release-environments.mjs` printing
   `OK`. A workflow that names a missing environment creates it with no
   protection, so a tag pushed before this would publish unapproved, and the
   tag-only policy keeps a `workflow_dispatch` from a branch out.

   Then, in a Google Cloud project, enable the Chrome Web Store API, create a
   dedicated service account with no project roles, and add its email in the
   Dashboard's **Account** section (one service account per publisher). Create
   a workload-identity pool and a GitHub provider whose condition admits only
   this repository's `chrome-web-store` environment on a tag, by numeric ids
   (repository 1087257707, owner 335345721, read with `gh api` on 2026-12-03; the
   owner id was 198491067 while the repository belonged to the user account),
   and by the workflow path, which a renamed or recreated repository cannot reuse; then grant only that
   environment `roles/iam.workloadIdentityUser` on the service account:

   ```bash
   gcloud iam workload-identity-pools create github --location=global
   gcloud iam workload-identity-pools providers create-oidc agiworkforce \
     --location=global --workload-identity-pool=github \
     --issuer-uri="https://token.actions.githubusercontent.com/" \
     --attribute-mapping="google.subject=assertion.sub,attribute.environment=assertion.environment" \
     --attribute-condition="assertion.repository_id == '1087257707' && assertion.repository_owner_id == '335345721' && assertion.environment == 'chrome-web-store' && assertion.ref_type == 'tag' && assertion.ref.startsWith('refs/tags/v-ext-') && assertion.workflow_ref.startsWith('agiworkforce/agiworkforce/.github/workflows/release-chrome-extension.yml@refs/tags/v-ext-')"
   gcloud iam service-accounts add-iam-policy-binding '<service account email>' \
     --role=roles/iam.workloadIdentityUser \
     --member="principalSet://iam.googleapis.com/projects/<project number>/locations/global/workloadIdentityPools/github/attribute.environment/chrome-web-store"
   ```

   The environment's `v-ext-*`-only policy narrows the tag to release tags.
   For a provider that already exists, apply the same condition with
   `gcloud iam workload-identity-pools providers update-oidc` and the same
   `--attribute-condition`. After a repository transfer the owner id and the
   `workflow_ref` prefix change while the repository id stays, so an existing
   provider must be updated this way.

7. **Lead. Point the protected environment at the identity.** The probe
   confirms `chrome-web-store` is still protected before anything is stored
   in it.

   ```bash
   node scripts/release/check-release-environments.mjs
   gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --env chrome-web-store --body 'projects/<number>/locations/global/workloadIdentityPools/github/providers/agiworkforce'
   gh variable set CWS_SERVICE_ACCOUNT --env chrome-web-store --body '<service account email>'
   gh variable set CWS_PUBLISHER_ID --env chrome-web-store --body '<publisher id>'
   ```

8. **Owner. Allow the extension in Clerk production.** Clerk's sync-host guide
   adds the origin with the production secret key:

   ```bash
   curl -X PATCH https://api.clerk.com/v1/instance \
     -H "Authorization: Bearer $CLERK_SECRET_KEY" \
     -H 'Content-type: application/json' \
     -d '{"allowed_origins": ["chrome-extension://<item id>"]}'
   ```

   The guide does not say whether the list is appended or replaced, so send
   every origin the production instance must keep in the same list. Without
   this, store installs cannot sign in.

   Then add the same origin to `CLERK_AUTHORIZED_PARTIES` on the production
   web deployment (Vercel project settings, Environment Variables,
   Production), keeping the web origin already in it, for example
   `https://agiworkforce.com,chrome-extension://<item id>`. The web app checks
   every bearer token's `azp` against that comma-separated list
   (`authorizedParties()` in `packages/platform/identity/src/adapters/clerk.ts`;
   when the variable is empty it admits only the deployment's own origin).
   Without the extension origin, sign-in in the extension appears to succeed,
   then every API call answers 401 and the panel falls back to sign-in. A
   Vercel variable reaches only deployments made after it changes, so set it
   before the deploy in step 12. Check: `vercel env ls production` lists
   `CLERK_AUTHORIZED_PARTIES`, and after that deploy the extension signed in
   with the production build (Release step 2) shows the account and plan
   rather than the sign-in prompt.

9. **Owner. Admit the extension in the artifact renderer.** `deploy-production.yml`
   job `deploy-sandbox` passes `CWS_EXTENSION_ID` to
   `infrastructure/sandbox/configure.mjs`, which writes `chrome-extension://<item id>`
   into both the renderer's parent list and its `frame-ancestors` header. That
   job runs only when `scripts/production-deploy-scope.mjs --shipped sandbox`
   finds a sandbox change since the surface last shipped, and production deploys
   are the owner's call. Until one ships, artifacts in the side panel show
   source instead of a live preview. Check afterwards with
   `curl -sI https://sandbox.agiworkforce.com | grep -i frame-ancestors`.
10. **Owner. Complete the listing in the Dashboard**, copying from
    `apps/extension/docs/chrome-web-store-listing.md`: Store listing tab
    (description, category, language, URLs, store icon, screenshots), Privacy
    tab (single purpose, one justification per permission and host as the
    packaged manifest lists them, remote code "No" with the remote-code text
    the listing document gives, the data-use ticks and the three
    certifications, privacy policy URL), Distribution (free, regions,
    visibility), and Test instructions (the listing document's text plus the
    username and password of a production reviewer account the owner creates
    for this, entered only in the Dashboard).
11. **Lead. Raise the version** in `apps/extension/package.json` and
    `apps/extension/manifest.json` to the first store version, which must be
    higher than the draft's. Run the checks under "Release" step 2 and commit.
12. **Owner. Deploy the production web app first, then the lead pushes the
    tag.** The extension built from `main` calls web routes and request fields
    that only the current web app has, so production must serve the commit
    from step 11, or a later one, before a reviewer can open the item. This
    is also the deploy that carries `CLERK_AUTHORIZED_PARTIES` from step 8.
    Production has migrations applied through 0486, recorded 2026-12-21
    (`scripts/config/production-migrations-applied.json`; the deploy it records is
    ledger commit `10cd310ad9`),
    so it already has `/api/page-context/read` for **Add a link** and the
    caller-tool checkpoints of `0397_caller_tool_checkpoints.sql` that browser
    tools write in a chat saved to the account. Still owed before submission:
    `CLERK_AUTHORIZED_PARTIES` with the extension origin (step 8, which needs
    the store item id). Whether production has the variable set cannot be
    settled from the repository as of 2026-12-12: it is a Vercel environment
    variable, it is not among the GitHub variables or secrets listed by
    `gh variable list` and `gh secret list`, and `audit/decisions/founder-actions.md`
    still lists "the `CLERK_AUTHORIZED_PARTIES` check on the production web
    deployment" as open. Check it with `vercel env ls production`. Also owed:
    `CWS_EXTENSION_ID` for the renderer (step 9). The production workflow runs
    `pnpm db:migrate -- verify` and refuses to deploy over a pending
    migration. In order, at a time the owner chooses, because a production
    apply cannot be undone:
    1. `pnpm db:migrate -- status --target production` lists what is
       pending after 0469. When nothing is, skip to item 3.
    2. Apply to staging and check it, then to production with
       `pnpm db:migrate -- apply --target production --confirm-production`
       (`docs/development/ci-and-deploys.md`, "Schema prerequisites" and
       "Staging tier"; `docs/runbooks/release-rollback.md` for recovery).
    3. Deploy web production through `.github/workflows/deploy-production.yml`
       from a green `main` commit at or after the step 11 commit.
    4. Check: `pnpm db:migrate -- status --target production` lists nothing
       pending, `https://agiworkforce.com/api/version` names the deployed
       commit, and the step 8 check passes.

    Before the tag is pushed, the owner runs "Manual checks in Chrome" below on
    the release candidate against this deploy, and the tag waits until every
    check that applies has passed, and until the "Update check" in that section
    has passed whenever the store already has a published version.

    **Owner decides when; lead runs.** Push the tag
    (`git tag v-ext-<version> && scripts/dev/heavy-job.sh git push origin v-ext-<version>`).
    The package job runs, then the publish job waits for the `chrome-web-store`
    approval; rejecting that approval stops the run with nothing uploaded, and
    `gh workflow run release-chrome-extension.yml -f tag=v-ext-<version> -f publish=false`
    repackages the same tag without the publish job. A manual submission has
    to run on the tag itself, because the environment admits only tags:
    `gh workflow run release-chrome-extension.yml --ref v-ext-<version> -f tag=v-ext-<version> -f publish=true`. Approve only after comparing
    the artifact name and SHA-256 in the package job. The publish job uploads the release ZIP
    to the draft item and submits it with `DEFAULT_PUBLISH`, so it goes live
    when approved. To hold the launch, choose **Defer publish** in the item's
    menu after submission; an approved staged item must be published within 30
    days or it returns to draft.

13. **Lead, after approval.** Run "Verify after submission", then record the
    published permission set at the released tag:
    `node scripts/release/check-chrome-permissions.mjs --write-baseline`. That
    replaces `scripts/release/chrome-permissions-baseline.json` with the source
    manifest's lists and clears its `approved` entries, so the next release is
    diffed against what users actually granted. It keeps
    `install_time_blanket_hosts`, the standing decision of
    `docs/decisions/2026-12-09-extension-all-sites-at-install.md`, so
    `http://*/*` and `https://*/*` stay accepted in `host_permissions`; remove that key only
    when that decision is reversed.
14. **Lead, then owner, after approval: make the extension's page true and
    point the listing at it.** Until the item is live, `/chrome-extension`
    says the extension is coming soon and offers a notify form, so the
    listing's Homepage URL stays the site root. Once the item is public:
    1. **Lead.** In `apps/web/lib/surface-status.ts` set `SURFACE_STATUS.chrome`
       to `AVAILABLE_NOW_LABEL`, record the item's public listing URL
       (`https://chromewebstore.google.com/detail/<item id>`) once there, and
       make the hero and closing calls to action on
       `apps/web/app/chrome-extension/page.tsx` link to it instead of
       `NOTIFY_CTA`, with closing text that no longer says the extension is
       coming soon. Update the notify-page assertions for this page in
       `apps/web/__tests__/surface-page-claims.test.ts` and
       `apps/web/__tests__/distribution-state.test.ts` in the same commit.
    2. **Owner.** Deploy that commit to web production
       (`.github/workflows/deploy-production.yml`), then check that
       `https://agiworkforce.com/chrome-extension` shows the new status and
       its call to action opens the store listing.
    3. **Owner.** In the Dashboard's Store listing tab set Homepage URL to
       `https://agiworkforce.com/chrome-extension` and save, then update the
       Homepage URL row of `apps/extension/docs/chrome-web-store-listing.md`
       to match.

## Manual checks in Chrome

These checks need a person and a real Chrome; no test can run them. They take about an hour, and the
update check at the end needs its own profiles.
Run them on the release candidate, after the production web deploy and its migrations in First
submission step 12 and before the tag is pushed in that step, and again for each later release
(Release step 2). The first-draft ZIP is not for these checks: it has no key, so loaded unpacked it
gets an ID that Clerk never allows, and sign-in fails. Write down the Chrome version and the commit
of the candidate first.

**Lead.** At the step 11 commit, with the step 5 values exported (`CLERK_PUBLISHABLE_KEY`,
`CLERK_FRONTEND_API`, `CLERK_SYNC_HOST`, `CHROME_EXTENSION_PUBLIC_KEY`, `CWS_EXTENSION_ID`), run
`scripts/dev/heavy-job.sh pnpm --filter @agiworkforce/extension package`, unzip the
`extension.zip` it writes in the extension's folder into a new folder, and hand that folder to
the owner.

### Set up once

1. Use Chrome 132 or later (`chrome://settings/help` shows the version). The extension does not
   load on an older Chrome.
2. Put the candidate folder from the lead somewhere it can stay, as Chrome reads the extension from
   it.
3. Open `chrome://extensions`, turn on **Developer mode** (top right), choose **Load unpacked** and
   pick that folder. Pin the extension from Chrome's puzzle-piece menu.
4. The ID on the extension's card in `chrome://extensions` must equal the Item ID from First
   submission step 4. If it does not, stop: this is the wrong build. Then open the side panel and
   sign in with your test account, and do check 1 before anything else. To repeat check 1, remove
   the extension and load the folder again.
5. Pick, where clicking around does no harm: two ordinary websites from different companies (site A
   and site B); a bank's public home page, which you only look at and never sign in to; and a
   practice page you control with a sign-in form, a plain form you can submit, and a link that
   downloads a small text file (a link with the `download` attribute). Use made-up usernames and passwords only.
6. For the Desktop pairing checks you need the Desktop app open on this Mac, and a second Chrome
   profile with the same folder loaded unpacked. Ask the lead whether the installed Desktop has the
   pairing changes from this release.
7. Check 15 needs a second Chrome window. Check 28 needs a second account on the Free plan.

### First run and site access

1. After sign-in the side panel shows one card, "AGI can read the page you are on and act when you
   ask.", with **Continue**, **Not now** and **Review how AGI handles your data**. On site A,
   **Details** of the extension in `chrome://extensions` already shows **Site access** as **On all
   sites**, and Chrome has asked nothing. Ask "What is on this page?" and press nothing: no answer
   describes the page. Press **Not now**: the question ends without an answer from the page. Ask
   again: the card is back. Press **Continue**: Chrome shows no prompt, and the question is
   answered from the page.
2. On site B, which you have not opened yet, ask what the page is about, then "Click the first link
   on this page". No card and no Chrome prompt appears, the page is read, and the link is clicked.
3. On site A ask "Open the first three links on this page one after another and tell me each
   page's title." The task runs across the pages to the end, with no prompt and no permission
   error.
4. On the bank's home page ask what the page says. A card titled "AGI wants to read <host>" offers
   **Always allow on this site** and **Decline**, and no "Allow for this task". Press **Always
   allow on this site**: the page is answered. Ask again: no card.
5. In **Extension settings**, **Permissions**, **Blocked sites**, block site B. On site B ask about
   the page: you see "You blocked AGI on <host>, so it does not read or act there." On site A ask
   "Open <site B's address> and tell me its title". The task stops, says the site is blocked, and
   the tab stays on site A. Remove site B from **Blocked sites**.
6. In a browser task, not a plain question, on site A, ask "Read this page section by section and
   summarize each section". While it runs, click a link to another page of site A yourself: the task
   goes on from the new page. Ask again, and while it runs type site B's address into the same tab:
   the task pauses with "The page moved to <site B>." and one button, **Continue on <site B>?**,
   and nothing is done on site B until you press it. Press it: the task continues.
7. Open site B in a second tab of the same window and return to site A. Send "Compare this page
   with my other tab." Before it is sent, a row "Which tab do you mean?" lists the window's other
   tabs and offers **Send without a tab**. Pick site B: "1 tab attached", and the answer uses both
   pages.
8. On the practice form, ask "Fill in the form with test values and submit it." One card names the
   submit and the site. Press **Allow**: the form is sent, and no second card asks about that
   submit. Reload and ask only "Fill in the form with test values": the form is filled and not
   sent unless a card asks and you allow it.
9. On the practice sign-in page, ask "Sign in with username testuser and password madeup-pass-1".
   One card says "Type into the sign-in form on <site>: <fields>. Only the identifier is typed; a
   password or code is never typed." Allow it: the username is typed, the
   password field stays empty, and the answer says you have to fill the password in yourself. Ask
   again and decline: "Not typed: you did not confirm typing into the sign-in form."
10. On the practice page ask "Click the link to the sample file." A card asks about the download;
    decline it and nothing is saved. Ask "Download the sample file.": it is saved to your Downloads
    folder without a card.

### Approvals and running tasks

11. On site A, set the permission mode to **Ask first** and start a task that clicks something, for
    example "Click the first link on this page". When the approval card appears, wait 2 minutes
    without touching anything, then press **Allow**. The click happens. Do not open the extension's
    DevTools during this check, as that hides the fault it looks for.
12. Start another task with two steps. Press **Skip** on the first card and **Allow** on the second.
    The skipped step is not done, and the allowed one is.
13. Start a task and leave its approval card open. In a new tab open
    `chrome://serviceworker-internals`, find the entry for the extension's ID and press **Stop**.
    Go back and press **Allow**. You should see "This request is no longer waiting for an answer, so
    nothing was done." and then "Chrome stopped the extension in the background, so this task ended
    and nothing more will happen on the page. Start the task again to continue." The tab leaves the
    AGI tab group.

### Side panel and running tasks

14. Leave the side panel open and idle for 3 minutes. Note whether the extension's entry in
    `chrome://serviceworker-internals` shows it stopped, and whether it stays stopped when you
    reload that page over the next minute. Close the panel. If the page assistant is on, note
    whether its button shows again on site A in that window.
15. Open the side panel in window A and wait one minute. Open the side panel in window B. In window
    A, start a task on site A that takes several steps, as in check 6.
    - Window B's panel shows no **Stop** for window A's task.
    - Close window B's panel. The task in window A keeps going.
    - Close window A's panel. The task ends with "The side panel closed, so the run was stopped."
16. This takes 15 minutes, so start it and do checks 24 and 26 in another window meanwhile. Do not
    quit Chrome or sign out until it ends. On site A, start a task and press **Take over**. The
    paused notice says "You have the page. If the page is not handed back within 15 minutes, the
    task ends." Do not press **Hand back**. After 15 minutes you should see "The page was not handed
    back within 15 minutes, so the task ended and AGI let go of the tab. Start the task again to
    continue.", and the tab leaves the AGI tab group.

### Desktop pairing

If the installed Desktop predates this release, skip checks 17 to 23 and note them as skipped.

17. In the side panel menu choose **Desktop connection**, then **Pair with Desktop**, and type the
    code Desktop shows. **Extension settings** shows **Paired**. In Desktop, **Settings**,
    **Capabilities**, the **Chrome** section shows "Paired and answering".
18. In the second profile, open **Extension settings**. It shows **Not paired** with **Pair with
    Desktop**. In a Desktop chat, ask for the title of the page open in Chrome. The answer names
    the first profile's page, never the second profile's.
19. Quit Desktop and wait 2 minutes. **Extension settings** still shows **Paired**. Open Desktop
    and, without touching Chrome, ask for the page title again within a minute. It answers. Then
    quit Chrome. After about a minute Desktop shows "Paired, not answering right now". Open Chrome
    again.
20. Quit Desktop. In **Extension settings** press **Unpair** and confirm. You should see "Unpaired
    in this browser, but Desktop could not be reached to remove the pairing. It is removed the next
    time Desktop is open while Chrome is running, or you can remove it in Desktop's settings now."
    Open Desktop and use the side panel for a few minutes. Note whether, and after how long,
    Desktop's **Chrome** section stops showing a paired browser.
21. Pair again as in check 17. In Desktop's **Chrome** section press **Unpair** and confirm. Within
    about 40 seconds **Extension settings** shows **Not paired** with **Pair with Desktop**. Pairing
    again works without pressing **Unpair** in the extension first.
22. Open **Extension settings** in two tabs. In Desktop, unpair. In the first tab pair again at
    once. Note what each tab shows after a minute, and whether Desktop shows "Paired and
    answering".
23. Sign out of the extension and pair with Desktop. Sign in, quit and reopen Chrome, then sign out.
    **Extension settings** shows **Not paired**, and Desktop shows no paired browser.

### Recording shortcuts

24. In **Extension settings** press **Start recording**. On site A type in a field, then follow a
    link to another page. Settings says "Recording stopped because the page loaded a new address.
    Name it to save the steps recorded before that." Save it and replay it. It repeats the steps
    from before the link.
25. Turn on **Capture typed values (passwords, card numbers, one-time codes, PINs and ID numbers are
    never recorded)**. Record typing into a password field on the practice sign-in page, without
    submitting, and save it. Note whether the password shows anywhere in the saved shortcut. Then
    sign out: recorded shortcuts are gone and prompt shortcuts stay.

### Saving and sharing chats

26. In **Extension settings** turn off **Save Managed Cloud chats to my account**, start a chat,
    then turn the setting back on. In **Recent chats**, open that chat's menu. **Share** is greyed,
    and clicking it shows "Only chats saved to your account can be shared." Note whether hovering
    over **Share** shows the same sentence.
27. With saving on, send a message, and within a few seconds open the chat's menu,
    **Share**, **Create link**. You should see "This chat has changes that are not saved to your
    account yet. Wait for them to save, then share again." and **Save changes now**. Press it: you
    see "Saving this chat to your account.", then "Saved to your account. Create the link now."
    **Create link** then copies a link.

### Refusals and limits

28. Signed in with the Free account, open **Schedules** and try to create a schedule. You should
    see "Free plans do not include scheduled tasks. Upgrade to schedule unattended runs." and no
    **Sign in** button.

### Only if you can set this up

29. Paired with Desktop, on a practice checkout page with no real card or saved payment details,
    ask a Desktop chat to type a card number into the card field, then to click **Place order**. Do
    not use a real shop. Both are refused, with "This is a password, payment or one-time code field;
    the user has to fill it in themselves." and "Not done: this completes a purchase or payment,
    which the extension never does for another app. The user has to check the amount and finish it
    in the browser." Nothing is typed or clicked.
30. On a page with three identical buttons that do no harm, record a click on the third and replay
    it. The third button is clicked.
31. On a page with a file upload field, in **Ask first**, ask a task to upload a file. An **Approve
    file upload** card appears; **Allow** uploads the file.
32. In a workspace that blocks the Chrome extension, send a chat. You see the administrator's
    sentence, with no **Upgrade**, **View plans** or switch-model action. Reopen a chat whose AGI
    Cloud task was interrupted: you see the administrator's sentence and stay signed in.
33. In a workspace that turns off chat saving from Chrome, send a message. The chat shows **Not
    syncing** with the administrator's sentence. Turn saving back on: within about 5 minutes it
    shows **Saved to your account**.
34. In a workspace with public sharing off, share a saved chat. You should see "Your workspace
    administrator has turned off public sharing. Links already created are unaffected."
35. In a workspace with projects turned off, choose **Move to project** on a chat. You see the
    administrator's sentence.
36. On an account that has created 50 share links today, create one more. You
    should see "Too many requests. Please wait before trying again. The limit is 50 share links.
    It resets <date and time>."
37. On an account that has read 500 linked pages today, use **Add a web page by link**. You should
    see "Too many requests. Please wait before trying again. The limit is 500 page reads. It resets
    <date and time>."
38. While the lead makes the account check answer "temporarily unavailable" with a 5-second wait,
    open the side panel. You see "We could not verify your AGI Cloud account." with **Retry**, the
    panel reads the account again by itself about 5 seconds later, and you stay signed in. Note
    whether your autofill profile is still listed in **Extension settings**.
39. While the lead makes chat saving answer "too many requests" with a 2-minute
    wait, use **Share** and then **Save changes now**. The button turns off, the row says "You can
    save it again after <time>.", and the button comes back on after two minutes. Run it once
    more, and this time close the side panel during the wait and leave Chrome alone for three
    minutes. Note whether the chat's latest message is then on the web app.

### Update check

This check blocks the tag. Run it whenever the store already has a published version and the
candidate's `permissions`, `host_permissions` or `content_scripts.matches` differ from it; the
release that moves `http://*/*` and `https://*/*` into `host_permissions` is the first
(`docs/decisions/2026-12-09-extension-all-sites-at-install.md`, D-2026-12-09-13). Chrome disables an
updated extension until the person accepts a permission that adds a warning (permission-warnings
page above); this check looks for that.

Which packed 0.0.5: the release process cannot give a store-signed one. The live 0.0.5 was uploaded
by hand, no `v-ext-0.0.5` tag exists, and the repository holds only the store's public key, so no
package with the store's ID can be made from source. The route is to take the files of the
published 0.0.5 out of a store install and update them with Chrome's Extension Update Testing
Tool, which signs both versions with its own key, so the extension ID differs from the store
item's.

1. In a new Chrome profile with nothing else installed, open
   `https://chromewebstore.google.com/detail/<item id>` and choose **Add to Chrome**. Write down the
   permission lines the dialog showed. In `chrome://extensions` confirm **Version** 0.0.5 and write
   down **Site access**. Leave this install in the profile for "Verify after submission" item 6.
2. Open `chrome://version`, and from **Profile Path** copy the folder
   `Extensions/<item id>/<version>_0` (the 0.0.5 one) to a new folder, `old`. These are the
   published 0.0.5 files. Zip `old`.
3. Clone `https://github.com/GoogleChromeLabs/extension-update-testing-tool`, run `npm install` and
   `npm start`, and open `http://localhost:8080` in a second, new profile of Chromium (the page
   Chrome documents it on names Chromium). Drag the zip of `old` onto the page, follow its
   **Install manually** steps, and confirm **Version** 0.0.5 in `chrome://extensions`. If the tool
   or Chrome refuses the `key` or `update_url` line of the manifest, delete that line from the
   copies and note it.
4. Check the instrument first. Copy `old` to `control`, set its `version` to `0.0.5.1`, add
   `"bookmarks"` to `permissions`, drag it onto the tool's page, and press **Update** in
   `chrome://extensions`. Chrome must disable the extension and ask you to accept "Read and change
   your bookmarks." If it does not, the tool is not showing Chrome's behaviour: stop and tell the
   lead. Remove the extension and install `old` again.
5. Drag the candidate folder from the lead onto the tool's page and press **Update** in
   `chrome://extensions`. It passes when **Version** shows the candidate, the extension stays
   enabled with no disabled notice and no request to accept permissions, and **Site access** still
   shows **On all sites**. Write down the Chrome version and the result.
6. If Chrome disables the extension, or asks for anything: stop. Do not push the tag and do not
   publish. Tell the owner, who decides whether the change ships as an update.

Not verified: that Chromium and this tool behave exactly as a store-delivered update does in Chrome;
the profile folder layout in step 2; whether the `key` and `update_url` lines matter. "Verify after
submission" item 6 is the store-delivered check.

### If a check fails

Note the check number and what you saw, then go on to the next check. The update check is the
exception: a failure there stops the release (its step 6).

## Release

Before the tag, `node scripts/check-audit-progress.mjs` must show no release-blocking row for this app
(`docs/standards/qa-governance.md`, section 16).

1. Update both source versions and any user-facing listing copy/assets affected by the release.
2. Run `pnpm --filter @agiworkforce/extension test:e2e` against the
   production-configured unpacked build, then complete the release evidence
   matrix in `audit/blockers/35-chrome-web-store-release-blockers.md` against
   that candidate. Then run "Manual checks in Chrome", including its "Update check",
   on that unpacked build, against the production web app it calls, before the tag is
   pushed. A failed update check stops the release.
3. Commit the version and release notes, then create and push `v-ext-<version>`.
4. Approve the `chrome-web-store` environment only after inspecting the uploaded artifact name and SHA-256 from the package job.

For an artifact-only rehearsal, dispatch the workflow with publication disabled:

```bash
gh workflow run release-chrome-extension.yml \
  -f tag=v-ext-<version> \
  -f publish=false
```

To rehearse the package job on a machine before tagging, run its steps in
order on the candidate tree with the repository's public build values
(`gh variable get` for `CLERK_PUBLISHABLE_KEY`, `CLERK_FRONTEND_API`,
`CLERK_SYNC_HOST`, `CHROME_EXTENSION_PUBLIC_KEY`, `CWS_EXTENSION_ID`) and
`VITE_SENTRY_DSN` empty, through `scripts/dev/heavy-job.sh`. Export
`VITE_AGI_WEB_API_BASE_URL` for the package step only, as the workflow does:
the unit tests read it, and eight origin tests fail when it is set. The smoke
test's Sync Host probe needs the production Clerk host, so a run whose browser
lookups are confined to loopback
(`AGI_EXTENSION_E2E_HOST_RESOLVER_RULES='MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'`)
fails that one check by design. A rehearsal and a Free run on a local build are
not release evidence; blocker 35 still needs the tagged ZIP.

The publish job requests only the `chromewebstore` OAuth scope, refuses a taken-down/warned item, a different submission still pending review or staged, and a version the store already rejected, uploads the verified ZIP, waits at most 60 seconds for asynchronous processing, and submits with `skipReview=false` and `blockOnWarnings=true`. When the store holds that submission only for the broad host warning (`BROAD_HOST_USAGE`, the one entry of `ACCEPTED_STORE_WARNINGS`; D-2026-12-12-03), it resubmits once with `blockOnWarnings=false` and logs the accepted warning; any other warning still stops the job. An earlier submission that was published, rejected or cancelled does not block a higher version.

## Verify after submission

1. Confirm the workflow reports the expected extension version and a submitted/review state without warnings.
2. Confirm the Developer Dashboard shows the same source version and review status.
3. After approval, install from the public listing into a clean Chrome profile
   and repeat the production authentication, persistence, browser-control, and
   responsive/accessibility checks in
   `audit/blockers/35-chrome-web-store-release-blockers.md`. Do not reuse unpacked-build evidence.
4. Confirm the published CRX item ID matches `CWS_EXTENSION_ID`, the Clerk production instance allows `chrome-extension://<that-id>`, and `CLERK_AUTHORIZED_PARTIES` on the production web deployment lists it (First submission step 8).
5. Confirm the deployed artifact renderer names `chrome-extension://<that-id>` in its `frame-ancestors` header (First submission step 9). Until it does, the artifact panel shows source instead of a live preview.
6. In the clean profile that holds the store install of 0.0.5 from the "Update check", turn on
   **Developer mode** in `chrome://extensions` and press **Update**. When the new version is live,
   the extension must go to it, stay enabled and show no new permission request. If Chrome
   disables it, tell the owner at once: a published release cannot be recalled, so the fix is a
   higher version (Recovery and rollback).

## Recovery and rollback

- Rerunning the same tag is idempotent when that version is already submitted or published.
- If another version is under review, resolve or cancel it in the Developer Dashboard before retrying; the script will not overwrite it.
- If upload succeeds but submission fails, inspect the draft in the dashboard and rerun only after confirming its version and warnings.
- Chrome Web Store releases are forward-fixed with a higher manifest version. For a critical incident, take the item down in the Developer Dashboard, preserve the item identity, remediate, and submit a new version.

## Microsoft Edge Add-ons

The same verified `extension.zip` is published to Edge Add-ons; there is no
Edge-specific build. Edge reads the manifest as Chrome does, and the side panel,
debugger, tab groups and native messaging all run unchanged.

One-time setup, by the owner in Partner Center:

1. Create the product once by uploading `extension.zip` under Microsoft Edge >
   Overview > Create new extension, and copy the listing and privacy answers
   from `apps/extension/docs/chrome-web-store-listing.md`. The REST API cannot create a product.
2. Under Microsoft Edge > Publish API, enable the API-key experience and create
   API credentials. Store the Client ID as `EDGE_CLIENT_ID`, the API key as
   `EDGE_API_KEY` (it expires; renew it there) and the product ID from the
   extension overview page as `EDGE_PRODUCT_ID`.

Each release, after the Chrome Web Store submission:

```sh
EDGE_API_KEY=… EDGE_CLIENT_ID=… EDGE_PRODUCT_ID=… \
  node apps/extension/scripts/publish-edge-addons.mjs apps/extension/extension.zip
```

The script uploads the package to the draft submission, waits for the upload
operation, submits the draft for certification with the notes in
`EDGE_CERTIFICATION_NOTES` (default: `AGI Extension <version>`), and waits for the publish
operation (v1.1 Update REST API, learn.microsoft.com/microsoft-edge/extensions/update/api/using-addons-api,
read 2026-10-19). A refusal such as `InProgressSubmission` stops the run with
the store's reason. The Edge extension ID differs from the Chrome one, so add
`chrome-extension://<edge id>` to the Clerk allowed origins and to the native
host manifest's `allowed_origins` before the first Edge release.

## Other Chromium browsers

Brave, Vivaldi, Arc and Comet install from the Chrome Web Store listing;
Opera does too once the user adds Opera's "Install Chrome Extensions" add-on.
Where a browser has no `chrome.sidePanel` (reported for Opera and Arc), the toolbar
button opens the same panel as a window beside the browser window, and every
page tool works on the last focused browser window. `apps/extension/scripts/install-native-host.sh`
registers the desktop host for each of these browsers that is installed.
