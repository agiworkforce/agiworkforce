# Workspace settings and invitations

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Settings, Workspace: details, seats, invitations, members, ownership and leaving; the invitation page; single sign-on; and the workspace's shared things. The console's own pages are in `workspace/console-people-and-policy.md`.

## Covers

- `web:/invite`
- `web:/settings/team`
- `dialog:web/team-section`
- `panel:web/workspace-console-pointer`
- `panel:web/sso-panel`
- `panel:web/team-invitation-acceptance`
- `panel:web/organization-sharing-section`
- `settings:web/team`

## Flow TEAM-SETTINGS-01: The workspace page

Covers: `web:/settings/team`, `settings:web/team`, `dialog:web/team-section`, `panel:web/workspace-console-pointer`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `team` (Set up SIGN-IN team), window 1280 by 800, gate on Normal.
- State: `pnpm dev:accounts reset team` and `team-member`. The workspace is "Test workspace (team)" with 2 seats, both held.
- Anchors: Settings on "Workspace"; a row "Workspace administration"; the title "Workspace".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/settings/team` | Settings on "Workspace" with "Manage workspace details and the AGI accounts with access." and "How workspaces work" | 30 s |
| 2 | Look at the top | "Workspace administration" with an arrow, and a row "Workspace" with a list that shows "Test workspace (team), Owner" | 10 s |
| 3 | Look at "Workspace details" | "Plan: Team", "Workspace name", "Workspace slug" and "Save workspace" | 5 s |
| 4 | Look at "Seats & billing" | "Licensed" 2, "In use" 2, "Available" 0, "Change seats", "Manage billing" and "Active members and pending invitations each reserve one seat." | 5 s |
| 5 | Scroll to "Invite teammate" | "Invitations expire after 7 days.", "Email address", "Role" showing "Member role", a greyed out "Create invitation" and "No seats are available. Revoke an invitation, remove a member, or buy more seats." | 5 s |
| 6 | Look at "Members" | Two people, yours marked "(you)" with "Owner role"; the other with a list "Member role" and a bin button | 5 s |
| 7 | Click the other person's role list | "Viewer role", "Member role" and "Admin role" (the list is read aloud as "Role for" and the name) | 2 s |
| 8 | Choose "Viewer role" | A question "Change member role?" ending "The workspace must always retain at least one owner.", with "Cancel" and "Change role" | 3 s |
| 9 | Click "Cancel" | The list shows "Member role" again | 3 s |
| 10 | Click the bin ("Remove" and the name) | "Remove team member?" with "Remove member" and "Cancel" | 3 s |
| 11 | Click "Cancel" | Both people are still there | 3 s |
| 12 | Scroll to "Workspace ownership" | "Billing stays with the person who bought the plan.", "New owner" showing "Choose a member", "Your role afterwards" showing "Admin", and a greyed out "Transfer ownership"; the lists are read aloud as "Member to receive ownership" and "Your role after the transfer" | 3 s |
| 13 | Click the "New owner" list | The other person is in it | 2 s |
| 14 | Choose the other person | "Transfer ownership" is dark | 2 s |
| 15 | Click "Transfer ownership" | "Transfer ownership?" saying who gains and what you lose, "Billing does not move." and "If you bought the plan, your card keeps being charged until you cancel it in Settings > Billing." | 3 s |
| 16 | Click "Cancel" | Nothing changed | 3 s |
| 17 | Scroll to "Delete this workspace" | A sentence that names 2 members, and "Delete workspace" | 3 s |
| 18 | Scroll to "Workspace membership" | "Choose a successor. Ownership moves to them as you leave.", "New owner" and a greyed out "Transfer ownership and leave"; the list is read aloud as "New workspace owner" | 3 s |
| 19 | Click the "Workspace membership" "New owner" list | "Choose a member" and the other person | 2 s |
| 20 | Choose the other person | "Transfer ownership and leave" is dark | 2 s |
| 21 | Click "Transfer ownership and leave" | "Transfer ownership and leave?" with "Transfer and leave", "Billing does not move." and "You cannot undo this yourself." at the end | 3 s |
| 22 | Click "Cancel" | You are still the owner | 3 s |
| 23 | Click "Delete workspace" | The page where deletion is typed; nothing is deleted | 30 s |
| 24 | Go back | The app again | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 25 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 26 | Loading | Open `http://localhost:3000/settings/team` | "Loading workspace settings…", then "Loading members…" may follow, then the page | 60 s |
| 27 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 28 | Input limits | Clear "Workspace name" | The field is empty | 2 s |
| 29 | Input limits | Click "Save workspace" | The browser asks you to fill in the field; nothing is saved | 3 s |
| 30 | Input limits | Type `   ` in "Workspace name" | Three spaces stand in the field | 2 s |
| 31 | Input limits | Click "Save workspace" | The browser says the value does not match the wanted format; nothing is saved | 3 s |
| 32 | Input limits | Clear "Workspace name" | The field is empty | 2 s |
| 33 | Input limits | Type `QA <b>😀 مرحبا` in "Workspace name" | The characters stand as typed; the field takes at most 120 | 2 s |
| 34 | Input limits | Click "Workspace slug" | The cursor blinks in it | 1 s |
| 35 | Input limits | Press Command A | The slug is marked | 1 s |
| 36 | Input limits | Type `QA Slug` | The words show as "qa slug" | 2 s |
| 37 | Input limits | Click "Save workspace" | The browser says the value does not match the wanted format | 3 s |
| 38 | Input limits | Clear "Workspace slug" | The field is empty | 2 s |
| 39 | Input limits | Type `agi-dev-team-premium` in "Workspace slug" | The words stand in the field | 2 s |
| 40 | Error | Click "Save workspace" | A toast "Failed to update organization settings" and under the fields "That organization slug is already taken" | 20 s |
| 41 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 42 | Offline | Click "Save workspace" | "Could not reach the server." under the fields; your words stay | 30 s |
| 43 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 44 | Refresh | Reload | The saved name "Test workspace (team)" is back: unsaved words are gone without a question | 30 s |
| 45 | Error | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 46 | Repeated press | Rapid-click "Save workspace" | "Saving…" with the button greyed out, one change on the gate's page, then the toast "Organization settings updated" | 30 s |
| 47 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 48 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 49 | Error | Open `http://localhost:3000/settings/team` | "Workspace settings could not be loaded." with "Try again" | 60 s |
| 50 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 51 | Error | Click "Try again" | The workspace page | 30 s |
| 52 | Session ends while idle | Set up SESSION-REVOKED | The first screen is unchanged | 5 s |
| 53 | Session ends while idle | Click "Save workspace" | Words under the fields, and no toast that says it was saved | 20 s |
| 54 | Session ends mid-action | Set up SIGN-IN team | Signed in again | 15 s |
| 55 | Session ends mid-action | Open `http://localhost:3000/settings/team` | The page with the saved name | 30 s |
| 56 | Session ends mid-action | Type ` QA` in "Workspace name" | The words stand in the field | 2 s |
| 57 | Session ends mid-action | Set up SESSION-END | Nothing was saved: the second tab logged out and the first was not reloaded | 60 s |
| 58 | Session ends mid-action | Set up SIGN-IN team | Signed in; the name is "Test workspace (team)" | 15 s |
| 59 | Empty | Set up SIGN-IN premium | Signed in as an account with no workspace | 30 s |
| 60 | Empty | Open `http://localhost:3000/settings/team` | "Choose Team seats", and no row "Workspace administration" | 30 s |
| 61 | Empty | Open `http://localhost:3000/workspace` | "No workspace selected" with why this page has nothing to show and "Open workspace settings" | 30 s |
| 62 | Empty | Set up SIGN-IN team-member | Signed in as a member | 30 s |
| 63 | Empty | Open `http://localhost:3000/settings/team` | The workspace page with no row "Workspace administration" | 30 s |
| 64 | Empty | Open `http://localhost:3000/workspace` | "You do not administer this workspace" with your role | 30 s |

### Pass

Every destructive choice asked first and was cancelled, wrong input saved nothing, and the workspace is as it was.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Add the requests on the gate's page.

### Reset

1. `pnpm dev:accounts reset team`. If the name or slug changed, set it back to "Test workspace (team)" and `agi-dev-team`. Set the gate to Normal.

## Flow TEAM-INVITE-02: Invite, accept and remove

Covers: `web:/invite`, `panel:web/team-invitation-acceptance`, `dialog:web/team-section`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `team-premium`, window 1280 by 800, gate on Normal. A second browser for `free`.
- State: reset `team-premium` and `free`. No pending invitation. No mail key, so nothing is sent.
- Anchors: "Invite teammate" on Settings, Workspace; "Pending invitations" with "0 pending invitations".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/settings/team` | "Pending invitations" with "No pending invitations." | 30 s |
| 2 | Type `agi-dev-free+clerk_test@example.com` in "Email address" | The words stand in the field (the field is read aloud as "Invitee email", the role list as "Invitation role") | 3 s |
| 3 | Click "Create invitation" | "Creating…", a toast "Invitation created. Copy the private link to share it.", and a box "Private link for" that address with "No transactional email provider is configured. Send this link to the invited address yourself; it expires with the invitation." | 30 s |
| 4 | Click "Copy link" | The button reads "Copied"; the link field is read aloud as "Private invitation link" | 3 s |
| 5 | Look at "Pending invitations" | "1 pending invitation" and a row with the address, "Member, expires" and a date, "New link" and "Revoke" (read aloud "Renew invitation for" and "Revoke invitation for" with the address) | 5 s |
| 6 | Click "New link" | A toast "A new private invitation link is ready." and the box says "The previous link is now invalid; send this one instead." after its first sentence | 20 s |
| 7 | Click "Copy link" | "Copied" | 3 s |
| 8 | Open the copied link in the second browser, signed out | "Join the workspace." with "Sign in to continue" and "Create account" | 30 s |
| 9 | Click "Sign in to continue" | The sign-in page | 20 s |
| 10 | Click "Log In" | The heading "Log In", the field "Email address" with the cursor in it, "Continue" and "Back" | 2 s |
| 11 | Type `agi-dev-free+clerk_test@example.com` in the address field of the sign-in page | The words stand in the field | 3 s |
| 12 | Press Return | The field for the code | 20 s |
| 13 | Type `424242` | The invitation page again with "Accept invitation" and "Decline" | 40 s |
| 14 | Click "Decline" | "Decline this invitation?" with "Keep invitation" and "Decline invitation" | 3 s |
| 15 | Click "Keep invitation" | Both buttons again | 3 s |
| 16 | Click "Decline" | "Decline this invitation?" | 3 s |
| 17 | Click "Decline invitation" | "Declining…", then "Invitation declined." with "Return to AGI" | 30 s |
| 18 | Switch to the first browser | The settings of the owner | 3 s |
| 19 | Reload | "No pending invitations." and one person in "Members" | 30 s |
| 20 | Type `agi-dev-free+clerk_test@example.com` in "Email address" | The words stand in the field | 3 s |
| 21 | Click "Create invitation" | A new private link | 30 s |
| 22 | Click "Copy link" | "Copied" | 3 s |
| 23 | Switch to the second browser | The page that said "Invitation declined." | 3 s |
| 24 | Open the newly copied link there | "Join the workspace." with "Accept invitation" and "Decline" | 30 s |
| 25 | Click "Accept invitation" | "Joining…", then "Invitation accepted as member." with "Open workspace settings" | 30 s |
| 26 | Click "Open workspace settings" | Settings, "Workspace", "Test workspace (team-premium)" with "Member role", fields that cannot be typed in, "You will immediately lose access." and "Leave workspace" | 30 s |
| 27 | Click "Leave workspace" | "Leave workspace?" with "Leave workspace" and "Cancel" | 3 s |
| 28 | Click "Cancel" | You are still a member | 3 s |
| 29 | Switch to the first browser | The settings of the owner | 3 s |
| 30 | Reload | "Members" shows two people and "No pending invitations." | 30 s |
| 31 | Click the bin ("Remove" and the new name) | "Remove team member?" | 3 s |
| 32 | Click "Remove member" | A toast "Team member removed" and one person in "Members" | 30 s |
| 33 | Type `agi-dev-free+clerk_test@example.com` in "Email address" | The words stand in the field | 3 s |
| 34 | Click "Create invitation" | A new private link | 30 s |
| 35 | Click "Dismiss invitation link" (the x) | The box is gone; the row under "Pending invitations" stays | 3 s |
| 36 | Click "Revoke" | "Revoke invitation?" with "Revoke invitation" and "Cancel" | 3 s |
| 37 | Click "Revoke invitation" | A toast "Invitation revoked and its seat released." and "No pending invitations." | 20 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 38 | Empty | Open `http://localhost:3000/invite` | "This invitation link is missing or incomplete. Ask the workspace administrator for a new private link." with "Return to AGI" | 20 s |
| 39 | Input limits | Open `http://localhost:3000/settings/team` | The workspace page | 30 s |
| 40 | Input limits | Click "Create invitation" | The browser asks you to fill in the address; nothing is created | 3 s |
| 41 | Input limits | Type `QA <b>` in "Email address" | The words stand in the field | 2 s |
| 42 | Input limits | Click "Create invitation" | The browser says it is not an address | 3 s |
| 43 | Input limits | Clear "Email address" | The field is empty | 2 s |
| 44 | Input limits | Type `agi-dev-team-premium+clerk_test@example.com` | The words stand in the field | 3 s |
| 45 | Error | Click "Create invitation" | "That person is already a member of this organization" under the form and as a toast | 20 s |
| 46 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 47 | Offline | Click "Create invitation" | "Could not reach the server." and no new row | 30 s |
| 48 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 49 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 50 | Loading | Clear "Email address" | The field is empty | 2 s |
| 51 | Loading | Type `qa-invite@example.com` in "Email address" | The words stand in the field | 2 s |
| 52 | Repeated press | Rapid-click "Create invitation" | "Creating…" and, after it, one pending row and one request on the gate's page | 40 s |
| 53 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 54 | Refresh | Reload | The pending row is there; the private link is gone for good | 30 s |
| 55 | Session ends while idle | Set up SESSION-REVOKED | The first screen is unchanged | 5 s |
| 56 | Session ends while idle | Click "New link" | A toast that is not "A new private invitation link is ready." and no new link | 20 s |
| 57 | Session ends mid-action | Set up SIGN-IN team-premium | Signed in again | 15 s |
| 58 | Session ends mid-action | Open `http://localhost:3000/settings/team` | The pending row | 30 s |
| 59 | Session ends mid-action | Type `qa-two@example.com` in "Email address" | The words stand in the field | 2 s |
| 60 | Session ends mid-action | Set up SESSION-END | The first tab loses the workspace; nothing was created | 60 s |
| 61 | Session ends mid-action | Set up SIGN-IN team-premium | Signed in; one pending row only | 15 s |

### Pass

One link was made, renewed, accepted once by the invited account, the member removed, one invitation declined and one revoked; no mail left the Mac.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Do not paste an invitation link into the report.

### Reset

1. Revoke every pending row. Reset `team-premium` and `free`. Set the gate to Normal.

## Flow TEAM-SSO-03: Single sign-on and shared things

Covers: `panel:web/sso-panel`, `panel:web/organization-sharing-section`, `dialog:web/team-section`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `enterprise`, window 1280 by 800, gate on Normal.
- State: no SSO connection; nothing shared.
- Anchors: "Single sign-on (SAML / OIDC)" at the bottom of Settings, Workspace.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Open `http://localhost:3000/settings/team` | "Plan: Enterprise", "Review contract" under "Seats & billing", and at the bottom "Send your domain's sign-in to a SAML or OIDC provider, after proving it by DNS." with "No SSO connections yet." | 30 s |
| 2 | Look at the form | "Email domain" (grey "example.com"), "Protocol" showing "SAML 2.0", "Display name" (grey "Okta"), "IdP metadata URL" (grey "https://example.okta.com/app/.../sso/saml/metadata") and "Add connection" | 3 s |
| 3 | Click "Protocol" | "SAML 2.0" and "OIDC" | 2 s |
| 4 | Choose "OIDC" | "OIDC discovery URL" (grey "https://idp.example.com/.well-known/openid-configuration"), "OIDC client ID" and "Asked for on activation, passed to the provider and never stored here." | 3 s |
| 5 | Click "Protocol" | The list | 2 s |
| 6 | Choose "SAML 2.0" | "IdP metadata URL" again | 2 s |
| 7 | Type `qa-agi.example.org` in "Email domain" | The words stand in the field | 2 s |
| 8 | Type `QA IdP` in "Display name" | The words stand in the field | 2 s |
| 9 | Type `https://idp.example.com/metadata` in "IdP metadata URL" | The words stand in the field | 2 s |
| 10 | Click "Add connection" | A card "QA IdP", "SAML, qa-agi.example.org", "Domain not verified", "Record type" TXT, "Record name", "Record value", "Verify domain", "Reissue challenge" and "Remove" | 30 s |
| 11 | Click "Reissue challenge" | "Reissue this domain challenge?" with "Reissue challenge" and "Cancel" | 3 s |
| 12 | Click "Cancel" | The record value is unchanged | 3 s |
| 13 | Click "Remove" | "Remove this SSO connection?" with "Remove connection" | 3 s |
| 14 | Click "Remove connection" | "No SSO connections yet." | 30 s |
| 15 | Open `http://localhost:3000/workspace/sharing` | "Sharing", "Who is in your organization" with "1 member" and "your role: owner", "Shared projects" with "Select one of your projects…" and "Share project with organization", "Shared conversations", "Shared artifacts" and "Shared connectors" with "Select one of your connectors…" and "Share connector with organization" | 30 s |
| 16 | Look at the two share buttons | Both greyed out; under them "Nothing is shared yet." and "No connectors are shared yet." | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 17 | Input limits | Open `http://localhost:3000/settings/team` | The workspace page with the SSO form | 30 s |
| 18 | Input limits | Click "Add connection" | The browser asks you to fill in the domain | 3 s |
| 19 | Input limits | Type `ab` in "Email domain" | The words stand in the field | 2 s |
| 20 | Input limits | Type `https://idp.example.com/metadata` in "IdP metadata URL" | The words stand in the field | 2 s |
| 21 | Error | Click "Add connection" | "Enter a company domain, such as example.com." under "Email domain"; the field has the cursor | 20 s |
| 22 | Input limits | Clear "Email domain" | The field is empty | 2 s |
| 23 | Input limits | Type `gmail.com` in "Email domain" | The words stand in the field | 2 s |
| 24 | Error | Click "Add connection" | "Use a company domain your organization controls. Public email domains cannot be claimed." | 20 s |
| 25 | Offline | Clear "Email domain" | The field is empty | 2 s |
| 26 | Offline | Type `qa-agi.example.org` in "Email domain" | The words stand in the field | 2 s |
| 27 | Offline | Set up GATE-OFFLINE | The gate's page says "Network gate: No connection" | 2 s |
| 28 | Offline | Click "Add connection" | "Could not create the SSO connection." and your words stay | 30 s |
| 29 | Offline | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 30 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 31 | Repeated press | Rapid-click "Add connection" | The button does nothing after the first press; one card "qa-agi.example.org" and one request | 40 s |
| 32 | Loading | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 33 | Refresh | Reload | The card is there | 30 s |
| 34 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 35 | Error | Open `http://localhost:3000/workspace/sharing` | "The network gate answered instead of the server." in red, and no cards | 60 s |
| 36 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 37 | Loading | Reload | The four cards | 30 s |
| 38 | Session ends while idle | Set up SESSION-REVOKED | The first screen is unchanged | 5 s |
| 39 | Session ends while idle | Reload | A sign-in page | 20 s |
| 40 | Session ends mid-action | Set up SIGN-IN enterprise | Signed in again | 15 s |
| 41 | Session ends mid-action | Open `http://localhost:3000/settings/team` | The card is there | 30 s |
| 42 | Session ends mid-action | Set up SESSION-END | The first tab loses the workspace; the card was already saved | 60 s |
| 43 | Session ends mid-action | Set up SIGN-IN enterprise | Signed in; the card is there | 15 s |
| 44 | Empty | Look at the SSO part after step 14 | "No SSO connections yet." is the empty state seen there | 3 s |

### Pass

A connection was added and removed with a question first, wrong domains were refused in plain words, and the sharing page showed its empty state.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited.

### Reset

1. Remove every SSO card. Set the gate to Normal.

## Flow TEAM-04: Needs more than this Mac

Covers: `dialog:web/team-section`, `panel:web/sso-panel`, `panel:web/organization-sharing-section`, `panel:web/team-invitation-acceptance`

First run: to confirm

### Preconditions and visual anchors

- Start: signed in as `team`, window 1280 by 800, gate on Normal.
- State: needs a real Stripe test seat subscription, a Team plan without a workspace, real DNS and identity provider, a mail box, or things already shared.
- Anchors: "Seats & billing" and the SSO card.

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Look for Premium seats | BLOCKED: needs a paid seat subscription: "Premium seats", a "Seat type for" list, "Reduce to (seats)", "Reduce seats", "Pay the invoice". After a handover, while the previous owner still pays, the new owner sees the same seat lists and can give out paid Premium seats that are free; one more Premium seat is refused with "The plan that pays for this workspace belongs to someone who no longer owns it, so no Premium seat can be added to it." Once the plan has ended: "This workspace is on the Free plan. Workspace administration needs a Team or Enterprise workspace plan. You can still remove people and revoke invitations.", with the bin beside each member and "Revoke" beside each invitation, and no "Invite teammate", role list or "New link". An invitation opened then says "This workspace has no active plan, so nobody can join it right now." | 3 s |
| 2 | Look for creating a workspace | BLOCKED: needs a Team plan with no workspace: "Create your workspace", "acme-team" in "Workspace slug", "Create workspace", "Creating…"; other plans see "Choose Team seats". Buying Team is refused with "Your workspace is scheduled for deletion." while yours is, and with "Someone else’s plan already pays for your workspace." after it was handed to you | 3 s |
| 3 | Look for what follows a transfer or leaving | BLOCKED here, since it changes the seeded workspace: "Confirming workspace action", "Ownership transferred", "You left the workspace", "Continue", "Reload to check workspace", "Reload to resolve workspace status", "Refreshing…", "Transferring…", "Leaving…" | 3 s |
| 4 | Look for a workspace switch | BLOCKED: needs a second workspace: "Active workspace" also offers "Personal", and unsaved work asks "Switch workspace?". A message sent from a new-chat page after a switch in another tab says "Your workspace changed after this page was opened, so this chat was not started. Reload this page, then send it again." and stays in the message box. The side chat, "Study" and a task sent to the desktop from the phone say the same words | 3 s |
| 5 | Look for domain proof | BLOCKED: needs real DNS: "Verify domain", "OIDC client secret", "Activate", "Deactivate", "Retry" when SSO cannot load | 3 s |
| 6 | Look for shared things | BLOCKED until something is shared: "Stop sharing", "Open", "Retry", "Project to share", "Who can open it", "Connector to share", "Sharing…" | 3 s |
| 7 | Look for invitation mail | BLOCKED: needs a mail key, which stays empty here | 3 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 8 | Loading | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 9 | Repeated press | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 10 | Session ends while idle | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 11 | Session ends mid-action | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 12 | Input limits | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 13 | Empty | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 14 | Error | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 15 | Offline | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |
| 16 | Refresh | Not applicable: none of the steps in this flow can start on this Mac, so this case has nothing to act on. | - | - |

### Pass

Every line above was run where the service exists, or written as BLOCKED.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word and the account.

### Reset

1. Nothing was made.
