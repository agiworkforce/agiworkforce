<!-- GENERATED FILE, do not edit.
     Source: apps/web/app, apps/web/proxy.ts and docs/architecture/web-frontend/routes
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Public pages

One entry for each page. The list of all pages, how the sign-in answer is found and what the words mean are in [routes.md](routes.md). The words of an entry come from `docs/architecture/web-frontend/routes/public.json`, the rest from the code.

<a id="page-home"></a>

### `/` Home

A visitor learns what the product is, tries a drawn copy of the chat window and starts for free. A browser with a session cookie gets the chat at the same address.

- **A person can:**
  - Pick a model in the example window and show the example answer
  - Follow six kinds of work through one window while scrolling
  - Read the limits and price of each model
  - Switch between the six apps and between the three places where work runs
  - Start for free, compare plans, open questions and releases
- **Needs:** The model catalog, the billing catalog, the release state of each app and the release notes, all read when the page is built. proxy.ts sends a browser with a session cookie to the chat.
- **On a narrow window:** Below 1000 px the held window of the story becomes a plain list of six windows; the header keeps search, theme, Try chat and Menu.
- **Sign-in:** No.
- **Title:** "AGI Workforce: one AI workspace for GPT, Claude and Gemini"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EndedSessionSignIn`](../../../apps/web/shared/components/EndedSessionSignIn.tsx), [`SignedOutNotice`](../../../apps/web/shared/components/SignedOutNotice.tsx), [`MarketingLanding`](../../../apps/web/features/marketing/components/MarketingLanding.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/SignedOutNoticePages.test.tsx`, `__tests__/WorkspaceOverviewLanding.test.tsx`, `__tests__/seo.test.ts`, `page.test.tsx`; in a browser, signed out, by CI `auth-flow-states.spec.ts`, `home-surface-explorer.spec.ts`, `landing-keyboard.spec.ts`, `marketing-mount-scroll.spec.ts`, `public-first-viewport.spec.ts` and 3 more; in a browser, started by hand `operator-console.spec.ts`, `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/page.tsx`](../../../apps/web/app/page.tsx)
- **Known:** Seen

<a id="page-403"></a>

### `/403` No access

Shown when a page exists and the account may not open it.

- **A person can:**
  - Sign in, or go back to the workspace
- **Needs:** The session cookie, which decides the words.
- **On a narrow window:** The reasons stand under the message.
- **Sign-in:** No.
- **Title:** "Access denied"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading `app/403/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/403/page.tsx`](../../../apps/web/app/403/page.tsx)
- **Known:** Seen

<a id="page-about"></a>

### `/about` About

Who makes the product, what the name means and what has shipped.

- **A person can:**
  - Open an app, the founder page or a release
- **Needs:** The release notes, the release state and the legal constants.
- **On a narrow window:** The logos around our mark are placed again on a five by seven grid.
- **Sign-in:** No.
- **Title:** "About AGI Workforce"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`MakerBoard`](../../../apps/web/features/site/company/MakerBoard.tsx), [`Rules`](../../../apps/web/features/site/company/Rules.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `company-pages.spec.ts`, `qa-14-public-route-contrast.spec.ts`, `seo-content.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/about/page.tsx`](../../../apps/web/app/about/page.tsx)
- **Known:** Seen

<a id="page-acceptable-use"></a>

### `/acceptable-use` Acceptable use

What the product may not be used for.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Acceptable use policy"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`Notes`](../../../apps/web/features/site/reading/Paper.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `enterprise-surface.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/acceptable-use/page.tsx`](../../../apps/web/app/acceptable-use/page.tsx)
- **Known:** Seen

<a id="page-accessibility"></a>

### `/accessibility` Accessibility

The accessibility target, what was checked and the known gaps.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Accessibility"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`ScanScope`](../../../apps/web/app/accessibility/ScanScope.tsx), [`Notes`](../../../apps/web/features/site/reading/Paper.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `enterprise-surface.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/accessibility/page.tsx`](../../../apps/web/app/accessibility/page.tsx)
- **Known:** Seen

<a id="page-agent-permissions"></a>

### `/agent-permissions` Approvals

What the assistant may do and what it asks first, in every app.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its archive and the approval settings of the shared code.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Approvals"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseLabel`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`Notes`](../../../apps/web/features/site/reading/Paper.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `policy-version-history.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-05-responsive.spec.ts`
- **Page file:** [`apps/web/app/agent-permissions/page.tsx`](../../../apps/web/app/agent-permissions/page.tsx)
- **Known:** Seen

<a id="page-agi-code"></a>

### `/agi-code` AGI Code

One coding agent across the terminal and the editor. A browser with a session cookie gets Code at the same address.

- **A person can:**
  - Step through one run in five pictures
  - Build a start command from three choices and copy it
  - Go to the CLI or the VS Code extension
- **Needs:** The release state of both apps and the plans for developer surfaces. proxy.ts sends a browser with a session cookie to Code.
- **On a narrow window:** The strip of pictures scrolls sideways at every width; the boxes stand in one column.
- **Sign-in:** No.
- **Title:** "AI coding agent for the terminal and VS Code"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`EndedSessionSignIn`](../../../apps/web/shared/components/EndedSessionSignIn.tsx), [`RunStrip`](../../../apps/web/features/site/developers/code/RunStrip.tsx), [`StartCommand`](../../../apps/web/features/site/developers/code/StartCommand.tsx), [`More`](../../../apps/web/features/site/developers/Parts.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`Box`](../../../apps/web/features/site/components/Box.tsx), [`Lines`](../../../apps/web/features/site/developers/Pieces.tsx), [`Cmd`](../../../apps/web/features/site/developers/Pieces.tsx), [`Finding`](../../../apps/web/features/site/developers/Pieces.tsx), [`Branch`](../../../apps/web/features/site/developers/Pieces.tsx), [`Chips`](../../../apps/web/features/site/developers/Pieces.tsx) and 2 more
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `developer-pages.spec.ts`, `download-page.spec.ts`, `landing-keyboard.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/agi-code/page.tsx`](../../../apps/web/app/agi-code/page.tsx)
- **Known:** Seen

<a id="page-agi-work"></a>

### `/agi-work` Multi-step tasks

How a chat carries out a goal in steps and when it asks. A browser with a session cookie gets the chat at the same address.

- **A person can:**
  - Send a goal to the chat
  - Read what runs alone, what asks, and what each status means
- **Needs:** The plans that include tasks, from the billing catalog. proxy.ts sends a browser with a session cookie to the chat.
- **On a narrow window:** The steps and the two lists stand in one column.
- **Sign-in:** No.
- **Title:** "AI agent for multi-step tasks"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`EndedSessionSignIn`](../../../apps/web/shared/components/EndedSessionSignIn.tsx), [`AgiWork`](../../../apps/web/features/site/features/AgiWork.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `public-preview-placement.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `qa-04-ui-sweep.spec.ts`, `qa-05-responsive.spec.ts`
- **Page file:** [`apps/web/app/agi-work/page.tsx`](../../../apps/web/app/agi-work/page.tsx)
- **Known:** Seen

<a id="page-ai-models"></a>

### `/ai-models` AI models

Every chat model by plan, with context window, inputs and API price.

- **A person can:**
  - Choose a model to read the other prices as multiples of its price
- **Needs:** The model catalog through lib/models/public-models.ts.
- **On a narrow window:** Below 1040 px each row becomes a small block with the names of its values.
- **Sign-in:** No.
- **Title:** ``AI models list ${reviewedYear(PUBLIC_MODEL_PRICES_READ)}: prices, context and plans``
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`CompanyMark`](../../../apps/web/features/site/components/CompanyMark.tsx), [`ModelTable`](../../../apps/web/features/site/models/ModelTable.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/ai-models/page.tsx`](../../../apps/web/app/ai-models/page.tsx)
- **Known:** Seen

<a id="page-ai-models-cost-calculator"></a>

### `/ai-models/cost-calculator` API cost calculator

What a workload costs in a month on each model, beside the price of a plan.

- **A person can:**
  - Take one of three examples or type four numbers
  - Read the models in order of cost
- **Needs:** The model catalog and the price of the Premium plan. Everything is worked out in the browser.
- **On a narrow window:** The answer moves above the fields and stays at the top while the fields scroll.
- **Sign-in:** No.
- **Title:** ``LLM API cost calculator ${reviewedYear(PUBLIC_MODEL_PRICES_READ)}: cost by model``
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`CostCalculator`](../../../apps/web/features/site/models/CostCalculator.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/ai-models/cost-calculator/page.tsx`](../../../apps/web/app/ai-models/cost-calculator/page.tsx)
- **Known:** Seen

<a id="page-api-docs"></a>

### `/api-docs` API

The OpenAI-compatible API: credentials, libraries, webhooks and every endpoint.

- **A person can:**
  - Copy the base address
  - Choose a language once for all examples
  - Find an endpoint by words
- **Needs:** apps/web/public/openapi.json, the code samples and the webhook events.
- **On a narrow window:** The examples stand under the text and the contents become a row that scrolls sideways.
- **Sign-in:** No.
- **Title:** "OpenAI-compatible API for many AI models"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`CodeChoice`](../../../apps/web/features/site/developers/docs/CodePanel.tsx), [`CopyLine`](../../../apps/web/features/site/components/CopyLine.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`CodePanel`](../../../apps/web/features/site/developers/docs/CodePanel.tsx), [`Contents`](../../../apps/web/features/site/developers/docs/Contents.tsx), [`EndpointIndex`](../../../apps/web/features/site/developers/docs/EndpointIndex.tsx)
- **Rendered:** On the server; `revalidate` is `3600`
- **Tests:** beside the page `__tests__/api-docs-metadata.test.ts`; in a browser, signed out, by CI `developer-pages.spec.ts`, `landing-keyboard.spec.ts`, `public-coded-examples.spec.ts`, `public-first-viewport.spec.ts`, `public-openapi-bundle.spec.ts` and 1 more
- **Page file:** [`apps/web/app/api-docs/page.tsx`](../../../apps/web/app/api-docs/page.tsx)
- **Known:** Seen

<a id="page-appeal"></a>

### `/appeal` Appeal a suspension

A person with a suspended account asks for a review.

- **A person can:**
  - Send the appeal with the account's email address
- **Needs:** The support appeal route. The page says when email cannot be sent.
- **On a narrow window:** The card takes the width of the window.
- **Sign-in:** No.
- **Title:** "Appeal a suspension"
- **Layouts:** `app/layout.tsx` > `app/appeal/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`AuthLayout`](../../../apps/web/features/auth/AuthLayout.tsx), [`AuthStepFrame`](../../../apps/web/features/auth/AuthStepFrame.tsx), [`AuthLongDetail`](../../../apps/web/features/auth/AuthLongDetail.tsx), [`AuthLegalFooter`](../../../apps/web/features/auth/AuthLegalFooter.tsx), [`SuspensionAppeal`](../../../apps/web/features/auth/SuspensionAppeal.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** in a browser, signed out, by CI `public-account-pages.spec.ts`
- **Page file:** [`apps/web/app/appeal/page.tsx`](../../../apps/web/app/appeal/page.tsx)
- **Known:** Seen

<a id="page-apps"></a>

### `/apps` Apps

A visitor learns what an app pack is and sees the public catalogue. A signed-in person goes to the plugins in Settings.

- **A person can:**
  - Open a pack
  - Sign in to install
- **Needs:** The plugin registry and the server's answer on who is signed in. The page names /plugins as its main address for search engines.
- **On a narrow window:** The catalogue stands in one column.
- **Sign-in:** No: the page reads the session when there is one and answers accordingly.
- **Title:** "AI plugins: packs of skills and connectors"
- **Layouts:** `app/layout.tsx` > `app/apps/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx), [`SignedOutSurface`](../../../apps/web/shared/components/marketing/SignedOutSurface.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/AppsSignedOut.test.tsx`, `page.test.tsx`; in a browser, signed out, by CI `public-identity-pages.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `settings-deep-links.spec.ts`
- **Page file:** [`apps/web/app/apps/page.tsx`](../../../apps/web/app/apps/page.tsx)
- **Known:** Read

<a id="page-beta"></a>

### `/beta` Beta programme

A person applies to test apps before their release.

- **A person can:**
  - Fill and send the application
- **Needs:** The route /api/beta/apply.
- **On a narrow window:** The fields stand in one column.
- **Sign-in:** No.
- **Title:** "Apply to test"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Application`](../../../apps/web/features/site/apps/lists/ListSections.tsx), [`BetaApplicationForm`](../../../apps/web/app/beta/BetaApplicationForm.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `BetaApplicationForm.test.tsx`; in a browser, signed out, by CI `app-pages.spec.ts`, `public-page-header.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/beta/page.tsx`](../../../apps/web/app/beta/page.tsx)
- **Known:** Seen

<a id="page-blog"></a>

### `/blog` Blog

Guides and the latest announcements.

- **A person can:**
  - Open the guide or a release
- **Needs:** The guide in lib/blog-posts.ts, published articles and the release notes.
- **On a narrow window:** The picture of the guide moves under its words.
- **Sign-in:** No.
- **Title:** "Blog: guides to AI models, plans and workflows"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/blog/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/BlogDrafts.test.tsx`; in a browser, signed out, by CI `company-pages.spec.ts`, `qa-14-public-route-contrast.spec.ts`, `seo-content.spec.ts`
- **Page file:** [`apps/web/app/blog/page.tsx`](../../../apps/web/app/blog/page.tsx)
- **Known:** Seen

<a id="page-blog-slug"></a>

### `/blog/[slug]` Blog article

One written article. None is published today, so every address of this kind is not found in a release build.

- **A person can:**
  - Read, and follow the contents
- **Needs:** A published entry of lib/blog/articles.ts; drafts show only in development.
- **On a narrow window:** The contents disappear from the side and stand above the text.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/blog/[slug]/page.tsx`
- **Layouts:** `app/layout.tsx` > `app/blog/[slug]/layout.tsx`
- **Boundaries:** loading none; error `app/blog/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ArticleTable`](../../../apps/web/features/site/company/Article.tsx), [`Article`](../../../apps/web/features/site/company/Article.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx)
- **Rendered:** On the server; its addresses are listed by `generateStaticParams`
- **Tests:** in a browser, signed out, by CI `public-route-inventory.spec.ts`, `seo-content.spec.ts`, `seo-discovery.spec.ts`
- **Page file:** [`apps/web/app/blog/[slug]/page.tsx`](../../../apps/web/app/blog/[slug]/page.tsx)
- **Known:** Read

<a id="page-blog-multi-model-ai-vs-separate-subscriptions"></a>

### `/blog/multi-model-ai-vs-separate-subscriptions` Subscription guide

A buying guide on one plan against several subscriptions.

- **A person can:**
  - Put own numbers into a sum
  - Follow the contents and the sources
- **Needs:** The plan prices from the billing catalog.
- **On a narrow window:** The contents stand above the text, and the tables scroll sideways.
- **Sign-in:** No.
- **Title:** ``One AI subscription or separate apps in ${reviewedYear(SUBSCRIPTION_GUIDE_CHECKED)}?``
- **Layouts:** `app/layout.tsx` > `app/blog/multi-model-ai-vs-separate-subscriptions/layout.tsx`
- **Boundaries:** loading none; error `app/blog/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Article`](../../../apps/web/features/site/company/Article.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`ArticleTable`](../../../apps/web/features/site/company/Article.tsx), [`SavingsSum`](../../../apps/web/features/site/company/SavingsSum.tsx)
- **Rendered:** On the server
- **Tests:** none names it
- **Page file:** [`apps/web/app/blog/multi-model-ai-vs-separate-subscriptions/page.tsx`](../../../apps/web/app/blog/multi-model-ai-vs-separate-subscriptions/page.tsx)
- **Known:** Seen

<a id="page-byok"></a>

### `/byok` Bring your own key

How to use a provider's own API key and where it is stored.

- **A person can:**
  - Choose a provider and see the sign-in, the variable and who bills
  - Copy four commands
- **Needs:** The key providers of the CLI and the release state.
- **On a narrow window:** The choices wrap and the terminal stands above the copy lines.
- **Sign-in:** No.
- **Title:** "BYOK AI: use your own API key"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`CompanyMark`](../../../apps/web/features/site/components/CompanyMark.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`KeyDesk`](../../../apps/web/features/site/developers/byok/KeyDesk.tsx), [`CopyLine`](../../../apps/web/features/site/components/CopyLine.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `developer-pages.spec.ts`, `enterprise-surface.spec.ts`, `public-first-viewport.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-05-responsive.spec.ts`
- **Page file:** [`apps/web/app/byok/page.tsx`](../../../apps/web/app/byok/page.tsx)
- **Known:** Seen

<a id="page-careers"></a>

### `/careers` Careers

Says that there are no open roles and how to stay in touch.

- **A person can:**
  - Write a message and open it in a mail app
- **Needs:** The three latest releases.
- **On a narrow window:** The three boxes stand in one column.
- **Sign-in:** No.
- **Title:** "Careers"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`TellUs`](../../../apps/web/features/site/company/TellUs.tsx), [`Box`](../../../apps/web/features/site/components/Box.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `company-pages.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/careers/page.tsx`](../../../apps/web/app/careers/page.tsx)
- **Known:** Seen

<a id="page-chrome-extension"></a>

### `/chrome-extension` AGI Extension for Chrome

The side panel for Chrome: what it does, how to install it and which data it sends.

- **A person can:**
  - Open and close the panel of the example window and ask one of four questions
  - Step through five screens of the real extension
  - Add the extension from the Chrome store
- **Needs:** The release state of the extension, which also decides whether the install steps show.
- **On a narrow window:** The panel covers the lower part of the example page, and the shelf of screens scrolls sideways.
- **Sign-in:** No.
- **Title:** "AGI Extension for Chrome"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`ChromeHero`](../../../apps/web/features/site/apps/chrome/ChromeSections.tsx), [`ChromeHelp`](../../../apps/web/features/site/apps/chrome/ChromeSections.tsx), [`ShotShelf`](../../../apps/web/features/site/apps/chrome/ShotShelf.tsx), [`ChromeInstall`](../../../apps/web/features/site/apps/chrome/ChromeSections.tsx), [`ChromeAccess`](../../../apps/web/features/site/apps/chrome/ChromeSections.tsx), [`ChromeRoad`](../../../apps/web/features/site/apps/chrome/ChromeSections.tsx), [`ChromeData`](../../../apps/web/features/site/apps/chrome/ChromeSections.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `app-pages.spec.ts`, `home-surface-explorer.spec.ts`, `landing-keyboard.spec.ts`, `public-ledger-phone-width.spec.ts`, `public-notify-landing.spec.ts` and 1 more; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/chrome-extension/page.tsx`](../../../apps/web/app/chrome-extension/page.tsx)
- **Known:** Seen

<a id="page-cli"></a>

### `/cli` AGI CLI

The coding agent for the terminal, with a session and the real help text to try.

- **A person can:**
  - Answer the approval question with a click, a letter or the arrow keys
  - Read the help of any subcommand, by choosing or typing it
  - Copy the install command once a signed release exists
  - Ask about Enterprise access in a dialog
- **Needs:** The release check at /api/releases/cli/latest. Without a published release the install command stays hidden and the page says so.
- **On a narrow window:** The boxes and the list of subcommands stand in one column; the terminal is laid out again for a narrow window.
- **Sign-in:** No.
- **Title:** "AI coding CLI: own API key or local model"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`CliReleaseProvider`](../../../apps/web/app/cli/CliInstallCommand.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`ApprovalSession`](../../../apps/web/features/site/developers/cli/ApprovalSession.tsx), [`Slate`](../../../apps/web/features/site/components/Slate.tsx), [`CliReleaseStatus`](../../../apps/web/app/cli/CliInstallCommand.tsx), [`HelpDesk`](../../../apps/web/features/site/developers/cli/HelpDesk.tsx), [`More`](../../../apps/web/features/site/developers/Parts.tsx), [`Term`](../../../apps/web/features/site/developers/Term.tsx), [`Row`](../../../apps/web/features/site/developers/Term.tsx), [`Box`](../../../apps/web/features/site/components/Box.tsx), [`Lines`](../../../apps/web/features/site/developers/Pieces.tsx) and 6 more
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `developer-pages.spec.ts`, `home-surface-explorer.spec.ts`, `landing-keyboard.spec.ts`, `public-first-viewport.spec.ts`, `public-preview-placement.spec.ts` and 1 more; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/cli/page.tsx`](../../../apps/web/app/cli/page.tsx)
- **Known:** Seen

<a id="page-compare"></a>

### `/compare` Compare AI apps

Five AI apps side by side on six questions, with the date the facts were read.

- **A person can:**
  - Show every app or only one beside ours
  - Open a full comparison
- **Needs:** The reviewed facts in lib/comparisons/comparisons.ts.
- **On a narrow window:** Below 900 px the table becomes one block for each question.
- **Sign-in:** No.
- **Title:** ``Best AI apps compared in ${COMPARISONS_YEAR}: models and prices``
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`CompanyMark`](../../../apps/web/features/site/components/CompanyMark.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`CompareMatrix`](../../../apps/web/features/site/models/CompareMatrix.tsx), [`Box`](../../../apps/web/features/site/components/Box.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/compare/page.tsx`](../../../apps/web/app/compare/page.tsx)
- **Known:** Seen

<a id="page-compare-slug"></a>

### `/compare/[slug]` One comparison

Our app and one other, with facts, reasons, questions and sources.

- **A person can:**
  - Tick what is true and see which side the marks lean to
  - Follow the sources
- **Needs:** One entry of lib/comparisons/comparisons.ts; any other address is not found.
- **On a narrow window:** Below 860 px each question stands above its two answers, and the names of the two apps stay at the top.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/compare/[slug]/page.tsx`
- **Layouts:** `app/layout.tsx` > `app/compare/[slug]/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`CompanyMark`](../../../apps/web/features/site/components/CompanyMark.tsx), [`Window`](../../../apps/web/features/site/components/Window.tsx), [`WebAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`Slate`](../../../apps/web/features/site/components/Slate.tsx), [`FitBalance`](../../../apps/web/features/site/models/FitBalance.tsx)
- **Rendered:** On the server; its addresses are listed by `generateStaticParams`
- **Tests:** in a browser, signed out, by CI `public-route-inventory.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/compare/[slug]/page.tsx`](../../../apps/web/app/compare/[slug]/page.tsx)
- **Known:** Seen

<a id="page-connectors"></a>

### `/connectors` Connectors

A visitor sees which apps connect and how a connected app asks. A signed-in person goes to the connectors in Settings.

- **A person can:**
  - Answer an example question of a connected app
  - Search the MCP directory
  - Sign in to add a connector
- **Needs:** The server's answer on who is signed in, and the released connectors.
- **On a narrow window:** The list of apps moves under the heading.
- **Sign-in:** No: the page reads the session when there is one and answers accordingly.
- **Title:** "Connectors: apps your AI chat can use"
- **Layouts:** `app/layout.tsx` > `app/connectors/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx), [`ConnectorsOverview`](../../../apps/web/app/connectors/ConnectorsOverview.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `desktop-page-find.spec.ts`, `organisation-pages.spec.ts`, `public-identity-pages.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `qa-04-ui-sweep.spec.ts`, `qa-05-responsive.spec.ts`, `qa-settings-agent-ux.spec.ts`, `settings-deep-links.spec.ts`
- **Page file:** [`apps/web/app/connectors/page.tsx`](../../../apps/web/app/connectors/page.tsx)
- **Known:** Read

<a id="page-connectors-mcp-directory"></a>

### `/connectors/mcp-directory` MCP server directory

Search remote MCP servers by publisher, category and tool.

- **A person can:**
  - Search by words and category
  - Show community servers
  - Open a server
  - Add a server by its address when signed in
- **Needs:** The directory snapshot in the database. An empty snapshot shows that the index is still being built.
- **On a narrow window:** The category list is a choice field and the cards stand in one column.
- **Sign-in:** No.
- **Title:** "MCP server directory"
- **Layouts:** `app/layout.tsx` > `app/connectors/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`DirectoryRecordCard`](../../../apps/web/app/connectors/mcp-directory/DirectoryRecordCard.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** beside the page `__tests__/McpDirectoryCustomRow.test.tsx`, `__tests__/McpDirectoryPage.test.tsx`; in a browser, signed out, by CI `organisation-pages.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `qa-04-ui-sweep.spec.ts`
- **Page file:** [`apps/web/app/connectors/mcp-directory/page.tsx`](../../../apps/web/app/connectors/mcp-directory/page.tsx)
- **Known:** Seen

<a id="page-connectors-mcp-directory-id"></a>

### `/connectors/mcp-directory/[...id]` One MCP server

The record of one server: publisher, sign-in, address and tool names.

- **A person can:**
  - Follow the publisher's links
  - Connect it after signing in
- **Needs:** The same directory snapshot; an unknown record is not found.
- **On a narrow window:** The table of facts and the tool names stand in one column.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/connectors/mcp-directory/[...id]/page.tsx`
- **Layouts:** `app/layout.tsx` > `app/connectors/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`DirectoryCardIcon`](../../../apps/web/app/connectors/mcp-directory/DirectoryCardIcon.tsx), [`DirectoryMonogram`](../../../apps/web/app/connectors/mcp-directory/DirectoryCardIcon.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`Facts`](../../../apps/web/features/site/organisations/Facts.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `public-route-inventory.spec.ts`
- **Page file:** [`apps/web/app/connectors/mcp-directory/[...id]/page.tsx`](../../../apps/web/app/connectors/mcp-directory/[...id]/page.tsx)
- **Known:** Read

<a id="page-contact"></a>

### `/contact` Contact

One address for every question, with a draft written on the page.

- **A person can:**
  - Write a message, choose one of the set subjects and open it in a mail app
  - Leave an email address
  - Open the support messenger
- **Needs:** The public waitlist route for the email field.
- **On a narrow window:** The draft moves under the heading.
- **Sign-in:** No.
- **Title:** "Contact us"
- **Layouts:** `app/layout.tsx` > `app/contact/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`MessageSupportLink`](../../../apps/web/features/support/components/MessageSupportLink.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`ContactDraft`](../../../apps/web/features/site/company/ContactDraft.tsx), [`ContactField`](../../../apps/web/features/site/components/ContactField.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `company-pages.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/contact/page.tsx`](../../../apps/web/app/contact/page.tsx)
- **Known:** Seen

<a id="page-contact-sales"></a>

### `/contact-sales` Contact sales

Ways to reach a person about a contract.

- **A person can:**
  - Leave an email address
  - Fill three questions that write an email, then open or copy it
- **Needs:** The public waitlist route for the email field. The letter needs nothing and is sent from the visitor's own mail app.
- **On a narrow window:** The written letter stands under the questions instead of beside them.
- **Sign-in:** No.
- **Title:** "Contact sales"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`ContactField`](../../../apps/web/features/site/components/ContactField.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`Facts`](../../../apps/web/features/site/organisations/Facts.tsx), [`SalesLetter`](../../../apps/web/features/site/organisations/SalesLetter.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `enterprise-surface.spec.ts`, `organisation-pages.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/contact-sales/page.tsx`](../../../apps/web/app/contact-sales/page.tsx)
- **Known:** Seen

<a id="page-cookies"></a>

### `/cookies` Cookies

Which cookies the site sets.

- **A person can:**
  - Follow the contents
  - Open the cookie choice
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Cookie policy"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`Notes`](../../../apps/web/features/site/reading/Paper.tsx), [`CookiePreferencesButton`](../../../apps/web/app/cookies/CookiePreferencesButton.tsx), [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx) and 1 more
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/cookies/page.tsx`](../../../apps/web/app/cookies/page.tsx)
- **Known:** Seen

<a id="page-copyright"></a>

### `/copyright` Copyright

How to complain about copyright, trademarks or impersonation.

- **A person can:**
  - Go to the report form
  - Follow the contents
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Copyright and IP complaints"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/copyright/page.tsx`](../../../apps/web/app/copyright/page.tsx)
- **Known:** Seen

<a id="page-copyright-report"></a>

### `/copyright/report` Report content

A person reports published content for copyright, a trademark or impersonation.

- **A person can:**
  - Fill and send a notice
- **Needs:** The route /api/copyright-notice. The address of the content can be filled in by a link.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Report infringing or impersonating content"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`CopyrightNoticeForm`](../../../apps/web/app/copyright/report/CopyrightNoticeForm.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/ReportEntryPoints.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/copyright/report/page.tsx`](../../../apps/web/app/copyright/report/page.tsx)
- **Known:** Seen

<a id="page-customers"></a>

### `/customers` Customers

Says that no customer is named yet and shows three worked examples instead. Not indexed.

- **A person can:**
  - Write a company name on the empty wall and open an email with it
- **Needs:** The release state of the CLI.
- **On a narrow window:** The wall moves under the heading and each example stacks.
- **Sign-in:** No.
- **Title:** "Customers"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`NameWall`](../../../apps/web/features/site/entry/NameWall.tsx), [`Term`](../../../apps/web/features/site/developers/Term.tsx), [`StatusLine`](../../../apps/web/features/site/developers/Term.tsx), [`Row`](../../../apps/web/features/site/developers/Term.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `enterprise-surface.spec.ts`, `landing-keyboard.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/customers/page.tsx`](../../../apps/web/app/customers/page.tsx)
- **Known:** Seen

<a id="page-data-use"></a>

### `/data-use` How we use your data

What is stored, what is used and what trains models, in plain answers.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "How we use your data"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Notes`](../../../apps/web/features/site/reading/Paper.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `enterprise-surface.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/data-use/page.tsx`](../../../apps/web/app/data-use/page.tsx)
- **Known:** Seen

<a id="page-desktop"></a>

### `/desktop` AGI Desktop

The Mac app: what it adds, what it may touch, and whether an installer is published.

- **A person can:**
  - Use the example Mac desktop: its menu and Quick Ask
  - Check for a published installer
  - Ask about Enterprise access in a dialog
- **Needs:** The release check at /api/releases/desktop-cloud/latest and the published checksums.
- **On a narrow window:** The example desktop keeps its menu bar without the menu names, and the installer list stacks.
- **Sign-in:** No.
- **Title:** "Desktop AI app for macOS"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`FolderPiece`](../../../apps/web/features/site/apps/desktop/Pieces.tsx), [`ScreenPiece`](../../../apps/web/features/site/apps/desktop/Pieces.tsx), [`ShortcutPiece`](../../../apps/web/features/site/apps/desktop/Pieces.tsx), [`SchedulePiece`](../../../apps/web/features/site/apps/desktop/Pieces.tsx), [`ComposerPiece`](../../../apps/web/features/site/apps/desktop/Pieces.tsx), [`PairPiece`](../../../apps/web/features/site/apps/desktop/Pieces.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`DesktopHero`](../../../apps/web/features/site/apps/desktop/DesktopSections.tsx), [`MacDesk`](../../../apps/web/features/site/apps/desktop/MacDesk.tsx), [`DesktopAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`DesktopAdds`](../../../apps/web/features/site/apps/desktop/DesktopSections.tsx), [`DesktopSides`](../../../apps/web/features/site/apps/desktop/DesktopSections.tsx) and 2 more
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `app-pages.spec.ts`, `home-surface-explorer.spec.ts`, `landing-keyboard.spec.ts`, `marketing-mount-scroll.spec.ts`, `public-entry-points.spec.ts` and 4 more; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/desktop/page.tsx`](../../../apps/web/app/desktop/page.tsx)
- **Known:** Seen

<a id="page-disclaimer"></a>

### `/disclaimer` Disclaimer

The limits of AI answers and of this site.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Disclaimer"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/disclaimer/page.tsx`](../../../apps/web/app/disclaimer/page.tsx)
- **Known:** Seen

<a id="page-docs"></a>

### `/docs` Documentation

The start of the manual, with every page by section.

- **A person can:**
  - Search the manual
  - Open a page
  - Take the text files for coding agents
- **Needs:** The pages in apps/web/content/docs. An old topic address is sent to its page, or answered with a note.
- **On a narrow window:** The list of pages opens from the button Browse documentation.
- **Sign-in:** No.
- **Title:** "Documentation"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`DocsShell`](../../../apps/web/features/docs/components/DocsShell.tsx), [`UpdatedLabel`](../../../apps/web/features/docs/components/UpdatedLabel.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `public-docs-controls.spec.ts`, `public-route-inventory.spec.ts`, `qa-14-public-route-contrast.spec.ts`, `seo-content.spec.ts`, `support-messenger-placement.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/docs/page.tsx`](../../../apps/web/app/docs/page.tsx)
- **Known:** Seen

<a id="page-docs-slug"></a>

### `/docs/[...slug]` One documentation page

One guide or part of the API reference.

- **A person can:**
  - Copy the page as Markdown or open it as a file
  - Follow the headings, and the page before and after
- **Needs:** One page of apps/web/content/docs or of the generated API reference; any other address is not found.
- **On a narrow window:** The list of pages opens from a button and the headings fold into one line.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/docs/[...slug]/page.tsx`
- **Layouts:** `app/layout.tsx` > `app/docs/[...slug]/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`DocsSitePage`](../../../apps/web/features/docs/components/DocsSitePage.tsx)
- **Rendered:** On the server; its addresses are listed by `generateStaticParams`
- **Tests:** in a browser, signed out, by CI `public-route-inventory.spec.ts`, `support-messenger-placement.spec.ts`
- **Page file:** [`apps/web/app/docs/[...slug]/page.tsx`](../../../apps/web/app/docs/[...slug]/page.tsx)
- **Known:** Seen

<a id="page-docs-byok-env"></a>

### `/docs/byok-env` Provider key configuration

The environment variables a self-hosted copy reads for each provider.

- **A person can:**
  - Copy the example file
  - Follow the headings
- **Needs:** The provider list for self-hosting.
- **On a narrow window:** As for the other documentation pages; the table scrolls sideways.
- **Sign-in:** No.
- **Title:** "Provider-key configuration"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`DocsShell`](../../../apps/web/features/docs/components/DocsShell.tsx), [`DocsCodeBlock`](../../../apps/web/features/docs/components/DocsCodeBlock.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `landing-keyboard.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/docs/byok-env/page.tsx`](../../../apps/web/app/docs/byok-env/page.tsx)
- **Known:** Seen

<a id="page-download"></a>

### `/download` Download the apps

Every app with its release state and the way to install it.

- **A person can:**
  - Open the chat in the browser
  - Open an app in the list to see its window beside it
  - Download the Mac installer or a CLI archive when a release is published
  - Leave an email address to hear when an app is ready
- **Needs:** The release checks at /api/releases/desktop-cloud/latest and /api/releases/cli/latest. Without a published release the page leads with the browser app.
- **On a narrow window:** Below 1000 px the window stands under the list instead of beside it.
- **Sign-in:** No.
- **Title:** "Download the apps"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/download/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`DownloadSurfaces`](../../../apps/web/app/download/DownloadSurfaces.tsx), [`WebAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`DesktopAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`TerminalAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`PhoneAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`EditorAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`ChromeAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`ScrollToHashTarget`](../../../apps/web/app/download/ScrollToHashTarget.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/DesktopDownloadSurface.test.tsx`, `__tests__/DownloadPage.test.tsx`, `__tests__/DownloadReleaseChannel.test.tsx`; in a browser, signed out, by CI `app-pages.spec.ts`, `download-page.spec.ts`, `enterprise-surface.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `matrix/public-frontend-baseline.spec.ts`, `phone-layout-rules.spec.ts`, `qa-16-consent-overlay.spec.ts`
- **Page file:** [`apps/web/app/download/page.tsx`](../../../apps/web/app/download/page.tsx)
- **Known:** Seen

<a id="page-dpa"></a>

### `/dpa` Data processing addendum

The data processing terms for business customers.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Data Processing Addendum"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`Inset`](../../../apps/web/features/site/reading/Paper.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `enterprise-surface.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/dpa/page.tsx`](../../../apps/web/app/dpa/page.tsx)
- **Known:** Seen

<a id="page-enterprise"></a>

### `/enterprise` Enterprise

Identity, policy, audit and retention, with what is ready and what is not.

- **A person can:**
  - Mark three decisions in an example console
  - Change example policy settings and read what they mean for a member
  - Filter an example audit trail and save two example rows
- **Needs:** The release state of single sign-on and the reviewed dates in the page.
- **On a narrow window:** The console windows are laid out again for a narrow window and lose their side list.
- **Sign-in:** No.
- **Title:** "Enterprise AI workspace: policy, audit, retention"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`ControlBand`](../../../apps/web/features/site/organisations/ControlBand.tsx), [`LitConsole`](../../../apps/web/features/site/organisations/LitConsole.tsx), [`Window`](../../../apps/web/features/site/components/Window.tsx), [`ConsoleScenePreview`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx), [`PolicyBench`](../../../apps/web/features/site/organisations/PolicyConsole.tsx), [`PolicyBody`](../../../apps/web/features/site/organisations/PolicyConsole.tsx), [`Facts`](../../../apps/web/features/site/organisations/Facts.tsx), [`AuditBody`](../../../apps/web/features/site/organisations/AuditConsole.tsx), [`ExportReader`](../../../apps/web/features/site/organisations/ExportReader.tsx), [`ClaimRows`](../../../apps/web/features/site/organisations/Facts.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `enterprise-surface.spec.ts`, `landing-keyboard.spec.ts`, `organisation-pages.spec.ts`, `public-first-viewport.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/enterprise/page.tsx`](../../../apps/web/app/enterprise/page.tsx)
- **Known:** Seen

<a id="page-faq"></a>

### `/faq` Frequently asked questions

Short answers about models, keys, plans and data on one page.

- **A person can:**
  - Filter the questions by words
  - Choose one of four topics by its picture
  - Open an answer
- **Needs:** The billing catalog and the release state, which fill numbers and names into the answers.
- **On a narrow window:** The four topic pictures stand two by two and the heading moves above the list.
- **Sign-in:** No.
- **Title:** "FAQ: plans, models, API keys and your data"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`PlansPiece`](../../../apps/web/features/site/reading/FaqPieces.tsx), [`DataPiece`](../../../apps/web/features/site/reading/FaqPieces.tsx), [`MakersPiece`](../../../apps/web/features/site/reading/FaqPieces.tsx), [`WherePiece`](../../../apps/web/features/site/reading/FaqPieces.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`QuestionDesk`](../../../apps/web/features/site/reading/QuestionDesk.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/faq/page.tsx`](../../../apps/web/app/faq/page.tsx)
- **Known:** Seen

<a id="page-features"></a>

### `/features` Features

The overview of everything the workspace does, with a page for each part.

- **A person can:**
  - Pick a kind of first message and send it to the chat
  - Open the page of any part from its box
- **Needs:** The billing catalog, for the plans that include a part, and the release state of connectors and media.
- **On a narrow window:** All boxes stand in one column instead of two to four.
- **Sign-in:** No.
- **Title:** "AI workspace features"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/features/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Hub`](../../../apps/web/features/site/features/Hub.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `public-preview-placement.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/features/page.tsx`](../../../apps/web/app/features/page.tsx)
- **Known:** Seen

<a id="page-features-agents"></a>

### `/features/agents` Coding agents

How an agent is defined in a file for the command line.

- **A person can:**
  - Name an example agent, choose its tools and permission mode, and copy the file
- **Needs:** The release state of the CLI.
- **On a narrow window:** The file and its controls stack.
- **Sign-in:** No.
- **Title:** "CLI coding agents: subagents, hooks, approvals"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/features/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Agents`](../../../apps/web/features/site/features/Agents.tsx), [`AgentRunWindow`](../../../apps/web/features/marketing/components/FeatureScenes.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `public-mockup-restoration.spec.ts`, `public-preview-placement.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/features/agents/page.tsx`](../../../apps/web/app/features/agents/page.tsx)
- **Known:** Seen

<a id="page-features-ai-chat"></a>

### `/features/ai-chat` AI chat

How the message box, the model choice, files and answers of the chat work.

- **A person can:**
  - Pick a slash command and send its example
  - Open the pages on artifacts, projects, memory and tools
- **Needs:** The release state of connectors and the plan names.
- **On a narrow window:** The notes on the message box stack under it, and the slash commands scroll sideways.
- **Sign-in:** No.
- **Title:** "AI chat features: files, search and sources"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/features/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`AiChat`](../../../apps/web/features/site/features/AiChat.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `public-mockup-restoration.spec.ts`, `public-preview-placement.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/features/ai-chat/page.tsx`](../../../apps/web/app/features/ai-chat/page.tsx)
- **Known:** Seen

<a id="page-features-artifacts"></a>

### `/features/artifacts` Artifacts

How documents, code and pages open beside the chat, with versions and ways out.

- **A person can:**
  - Move a handle between the page and its source
  - Add, browse and restore example versions
  - Open the ways to copy, download and publish
- **Needs:** The release state of the web app.
- **On a narrow window:** The version sheets scroll sideways and the rules stack under them.
- **Sign-in:** No.
- **Title:** "AI artifacts: documents, code and previews"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/features/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Artifacts`](../../../apps/web/features/site/features/Artifacts.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `public-mockup-restoration.spec.ts`, `public-preview-placement.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/features/artifacts/page.tsx`](../../../apps/web/app/features/artifacts/page.tsx)
- **Known:** Seen

<a id="page-features-deep-research"></a>

### `/features/deep-research` Deep research

How a research run goes from a plan to a cited report.

- **A person can:**
  - Change the steps of an example plan and start it
  - Follow the citations of the example report to its sources
  - Send a question to the chat
- **Needs:** The plans that include Deep Research, from the billing catalog.
- **On a narrow window:** The plan and the notes beside it stack.
- **Sign-in:** No.
- **Title:** "AI deep research with cited sources"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/features/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`DeepResearch`](../../../apps/web/features/site/features/DeepResearch.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `public-mockup-restoration.spec.ts`, `public-preview-placement.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/features/deep-research/page.tsx`](../../../apps/web/app/features/deep-research/page.tsx)
- **Known:** Seen

<a id="page-features-images"></a>

### `/features/images` Image generation

How an image is made and changed in a chat.

- **A person can:**
  - Change a drawn example picture and step through its versions
  - Pick a style and send the prompt to the chat
- **Needs:** The plans that include images and the state of the image service, from the billing and model catalogs.
- **On a narrow window:** The example picture stays at the top of the window while the ways to change it scroll past.
- **Sign-in:** No.
- **Title:** "AI image generation in chat"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/features/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Images`](../../../apps/web/features/site/features/Images.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `public-mockup-restoration.spec.ts`, `public-preview-placement.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/features/images/page.tsx`](../../../apps/web/app/features/images/page.tsx)
- **Known:** Seen

<a id="page-features-memory"></a>

### `/features/memory` Memory

How saved facts are read, changed and deleted.

- **A person can:**
  - Add, change, search and delete facts in an example list
  - Empty the list after a question and put the example back
- **Needs:** Nothing beyond the page itself; the length limit of a fact comes from the shared contract.
- **On a narrow window:** The example list and the origins of a fact stand in one column.
- **Sign-in:** No.
- **Title:** "AI memory you can read and edit"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/features/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Memory`](../../../apps/web/features/site/features/Memory.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `public-mockup-restoration.spec.ts`, `public-preview-placement.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/features/memory/page.tsx`](../../../apps/web/app/features/memory/page.tsx)
- **Known:** Seen

<a id="page-features-projects"></a>

### `/features/projects` Projects

What a project keeps together and how its content reaches an answer.

- **A person can:**
  - Pick one of the presets the app offers, change it and copy its instructions
  - Ask another question and see which passages are taken along
  - Open the projects of the app
- **Needs:** PROJECT_TEMPLATES from the shared types package.
- **On a narrow window:** The three groups of the project stack, and the layers of the context list lose their second column.
- **Sign-in:** No.
- **Title:** "Projects: keep AI chats and files together"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/features/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Projects`](../../../apps/web/features/site/features/Projects.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `public-mockup-restoration.spec.ts`, `public-preview-placement.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/features/projects/page.tsx`](../../../apps/web/app/features/projects/page.tsx)
- **Known:** Seen

<a id="page-features-tools"></a>

### `/features/tools` Tool permissions

What a tool may do on its own and when it asks.

- **A person can:**
  - Choose an account setting and see which built-in tools run or ask
  - Answer two example questions
  - Send an example call through the rules and see which one decides
- **Needs:** The tool table and the decision function of the server, so the page shows what the product does.
- **On a narrow window:** The names of the tools wrap in one column and the two example questions stack.
- **Sign-in:** No.
- **Title:** "AI tool permissions: what runs and what asks"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/features/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Tools`](../../../apps/web/features/site/features/Tools.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.ts`; in a browser, signed out, by CI `public-first-viewport.spec.ts`, `public-preview-placement.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/features/tools/page.tsx`](../../../apps/web/app/features/tools/page.tsx)
- **Known:** Seen

<a id="page-features-video"></a>

### `/features/video` Video generation

How a video is made in a chat, how long it takes and what limits it.

- **A person can:**
  - Play, stop and drag through an example from prompt to player
  - Jump to one of six stages
- **Needs:** The plans, lengths and models for video, from the billing and model catalogs. The main button changes when no video model is offered.
- **On a narrow window:** The two example windows stack instead of lying over each other.
- **Sign-in:** No.
- **Title:** "AI video generation in chat"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/features/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`VideoPage`](../../../apps/web/features/site/features/VideoPage.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `public-mockup-restoration.spec.ts`, `public-preview-placement.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/features/video/page.tsx`](../../../apps/web/app/features/video/page.tsx)
- **Known:** Seen

<a id="page-features-voice"></a>

### `/features/voice` Voice

Spoken conversation and dictation.

- **A person can:**
  - Mute, type, pause and end an example call; no microphone is opened
  - Read the voices on offer
- **Needs:** The list of voices and the plans with voice, from the shared types package.
- **On a narrow window:** The controls and their explanations stand in one column.
- **Sign-in:** No.
- **Title:** "AI voice chat and dictation"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/features/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`VoicePage`](../../../apps/web/features/site/features/VoicePage.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `public-mockup-restoration.spec.ts`, `public-preview-placement.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/features/voice/page.tsx`](../../../apps/web/app/features/voice/page.tsx)
- **Known:** Seen

<a id="page-founder"></a>

### `/founder` Founder

Who founded and runs the company, as a letter with checkable facts.

- **A person can:**
  - Choose a topic and open an email with it
- **Needs:** Nothing beyond the page itself.
- **On a narrow window:** The facts move from the side to under the letter.
- **Sign-in:** No.
- **Title:** "Siddhartha Nagula, Founder & CEO"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`AgiMark`](../../../packages/ui/ui/src/AgiMark.tsx), [`WriteTo`](../../../apps/web/features/site/company/WriteTo.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `company-pages.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/founder/page.tsx`](../../../apps/web/app/founder/page.tsx)
- **Known:** Seen

<a id="page-gallery"></a>

### `/gallery` Artifact gallery

Example artifacts to open, and the artifacts of a signed-in person.

- **A person can:**
  - Search and filter by type and date
  - Open an example with its source
  - Start a new artifact from a type and up to three questions
- **Needs:** The examples in app/gallery/inspiration.ts. For a signed-in person also the artifact index and the artifacts shared by email.
- **On a narrow window:** The cards stand in one column and the filters wrap under the search field.
- **Sign-in:** To finish: anyone can open it; the page asks for sign-in where it needs one.
- **Title:** "AI artifact examples to build from"
- **Layouts:** `app/layout.tsx` > `app/gallery/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`GalleryClient`](../../../apps/web/app/gallery/GalleryClient.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `gallery-public.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`, `spacing-token-resolution.spec.ts`
- **Page file:** [`apps/web/app/gallery/page.tsx`](../../../apps/web/app/gallery/page.tsx)
- **Known:** Seen

<a id="page-gallery-templateId"></a>

### `/gallery/[templateId]` Gallery example

One example with its preview and source.

- **A person can:**
  - Switch between preview and code
  - Ask for one like it in the chat
- **Needs:** One of the examples in app/gallery/inspiration.ts; any other address is not found.
- **On a narrow window:** The preview takes the width of the window.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/gallery/[templateId]/page.tsx`
- **Layouts:** `app/layout.tsx` > `app/gallery/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`TemplatePreview`](../../../apps/web/app/gallery/[templateId]/TemplatePreview.tsx)
- **Rendered:** On the server; its addresses are listed by `generateStaticParams`
- **Tests:** in a browser, signed out, by CI `public-route-inventory.spec.ts`
- **Page file:** [`apps/web/app/gallery/[templateId]/page.tsx`](../../../apps/web/app/gallery/[templateId]/page.tsx)
- **Known:** Seen

<a id="page-get-started"></a>

### `/get-started` Get started

Three steps from nothing to a first message, with the last step done on the page.

- **A person can:**
  - Write a first message or take one of three examples
  - Send it to the chat
  - Copy the commands for the command line
  - Go to the page of each app
- **Needs:** The release state of each app. Sending needs an account, or the guest chat while it is switched on.
- **On a narrow window:** The three steps, the app list and the three terminal panes stand in one column below 900 px.
- **Sign-in:** No.
- **Title:** "Get started: open the chat and send a message"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`StartHero`](../../../apps/web/features/site/apps/start/StartSections.tsx), [`WebAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`FirstMessage`](../../../apps/web/features/site/apps/start/FirstMessage.tsx), [`StartSurfaces`](../../../apps/web/features/site/apps/start/StartSections.tsx), [`StartCli`](../../../apps/web/features/site/apps/start/StartSections.tsx), [`More`](../../../apps/web/features/site/features/Kit.tsx), [`StartNext`](../../../apps/web/features/site/apps/start/StartSections.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `app-pages.spec.ts`, `public-first-viewport.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/get-started/page.tsx`](../../../apps/web/app/get-started/page.tsx)
- **Known:** Seen

<a id="page-help"></a>

### `/help` Help center

Find an article by words or by topic.

- **A person can:**
  - Search the articles
  - Open a collection or an article
  - Open the support messenger
- **Needs:** The articles in apps/web/content/support and the search route /api/help/search.
- **On a narrow window:** The collections stand in one column.
- **Sign-in:** No.
- **Title:** "AGI Workforce help center"
- **Layouts:** `app/layout.tsx` > `app/help/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`MessageSupportLink`](../../../apps/web/features/support/components/MessageSupportLink.tsx), [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`HelpSearch`](../../../apps/web/features/support/components/HelpSearch.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`MessageSupportButton`](../../../apps/web/features/support/components/MessageSupportButton.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/ArticleChrome.test.tsx`, `__tests__/ArticleLabelRow.test.tsx`, `__tests__/CollectionPage.render.test.tsx`, `__tests__/DeleteYourAccountArticle.test.tsx`, `__tests__/HelpFromPhoneNoPurchase.test.tsx` and 2 more; in a browser, signed out, by CI `help-collection-page.spec.ts`, `qa-14-public-route-contrast.spec.ts`, `support-acceptance-paid-not-active.spec.ts`, `support-messenger-accessibility.spec.ts`, `support-messenger-hosts.spec.ts` and 6 more; in a browser, started by hand `phone-layout-rules.spec.ts`, `support-desk-refund-review.spec.ts`, `support-entry.spec.ts`, `support-messenger-app-entry.spec.ts`, `support-messenger-assistant.spec.ts` and 3 more
- **Page file:** [`apps/web/app/help/page.tsx`](../../../apps/web/app/help/page.tsx)
- **Known:** Seen

<a id="page-help-slug"></a>

### `/help/[slug]` Help article

One article with its status, its plans and what to do next.

- **A person can:**
  - Copy the article
  - Say whether it helped and add a comment
  - Reach support or a related article
- **Needs:** One article of apps/web/content/support; the vote goes to the feedback route.
- **On a narrow window:** The list of articles opens from a button and the headings fold into one line.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/help/[slug]/page.tsx`
- **Layouts:** `app/layout.tsx` > `app/help/layout.tsx` > `app/help/[slug]/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`DocsShell`](../../../apps/web/features/docs/components/DocsShell.tsx), [`HelpArticleUnavailableOnPhone`](../../../apps/web/app/help/HelpUnavailableOnPhone.tsx), [`CopyPageButton`](../../../apps/web/features/docs/components/CopyPageButton.tsx), [`UpdatedLabel`](../../../apps/web/features/docs/components/UpdatedLabel.tsx), [`DocsArticleBody`](../../../apps/web/features/docs/components/DocsArticleBody.tsx), [`ArticleFeedback`](../../../apps/web/features/docs/components/ArticleFeedback.tsx), [`ArticleSupportCards`](../../../apps/web/features/docs/components/ArticleSupportCards.tsx), [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx)
- **Rendered:** On the server; its addresses are listed by `generateStaticParams`
- **Tests:** in a browser, signed out, by CI `public-docs-search.spec.ts`, `public-route-inventory.spec.ts`, `seo-discovery.spec.ts`, `support-messenger-hosts.spec.ts`, `support-messenger-thread-axe.spec.ts` and 2 more
- **Page file:** [`apps/web/app/help/[slug]/page.tsx`](../../../apps/web/app/help/[slug]/page.tsx)
- **Known:** Seen

<a id="page-help-collections-id"></a>

### `/help/collections/[id]` Help collection

The articles of one topic.

- **A person can:**
  - Open an article or another collection
- **Needs:** The help articles.
- **On a narrow window:** The list of the other collections moves above the articles.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/help/collections/[id]/page.tsx`
- **Layouts:** `app/layout.tsx` > `app/help/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx)
- **Rendered:** On the server; its addresses are listed by `generateStaticParams`
- **Tests:** in a browser, signed out, by CI `help-collection-page.spec.ts`, `public-route-inventory.spec.ts`, `seo-discovery.spec.ts`, `support-messenger-visual.spec.ts`
- **Page file:** [`apps/web/app/help/collections/[id]/page.tsx`](../../../apps/web/app/help/collections/[id]/page.tsx)
- **Known:** Seen

<a id="page-integrations"></a>

### `/integrations` Integrations

How keys, local runtimes, MCP servers and extensions connect.

- **A person can:**
  - Choose one of the connections and copy its command
  - Name an MCP server and its address for the command
- **Needs:** The key providers and the release state.
- **On a narrow window:** The choices stand three in a row and the inventory table becomes blocks.
- **Sign-in:** No.
- **Title:** "AI integrations: apps, MCP servers, extensions"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`ConnectBoard`](../../../apps/web/features/site/organisations/ConnectBoard.tsx), [`Window`](../../../apps/web/features/site/components/Window.tsx), [`ChromeAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`Slate`](../../../apps/web/features/site/components/Slate.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `organisation-pages.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/integrations/page.tsx`](../../../apps/web/app/integrations/page.tsx)
- **Known:** Seen

<a id="page-legal"></a>

### `/legal` Legal index

Every legal document with its date.

- **A person can:**
  - Open a document
  - Print or copy the link
- **Needs:** The dates in lib/legal-constants.ts.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Legal"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/legal/page.tsx`](../../../apps/web/app/legal/page.tsx)
- **Known:** Seen

<a id="page-legal-archive-policy"></a>

### `/legal/archive/[policy]` Policy history

Every dated version of one policy with what changed.

- **A person can:**
  - Open an earlier version
- **Needs:** content/legal/policy-archive; an unknown policy is not found.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/legal/archive/[policy]/page.tsx`
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server; its addresses are listed by `generateStaticParams`
- **Tests:** in a browser, signed out, by CI `public-route-inventory.spec.ts`
- **Page file:** [`apps/web/app/legal/archive/[policy]/page.tsx`](../../../apps/web/app/legal/archive/[policy]/page.tsx)
- **Known:** Seen

<a id="page-legal-archive-policy-date"></a>

### `/legal/archive/[policy]/[date]` Earlier policy version

The text of a policy as it was on a date, marked as not current.

- **A person can:**
  - Read the current version
  - Open the version before
- **Needs:** content/legal/policy-archive; an unknown date is not found.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/legal/archive/[policy]/[date]/page.tsx`
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ArchivedPolicyBody`](../../../apps/web/shared/components/legal/ArchivedPolicyBody.tsx)
- **Rendered:** On the server; its addresses are listed by `generateStaticParams`
- **Tests:** in a browser, signed out, by CI `policy-version-history.spec.ts`, `public-route-inventory.spec.ts`
- **Page file:** [`apps/web/app/legal/archive/[policy]/[date]/page.tsx`](../../../apps/web/app/legal/archive/[policy]/[date]/page.tsx)
- **Known:** Seen

<a id="page-legal-eu-representative"></a>

### `/legal/eu-representative` EU representative

Whether an EU representative is appointed.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "EU representative"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/legal/eu-representative/page.tsx`](../../../apps/web/app/legal/eu-representative/page.tsx)
- **Known:** Seen

<a id="page-legal-government-requests"></a>

### `/legal/government-requests` Government requests

How requests from authorities are handled.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Government and law-enforcement requests"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/legal/government-requests/page.tsx`](../../../apps/web/app/legal/government-requests/page.tsx)
- **Known:** Seen

<a id="page-legal-open-source"></a>

### `/legal/open-source` Open source licenses

The notices for the open source software in the product.

- **A person can:**
  - Open a license to read its packages and texts
  - Print or copy the link
- **Needs:** The notices file the web build generates; without it a release build shows the error page.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Open source licenses"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`OpenSourceNotices`](../../../apps/web/app/legal/open-source/OpenSourceNotices.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `legal-open-source.spec.ts`
- **Page file:** [`apps/web/app/legal/open-source/page.tsx`](../../../apps/web/app/legal/open-source/page.tsx)
- **Known:** Read

<a id="page-local"></a>

### `/local` Local models

How to run models on one's own computer from the command line.

- **A person can:**
  - Choose a runtime, name a model and turn the network off in the example
  - Copy the commands
  - Try to leave Local mode in the example
- **Needs:** The local runtimes of the CLI and the release state.
- **On a narrow window:** The frame around the example computer closes up and the commands stack.
- **Sign-in:** No.
- **Title:** "Run AI models locally with Ollama or LM Studio"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`LocalMachine`](../../../apps/web/features/site/developers/local/LocalMachine.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`Boundary`](../../../apps/web/features/site/developers/local/Boundary.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `developer-pages.spec.ts`, `enterprise-surface.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-05-responsive.spec.ts`
- **Page file:** [`apps/web/app/local/page.tsx`](../../../apps/web/app/local/page.tsx)
- **Known:** Seen

<a id="page-maintenance"></a>

### `/maintenance` Planned maintenance

Says whether maintenance is planned, coming or running.

- **A person can:**
  - Open the status page
- **Needs:** The maintenance schedule of the server settings.
- **On a narrow window:** One column; the time line keeps its width.
- **Sign-in:** No.
- **Title:** "Planned maintenance"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading `app/maintenance/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`Hours`](../../../apps/web/features/site/entry/Hours.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** beside the page `__tests__/MaintenancePage.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/maintenance/page.tsx`](../../../apps/web/app/maintenance/page.tsx)
- **Known:** Seen

<a id="page-mobile"></a>

### `/mobile` AGI Mobile

What the phone app will do and that it is not released.

- **A person can:**
  - Open three stories that change the phone on the page
  - Use the phone's menu and its Local and Cloud switch
  - Ask to be told about the release
  - Ask about Enterprise access in a dialog
- **Needs:** The release state in lib/surface-status.ts.
- **On a narrow window:** The words, the phone and the stories stand under each other instead of in three columns.
- **Sign-in:** No.
- **Title:** "AI app for iPhone and Android"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`LocalPiece`](../../../apps/web/features/site/apps/mobile/Pieces.tsx), [`ModelsPiece`](../../../apps/web/features/site/apps/mobile/Pieces.tsx), [`DrawerPiece`](../../../apps/web/features/site/apps/mobile/Pieces.tsx), [`DocumentPiece`](../../../apps/web/features/site/features/Boxes.tsx), [`FactsPiece`](../../../apps/web/features/site/features/Boxes.tsx), [`SettingsPiece`](../../../apps/web/features/site/apps/mobile/Pieces.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`PhoneTour`](../../../apps/web/features/site/apps/mobile/PhoneTour.tsx), [`MobileWords`](../../../apps/web/features/site/apps/mobile/MobileSections.tsx), [`HardLine`](../../../apps/web/features/site/apps/mobile/MobileSections.tsx), [`PhoneFeatures`](../../../apps/web/features/site/apps/mobile/MobileSections.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `app-pages.spec.ts`, `home-surface-explorer.spec.ts`, `landing-keyboard.spec.ts`, `public-entry-points.spec.ts`, `public-first-viewport.spec.ts` and 2 more; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/mobile/page.tsx`](../../../apps/web/app/mobile/page.tsx)
- **Known:** Seen

<a id="page-mobile-legal"></a>

### `/mobile/legal` Mobile legal

Privacy and terms for the phone app on one page.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "AGI Mobile privacy policy and terms"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/mobile/legal/page.tsx`](../../../apps/web/app/mobile/legal/page.tsx)
- **Known:** Seen

<a id="page-model-licenses"></a>

### `/model-licenses` Model licenses

The licenses and terms of the offered models.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The model catalog, the text in the page and its archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Model licences"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `enterprise-surface.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/model-licenses/page.tsx`](../../../apps/web/app/model-licenses/page.tsx)
- **Known:** Seen

<a id="page-offline"></a>

### `/offline` No connection

Shown when the browser reports that it has no network.

- **A person can:**
  - Try again
- **Needs:** The browser's own online state.
- **On a narrow window:** One column.
- **Sign-in:** No.
- **Title:** "No connection"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`OfflineLine`](../../../apps/web/app/offline/OfflineStatus.tsx), [`OfflineHeading`](../../../apps/web/app/offline/OfflineStatus.tsx), [`OfflineSummary`](../../../apps/web/app/offline/OfflineStatus.tsx), [`OfflineStatus`](../../../apps/web/app/offline/OfflineStatus.tsx), [`OfflineCaptivePortalHint`](../../../apps/web/app/offline/OfflineStatus.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/offline/page.tsx`](../../../apps/web/app/offline/page.tsx)
- **Known:** Seen

<a id="page-partners"></a>

### `/partners` Partners

Says that there is no partner program and what can be built today.

- **A person can:**
  - Send an application
- **Needs:** The partner application route.
- **On a narrow window:** The form moves under its heading.
- **Sign-in:** No.
- **Title:** "Partners"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`Box`](../../../apps/web/features/site/components/Box.tsx), [`PartnerApplicationForm`](../../../apps/web/app/partners/PartnerApplicationForm.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `company-pages.spec.ts`, `landing-keyboard.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/partners/page.tsx`](../../../apps/web/app/partners/page.tsx)
- **Known:** Seen

<a id="page-payment-failure"></a>

### `/payment-failure` Payment did not go through

Explains a failed renewal and a failed new plan, and where to go for each.

- **A person can:**
  - Open billing
  - See the plans
- **Needs:** Nothing beyond the page itself.
- **On a narrow window:** The two cases stack.
- **Sign-in:** No.
- **Title:** "Payment issue"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/payment-failure/page.tsx`](../../../apps/web/app/payment-failure/page.tsx)
- **Known:** Seen

<a id="page-plugins"></a>

### `/plugins` Plugins

The packs that add skills, commands and connections, and how an install is checked.

- **A person can:**
  - Open a pack
  - See which packs can be installed now
- **Needs:** The plugin registry; when it cannot be read the page says so.
- **On a narrow window:** The packs stand in one column.
- **Sign-in:** To finish: anyone can open it; the page asks for sign-in where it needs one.
- **Title:** "AI plugins: packs of skills and connectors"
- **Layouts:** `app/layout.tsx` > `app/plugins/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`PackConnectors`](../../../apps/web/features/site/library/PackConnectors.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`Term`](../../../apps/web/features/site/developers/Term.tsx), [`Row`](../../../apps/web/features/site/developers/Term.tsx), [`PluginsCta`](../../../apps/web/app/plugins/PluginsCta.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-05-responsive.spec.ts`
- **Page file:** [`apps/web/app/plugins/page.tsx`](../../../apps/web/app/plugins/page.tsx)
- **Known:** Seen

<a id="page-plugins-id"></a>

### `/plugins/[id]` One plugin pack

What a pack contains, who publishes it and how to install it.

- **A person can:**
  - Open the plugin settings or copy the install command
- **Needs:** The plugin registry; an unknown pack is not found.
- **On a narrow window:** The record becomes one column.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/plugins/[id]/page.tsx`
- **Layouts:** `app/layout.tsx` > `app/plugins/layout.tsx` > `app/plugins/[id]/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`CopyCommand`](../../../apps/web/features/site/library/CopyCommand.tsx), [`ConnectorChecklist`](../../../apps/web/app/plugins/[id]/ConnectorChecklist.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `public-route-inventory.spec.ts`
- **Page file:** [`apps/web/app/plugins/[id]/page.tsx`](../../../apps/web/app/plugins/[id]/page.tsx)
- **Known:** Seen

<a id="page-press"></a>

### `/press` Press

Company facts, a description in two lengths and the logo files.

- **A person can:**
  - Choose the short or long description and copy it
  - Download the logo files
  - Email the press contact
- **Needs:** The model catalog counts and the release state.
- **On a narrow window:** The description moves under the heading and the logo plates stack.
- **Sign-in:** No.
- **Title:** "Press kit and company facts"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`CopyText`](../../../apps/web/features/site/company/CopyText.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`Boilerplate`](../../../apps/web/features/site/company/Boilerplate.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `company-pages.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/press/page.tsx`](../../../apps/web/app/press/page.tsx)
- **Known:** Seen

<a id="page-pricing"></a>

### `/pricing` Pricing

A visitor compares every plan and starts one; a customer sees which plan is held and changes it.

- **A person can:**
  - Switch between individual plans and Team with Enterprise
  - Start Free, or start the checkout or waitlist of a paid plan
  - Set the number of standard and premium seats and see the total
  - Follow one plan through the comparison table
  - Read the terms and the questions
- **Needs:** The billing catalog, local prices and the checkout state from the billing service, and the signed-in account when there is one. Checkout needs a working payment setup.
- **On a narrow window:** Below 768 px one plan is shown at a time under four plan buttons, and the comparison table becomes one list for the picked plan.
- **Sign-in:** No.
- **Title:** ``Pricing: ${free.label}, ${premium.label}, ${max.label}, ${ultra.label}, ${team.label}``
- **Layouts:** `app/layout.tsx` > `app/pricing/layout.tsx`
- **Boundaries:** loading none; error `app/pricing/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Segmented`](../../../apps/web/features/site/pricing/Segmented.tsx), [`ServiceNotices`](../../../apps/web/shared/components/ServiceNotices.tsx), [`SeatCountInput`](../../../apps/web/features/billing/components/SeatCountInput.tsx), [`PlanComparisonTable`](../../../apps/web/features/site/pricing/PlanComparisonTable.tsx), [`UpgradeConfirmDialog`](../../../apps/web/features/billing/components/UpgradeConfirmDialog.tsx), [`UpgradeWaitlistDialog`](../../../apps/web/features/billing/components/UpgradeWaitlistDialog.tsx), [`DowngradeReviewDialog`](../../../apps/web/features/billing/components/DowngradeReviewDialog.tsx)
- **Rendered:** In the browser
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `checkout.spec.ts`, `enterprise-surface.spec.ts`, `landing-keyboard.spec.ts`, `marketing-mobile-nav.spec.ts`, `marketing-mount-scroll.spec.ts` and 7 more; in a browser, started by hand `phone-layout-rules.spec.ts`, `spacing-token-resolution.spec.ts`, `stripe-test-checkout.spec.ts`, `support-desk-refund-review.spec.ts`, `support-messenger-conversation.spec.ts`
- **Page file:** [`apps/web/app/pricing/page.tsx`](../../../apps/web/app/pricing/page.tsx)
- **Known:** Seen

<a id="page-privacy"></a>

### `/privacy` Privacy policy

Which data is used, why and for how long.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Privacy policy"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`Inset`](../../../apps/web/features/site/reading/Paper.tsx), [`Notes`](../../../apps/web/features/site/reading/Paper.tsx), [`BasisTable`](../../../apps/web/features/site/reading/Paper.tsx) and 2 more
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/LegalBasisTable.test.tsx`, `__tests__/VoiceAndIncidentDisclosure.test.tsx`; in a browser, signed out, by CI `enterprise-surface.spec.ts`, `public-route-inventory.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/privacy/page.tsx`](../../../apps/web/app/privacy/page.tsx)
- **Known:** Seen

<a id="page-privacy-india"></a>

### `/privacy/india` Privacy notice for India

The notice under the Indian data protection act.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "India: DPDP notice"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/privacy/india/page.tsx`](../../../apps/web/app/privacy/india/page.tsx)
- **Known:** Seen

<a id="page-privacy-requests"></a>

### `/privacy/requests` Data rights and consent

A person asks for their data, its correction or deletion, and withdraws consent.

- **A person can:**
  - Give or withdraw consent when signed in
  - Send a request without an account
  - Read the grievance contact
- **Needs:** The routes /api/consent and /api/privacy/requests.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Data rights and consent"
- **Layouts:** `app/layout.tsx` > `app/privacy/requests/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`ConsentCentre`](../../../apps/web/app/privacy/requests/ConsentCentre.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`RightsRequestsPortal`](../../../apps/web/app/privacy/requests/RightsRequestsPortal.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx) and 1 more
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/privacy/requests/page.tsx`](../../../apps/web/app/privacy/requests/page.tsx)
- **Known:** Seen

<a id="page-providers"></a>

### `/providers` Providers

The model providers and local runtimes that the command line works with.

- **A person can:**
  - Open a provider to see its models, its default and its command
  - Copy the command
  - Switch between three readings of the same catalog file
- **Needs:** The model catalog and the CLI key list.
- **On a narrow window:** The figures move under the heading and the case examples stack.
- **Sign-in:** No.
- **Title:** "AI providers that work with your own API key"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`ProviderRoster`](../../../apps/web/features/site/models/ProviderRoster.tsx), [`CompanyMark`](../../../apps/web/features/site/components/CompanyMark.tsx), [`CodeDeck`](../../../apps/web/features/site/models/CodeDeck.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `public-coded-examples.spec.ts`, `public-provider-cards.spec.ts`, `public-reduced-motion.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/providers/page.tsx`](../../../apps/web/app/providers/page.tsx)
- **Known:** Seen

<a id="page-r-welcome"></a>

### `/r/welcome` Invitation

Greets a person who followed a friend's invite link.

- **A person can:**
  - Create an account
  - Read the referral terms
- **Needs:** The invite cookie that the link set. Without it the page says that the invite did not arrive.
- **On a narrow window:** The numbers move under the words of the ticket.
- **Sign-in:** No.
- **Title:** "Your invitation"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Action`](../../../apps/web/features/site/components/Action.tsx), [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, started by hand `settings-referrals.spec.ts`
- **Page file:** [`apps/web/app/r/welcome/page.tsx`](../../../apps/web/app/r/welcome/page.tsx)
- **Known:** Seen

<a id="page-recover"></a>

### `/recover` Account recovery

A person who cannot sign in asks a human to restore the account.

- **A person can:**
  - Say what was lost and send the request
- **Needs:** The support recovery route. The page says when email cannot be sent.
- **On a narrow window:** The card takes the width of the window.
- **Sign-in:** No.
- **Title:** "Recover your account"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`AuthLayout`](../../../apps/web/features/auth/AuthLayout.tsx), [`AuthStepFrame`](../../../apps/web/features/auth/AuthStepFrame.tsx), [`AuthLongDetail`](../../../apps/web/features/auth/AuthLongDetail.tsx), [`AuthLegalFooter`](../../../apps/web/features/auth/AuthLegalFooter.tsx), [`AccountRecoveryForm`](../../../apps/web/features/auth/AccountRecoveryForm.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** in a browser, signed out, by CI `public-account-pages.spec.ts`
- **Page file:** [`apps/web/app/recover/page.tsx`](../../../apps/web/app/recover/page.tsx)
- **Known:** Seen

<a id="page-referral-terms"></a>

### `/referral-terms` Referral terms

The rules of the referral program.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Referral program terms"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, started by hand `settings-referrals.spec.ts`
- **Page file:** [`apps/web/app/referral-terms/page.tsx`](../../../apps/web/app/referral-terms/page.tsx)
- **Known:** Seen

<a id="page-refund-policy"></a>

### `/refund-policy` Refund policy

When a payment can be refunded, and the request itself for a signed-in customer.

- **A person can:**
  - Sign in to choose a payment and ask for its refund
  - Follow the contents
- **Needs:** The billing route /api/billing/refund-requests for a signed-in customer.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** To finish: anyone can open it; the page asks for sign-in where it needs one.
- **Title:** "Refund policy"
- **Layouts:** `app/layout.tsx` > `app/refund-policy/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`RefundRequestForm`](../../../apps/web/app/refund-policy/RefundRequestForm.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server; `revalidate` is `300`
- **Tests:** in a browser, signed out, by CI `enterprise-surface.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/refund-policy/page.tsx`](../../../apps/web/app/refund-policy/page.tsx)
- **Known:** Seen

<a id="page-region-unavailable"></a>

### `/region-unavailable` Region not served

Shown when the service refuses a request because of its region.

- **A person can:**
  - Read where the service is offered
  - Email
- **Needs:** proxy.ts sends refused visitors here; the rule is in lib/region-access.ts.
- **On a narrow window:** One column.
- **Sign-in:** No.
- **Title:** "Not available in your region"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EntryPage`](../../../apps/web/features/site/entry/EntryPage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/region-unavailable/page.tsx`](../../../apps/web/app/region-unavailable/page.tsx)
- **Known:** Seen

<a id="page-release-notes"></a>

### `/release-notes` Release notes

What shipped, on which app and when, and every policy change.

- **A person can:**
  - Show the changes of one app
  - Open a release
  - Subscribe to the feed
- **Needs:** lib/changelog-entries.ts and the policy archive.
- **On a narrow window:** The row of apps scrolls sideways and each date stands above its release.
- **Sign-in:** No.
- **Title:** "Release notes"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ReleaseNotesPage`](../../../apps/web/app/release-notes/ReleaseNotesPage.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/ReleaseAnnouncementPage.embedded.test.tsx`; in a browser, signed out, by CI `changelog-touch-targets.spec.ts`, `company-pages.spec.ts`, `release-notes.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/release-notes/page.tsx`](../../../apps/web/app/release-notes/page.tsx)
- **Known:** Seen

<a id="page-release-notes-slug"></a>

### `/release-notes/[slug]` One release

The lines of one release by app.

- **A person can:**
  - Go to the release before or after
- **Needs:** One entry of lib/changelog-entries.ts; the address is its date.
- **On a narrow window:** One column.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/release-notes/[slug]/page.tsx`
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`ReleaseLines`](../../../apps/web/features/site/company/ReleaseLog.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`EmbeddedVariant`](../../../apps/web/app/release-notes/EmbeddedVariant.tsx)
- **Rendered:** On the server; its addresses are listed by `generateStaticParams`
- **Tests:** in a browser, signed out, by CI `public-route-inventory.spec.ts`
- **Page file:** [`apps/web/app/release-notes/[slug]/page.tsx`](../../../apps/web/app/release-notes/[slug]/page.tsx)
- **Known:** Seen

<a id="page-security"></a>

### `/security` Security

Where data lives and how accounts, data and tool use are protected, for the three ways to run.

- **A person can:**
  - Mark Local, own key or Cloud and follow it through the table
  - Report a vulnerability by email
- **Needs:** Counts and times that come from the code, through lib/legal/published-counts.ts and published-cron-schedules.ts.
- **On a narrow window:** Below 1024 px only the chosen way is shown, and the contents stand above the text.
- **Sign-in:** No.
- **Title:** "Security: where data lives and who can read it"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`BoundaryLanes`](../../../apps/web/features/site/organisations/BoundaryLanes.tsx), [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`SideIndex`](../../../apps/web/features/site/organisations/SideIndex.tsx), [`SecurityPart`](../../../apps/web/features/site/organisations/SecurityPart.tsx), [`Facts`](../../../apps/web/features/site/organisations/Facts.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `enterprise-surface.spec.ts`, `organisation-pages.spec.ts`, `public-header-scroll.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/security/page.tsx`](../../../apps/web/app/security/page.tsx)
- **Known:** Seen

<a id="page-sitemap-page"></a>

### `/sitemap-page` Sitemap

The fixed public pages in one list.

- **A person can:**
  - Mark pages by name or address
- **Needs:** lib/seo/public-pages.ts with the comparisons, use cases and blog posts.
- **On a narrow window:** The sections stand in one column.
- **Sign-in:** No.
- **Title:** "Sitemap"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`PageIndex`](../../../apps/web/features/site/reading/PageIndex.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/public-sitemaps.test.ts`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/sitemap-page/page.tsx`](../../../apps/web/app/sitemap-page/page.tsx)
- **Known:** Seen

<a id="page-skills"></a>

### `/skills` Skills

A visitor finds the built-in skills. A signed-in person goes to the skills in Settings.

- **A person can:**
  - Search the built-in skills
  - Pick one in the example message box and open a chat with it
  - Sign in
- **Needs:** The skill catalog on the server and the server's answer on who is signed in.
- **On a narrow window:** The index of skills stands in one column.
- **Sign-in:** No: the page reads the session when there is one and answers accordingly.
- **Title:** "AI skills: reusable instructions for a task"
- **Layouts:** `app/layout.tsx` > `app/skills/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SettingsModalRedirect`](../../../apps/web/features/settings/components/SettingsModalRedirect.tsx), [`SignedOutSkills`](../../../apps/web/app/skills/SignedOutSkills.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** beside the page `__tests__/SkillsSignedOut.test.tsx`; in a browser, signed out, by CI `public-identity-pages.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`, `qa-04-ui-sweep.spec.ts`, `qa-05-responsive.spec.ts`, `settings-deep-links.spec.ts`
- **Page file:** [`apps/web/app/skills/page.tsx`](../../../apps/web/app/skills/page.tsx)
- **Known:** Read

<a id="page-sla"></a>

### `/sla` Service levels

What support promises, and that no uptime figure is promised.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "SLA"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `enterprise-surface.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/sla/page.tsx`](../../../apps/web/app/sla/page.tsx)
- **Known:** Seen

<a id="page-status"></a>

### `/status` Service status

The hosted checks with the time they ran, and what they do not cover.

- **A person can:**
  - Read each check
  - Report a problem
- **Needs:** The health checks, called on the server, and the service level query.
- **On a narrow window:** The checks stack: name and result above, explanation below.
- **Sign-in:** No.
- **Title:** "Service status"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading `app/status/loading.tsx`; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`Notes`](../../../apps/web/features/site/reading/Paper.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server; `dynamic` is `force-dynamic`
- **Tests:** beside the page `__tests__/StatusPage.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`, `status-first-screen.spec.ts`; in a browser, started by hand `chat-visual-polish.spec.ts`, `menus-above-product-notices.spec.ts`, `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/status/page.tsx`](../../../apps/web/app/status/page.tsx)
- **Known:** Seen

<a id="page-subprocessors"></a>

### `/subprocessors` Subprocessors

The companies that process data for the service.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Subprocessors"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`Notes`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `enterprise-surface.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/subprocessors/page.tsx`](../../../apps/web/app/subprocessors/page.tsx)
- **Known:** Seen

<a id="page-support"></a>

### `/support` Support

How to reach support and what each plan can count on.

- **A person can:**
  - Open the support messenger
  - Search the help articles from the example panel
  - Write a bug report and open it in a mail app
- **Needs:** The support messenger, which can be switched off.
- **On a narrow window:** The panel moves under the heading.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/support/page.tsx`
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx), [`MessageSupportButton`](../../../apps/web/features/support/components/MessageSupportButton.tsx), [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`SupportPanel`](../../../apps/web/features/site/reading/SupportPanel.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`BugDraft`](../../../apps/web/features/site/reading/BugDraft.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/SupportFromPhone.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`, `support-messenger-hosts.spec.ts`, `support-messenger-signed-out.spec.ts`, `support-messenger-visual.spec.ts`; in a browser, started by hand `support-desk-journey.spec.ts`, `support-desk-lifecycle.spec.ts`, `support-desk-notifications.spec.ts`, `support-desk-refund-review.spec.ts`, `support-desk-takeover.spec.ts`
- **Page file:** [`apps/web/app/support/page.tsx`](../../../apps/web/app/support/page.tsx)
- **Known:** Seen

<a id="page-supported-countries"></a>

### `/supported-countries` Supported countries

Where the service is offered and where not.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Supported countries and regions"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/supported-countries/page.tsx`](../../../apps/web/app/supported-countries/page.tsx)
- **Known:** Seen

<a id="page-teams"></a>

### `/teams` Teams

What a team gets, what a seat costs and what an admin controls.

- **A person can:**
  - Set the number of standard and premium seats and see the monthly total
  - Take that number to the pricing page
  - Invite and remove people in an example console
- **Needs:** The seat prices and limits from the billing catalog.
- **On a narrow window:** The seat counter moves under the heading and the boxes stand in one column.
- **Sign-in:** No.
- **Title:** "AI workspace for teams: seats, roles and controls"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`SeatOrder`](../../../apps/web/features/site/organisations/SeatOrder.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`SeatStage`](../../../apps/web/features/site/organisations/InviteConsole.tsx), [`Window`](../../../apps/web/features/site/components/Window.tsx), [`ConsoleScenePreview`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx), [`MembersBody`](../../../apps/web/features/site/organisations/InviteConsole.tsx), [`ProjectBox`](../../../apps/web/features/site/organisations/TeamBoxes.tsx), [`ResearchBox`](../../../apps/web/features/site/organisations/TeamBoxes.tsx), [`PolicyBox`](../../../apps/web/features/site/organisations/TeamBoxes.tsx), [`ConnectorsBox`](../../../apps/web/features/site/organisations/TeamBoxes.tsx), [`OwnKeysBox`](../../../apps/web/features/site/organisations/TeamBoxes.tsx) and 1 more
- **Rendered:** On the server
- **Tests:** beside the page `page.test.tsx`; in a browser, signed out, by CI `enterprise-surface.spec.ts`, `landing-keyboard.spec.ts`, `organisation-pages.spec.ts`, `public-first-viewport.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/teams/page.tsx`](../../../apps/web/app/teams/page.tsx)
- **Known:** Seen

<a id="page-terms"></a>

### `/terms` Terms of service

The contract for using the product.

- **A person can:**
  - Follow the contents
  - Print or copy the link
  - Open earlier versions
- **Needs:** The text in the page, its date in lib/legal-constants.ts and its earlier versions in content/legal/policy-archive.
- **On a narrow window:** The contents become one bar that says where the reader is and opens into the list.
- **Sign-in:** No.
- **Title:** "Terms of service"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`Paper`](../../../apps/web/features/site/reading/Paper.tsx), [`PaperHead`](../../../apps/web/features/site/reading/Paper.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`PaperBody`](../../../apps/web/features/site/reading/Paper.tsx), [`Clause`](../../../apps/web/features/site/reading/Paper.tsx), [`ClauseTitle`](../../../apps/web/features/site/reading/Paper.tsx), [`Terms`](../../../apps/web/features/site/reading/Paper.tsx), [`DocActions`](../../../apps/web/features/site/reading/Paper.tsx), [`DocAction`](../../../apps/web/features/site/reading/Paper.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/CancelLink.test.tsx`, `__tests__/PurchasedCredits.test.tsx`; in a browser, signed out, by CI `enterprise-surface.spec.ts`, `policy-version-history.spec.ts`, `qa-14-public-route-contrast.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/terms/page.tsx`](../../../apps/web/app/terms/page.tsx)
- **Known:** Seen

<a id="page-trust"></a>

### `/trust` Trust center

Every security and compliance claim with its date and its state.

- **A person can:**
  - Search the claims and show one state
  - Open the reason of a claim
  - Ask the page for its own security headers
- **Needs:** The claims in the page and a request to the same address for the headers.
- **On a narrow window:** The states wrap under the search field and the claims stand in one column.
- **Sign-in:** No.
- **Title:** "Trust center: security and compliance status"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`PageLink`](../../../apps/web/shared/components/layout/EmbeddedPage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`RelativeDate`](../../../apps/web/shared/components/RelativeDate.tsx), [`PolicyVersionsLink`](../../../apps/web/shared/components/legal/PolicyVersionsLink.tsx), [`Contents`](../../../apps/web/features/site/organisations/Contents.tsx), [`ClaimLedger`](../../../apps/web/features/site/organisations/ClaimLedger.tsx), [`HeaderCheck`](../../../apps/web/features/site/organisations/HeaderCheck.tsx), [`Facts`](../../../apps/web/features/site/organisations/Facts.tsx), [`RelatedPages`](../../../apps/web/features/site/organisations/RelatedPages.tsx), [`RelatedPage`](../../../apps/web/features/site/organisations/RelatedPages.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `enterprise-surface.spec.ts`, `organisation-pages.spec.ts`, `qa-14-public-route-contrast.spec.ts`, `seo-content.spec.ts`; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/trust/page.tsx`](../../../apps/web/app/trust/page.tsx)
- **Known:** Seen

<a id="page-use-cases"></a>

### `/use-cases` Use cases

Four kinds of teams, each with the app they start from.

- **A person can:**
  - Move along a rail of four windows by name, by arrow or by hand
  - Open the page of a team
- **Needs:** Nothing beyond the page itself.
- **On a narrow window:** The rail shows one window at a time and scrolls by hand.
- **Sign-in:** No.
- **Title:** "AI use cases for small teams"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`TerminalAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`ProjectWindow`](../../../apps/web/features/marketing/components/FeatureScenes.tsx), [`AgentRunWindow`](../../../apps/web/features/marketing/components/FeatureScenes.tsx), [`ResearchWindow`](../../../apps/web/features/marketing/components/FeatureScenes.tsx), [`Window`](../../../apps/web/features/site/components/Window.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`UseCases`](../../../apps/web/features/site/use-cases/UseCases.tsx)
- **Rendered:** On the server
- **Tests:** beside the page `__tests__/use-cases-metadata.test.ts`; in a browser, signed out, by CI `enterprise-surface.spec.ts`, `public-first-viewport.spec.ts`, `public-preview-placement.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/use-cases/page.tsx`](../../../apps/web/app/use-cases/page.tsx)
- **Known:** Seen

<a id="page-use-cases-slug"></a>

### `/use-cases/[slug]` One use case

One job: how it starts, why the product fits and the facts to check.

- **A person can:**
  - Send a first message or copy a first command, depending on the job
  - Follow the links to plans and apps
- **Needs:** One entry of USE_CASE_CONTENT; any other address is not found.
- **On a narrow window:** The opening, the window and the boxes stand in one column.
- **Sign-in:** No.
- **Title:** built for each address by `generateMetadata` in `app/use-cases/[slug]/page.tsx`
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/use-cases/[slug]/not-found.tsx`
- **Built from:** [`TerminalAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`ResearchWindow`](../../../apps/web/features/marketing/components/FeatureScenes.tsx), [`AgentRunWindow`](../../../apps/web/features/marketing/components/FeatureScenes.tsx), [`ProjectWindow`](../../../apps/web/features/marketing/components/FeatureScenes.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`UseCaseBrief`](../../../apps/web/features/site/use-cases/UseCaseBrief.tsx)
- **Rendered:** On the server; its addresses are listed by `generateStaticParams`
- **Tests:** in a browser, signed out, by CI `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/use-cases/[slug]/page.tsx`](../../../apps/web/app/use-cases/[slug]/page.tsx)
- **Known:** Seen

<a id="page-vscode-extension"></a>

### `/vscode-extension` AGI Code for VS Code

The extension for the editor, shown with its slash commands, change review and attachments.

- **A person can:**
  - Try six slash commands in the example editor
  - Accept, reject or restore two proposed changes
  - Take attachments off an example question
  - Install from the Visual Studio Marketplace
- **Needs:** The release state of the extension.
- **On a narrow window:** The two examples and the two parts of the last section stand under each other.
- **Sign-in:** No.
- **Title:** "AI coding agent for VS Code"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`EditorScene`](../../../apps/web/features/site/developers/EditorScene.tsx), [`ModelPick`](../../../apps/web/features/site/developers/vscode/ModelPick.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`Action`](../../../apps/web/features/site/components/Action.tsx), [`SlashStage`](../../../apps/web/features/site/developers/vscode/SlashStage.tsx), [`DiffReview`](../../../apps/web/features/site/developers/vscode/DiffReview.tsx), [`ContextChips`](../../../apps/web/features/site/developers/vscode/ContextChips.tsx), [`EnterpriseAccess`](../../../apps/web/features/site/developers/Parts.tsx), [`More`](../../../apps/web/features/site/developers/Parts.tsx), [`Term`](../../../apps/web/features/site/developers/Term.tsx), [`StatusLine`](../../../apps/web/features/site/developers/Term.tsx), [`Row`](../../../apps/web/features/site/developers/Term.tsx) and 2 more
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `developer-pages.spec.ts`, `download-page.spec.ts`, `home-surface-explorer.spec.ts`, `landing-keyboard.spec.ts`, `public-entry-points.spec.ts` and 3 more; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/vscode-extension/page.tsx`](../../../apps/web/app/vscode-extension/page.tsx)
- **Known:** Seen

<a id="page-waitlist"></a>

### `/waitlist` Enterprise contact list

A visitor asks to be contacted about an Enterprise contract. Not indexed.

- **A person can:**
  - Leave an email address with consent
  - Read which ways are open without the list
- **Needs:** The public waitlist route and the release state.
- **On a narrow window:** The form moves under the letter.
- **Sign-in:** No.
- **Title:** "Enterprise contact list"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`ContractList`](../../../apps/web/features/site/apps/lists/ListSections.tsx), [`PublicWaitlistForm`](../../../apps/web/features/marketing/components/PublicWaitlistForm.tsx), [`OpenWays`](../../../apps/web/features/site/apps/lists/ListSections.tsx)
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `app-pages.spec.ts`, `public-page-header.spec.ts`, `qa-14-public-route-contrast.spec.ts`
- **Page file:** [`apps/web/app/waitlist/page.tsx`](../../../apps/web/app/waitlist/page.tsx)
- **Known:** Seen

<a id="page-web"></a>

### `/web` AGI Chat on the web

The browser app shown as a browser with working tabs.

- **A person can:**
  - Switch between six parts of the app in the example browser
  - Open the page of each part
  - Try it for free or see the plans
- **Needs:** The release state of the web app and the plans that include Deep Research.
- **On a narrow window:** Below 800 px the tabs of the example browser show icons and only the open one keeps its name.
- **Sign-in:** No.
- **Title:** "AGI Chat: multi-model AI chat in your browser"
- **Layouts:** `app/layout.tsx`
- **Boundaries:** loading none; error `app/error.tsx`; not found `app/not-found.tsx`
- **Built from:** [`ResearchAskPreview`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx), [`ResearchPlanStepPreview`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx), [`ResearchReportPreview`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx), [`WebAppPreview`](../../../apps/web/features/marketing/components/app-preview/AppPreviews.tsx), [`ArtifactScenePreview`](../../../apps/web/features/marketing/components/app-preview/ScenePreviews.tsx), [`ProjectWindow`](../../../apps/web/features/marketing/components/FeatureScenes.tsx), [`ResearchWindow`](../../../apps/web/features/marketing/components/FeatureScenes.tsx), [`AgentRunWindow`](../../../apps/web/features/marketing/components/FeatureScenes.tsx), [`MemoryWindow`](../../../apps/web/features/marketing/components/FeatureScenes.tsx), [`SitePage`](../../../apps/web/features/site/components/SitePage.tsx), [`WebHero`](../../../apps/web/features/site/apps/web/WebSections.tsx), [`WebParts`](../../../apps/web/features/site/apps/web/WebSections.tsx) and 4 more
- **Rendered:** On the server
- **Tests:** in a browser, signed out, by CI `app-pages.spec.ts`, `home-surface-explorer.spec.ts`, `landing-keyboard.spec.ts`, `public-first-viewport.spec.ts`, `public-preview-placement.spec.ts` and 2 more; in a browser, started by hand `phone-layout-rules.spec.ts`
- **Page file:** [`apps/web/app/web/page.tsx`](../../../apps/web/app/web/page.tsx)
- **Known:** Seen
