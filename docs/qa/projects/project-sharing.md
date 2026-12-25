# Sharing a project

Status: Current

Owner: Repository maintainers

Last updated: 2026-12-25

Who can open a project, what each person may do, and stopping. It needs a two-person workspace. A workspace member who has no right to share would read "This project is not shared. Only its owner can share it." on a project of their own; no seeded account is one, so no step shows it. For the same reason no step shows the greyed choice "Can edit (their role can only view)" that a member whose role only views would have.

## Covers

- `dialog:web/project-share`
- `panel:web/project-sharing-controls`
- `menu:web/member-picker`

## Flow PROJSHARE-01: Share a project with a member and give a right

Covers: `dialog:web/project-share`, `panel:web/project-sharing-controls`, `menu:web/member-picker`

First run: to confirm

### Preconditions and visual anchors

- Start: `http://localhost:3000/chat/projects`, signed in as `team` (Set up SIGN-IN team), window 1280 by 800, gate on Normal. A second window, a private one, signed in as `team-member` on the same page.
- State: Both accounts are in the workspace. In the `team` window make "QA Shared" and "QA Second" with "New project". Neither is shared.
- Anchors: the card "QA Shared"; its three dots with "Share".

### Steps

| Step | Do | See | Wait |
| --- | --- | --- | --- |
| 1 | Click the three dots on "QA Shared" | The list with "Share" | 3 s |
| 2 | Click "Share" | A window "Share QA Shared" with "Choose who can open this project and what they can do.", "Instructions and files are shared. Each person’s chats stay private.", a list box reading "Only people you invite", "Share" and "Copy link" | 10 s |
| 3 | Click "Share" | "Sharing…", then the notice "Project shared with the people you invite", and the window shows "Who can open it", your own row with "Owner", "Add people", "Stop sharing" and "Copy link" | 15 s |
| 4 | Click the box "Search by name or email" under "Add people" | A list opens with the one other member | 5 s |
| 5 | Type the first three letters of the member's name | The member stays in the list | 5 s |
| 6 | Click the member in the list | A chip with the name and a small x (read aloud "Remove" and the name); the list stays open with a tick on the member | 3 s |
| 7 | Click the title "Share QA Shared" | The list closes and the chip stays | 3 s |
| 8 | Look at the box left of "Add" | Read aloud "Access for the people you add", it reads "Can view" (its other choice is "Can edit"); "Add" is no longer grey | 3 s |
| 9 | Click "Add" | The notice "Access updated", the member has a row with "Can view", and "Add people" is gone | 15 s |
| 10 | Click "Copy link" | The notice "Project link copied. It opens only for people who have access." | 5 s |
| 11 | Switch to the member window | That window is in front | 5 s |
| 12 | Reload | The card "QA Shared"; there is no "QA Second" | 20 s |
| 13 | Click the three dots on "QA Shared" | Only "Share": a member who can view may not edit, archive or delete, and the card has no star | 3 s |
| 14 | Click "Share" | "Only the project’s owner changes who can open it.", the owner's row with "Owner" and your row with "Can view" | 15 s |
| 15 | Press Escape | The window closes | 3 s |
| 16 | Click the card "QA Shared" | The project page with a label "Shared with you" and "This project’s instructions and files are shared with you. Your chats and memories here stay private to you." | 15 s |
| 17 | Switch to the owner window | That window is in front, the share window still open | 5 s |
| 18 | Choose "Can edit" in the member's row | The box (read aloud "Access for" and the name) reads "Can edit" and a notice says "Access updated" | 10 s |
| 19 | Switch to the member window | That window is in front | 5 s |
| 20 | Reload | The label reads "Shared with you · you can edit" | 20 s |
| 21 | Click the three dots at the top right | "Share" and "Project settings", but no "Pin project" | 3 s |
| 22 | Click "Project settings" | The window has "Save" but no "Delete project", "Duplicate", "Export" or "Personalization": those stay with the owner | 5 s |
| 23 | Click the x at the top right of the window | The window closes | 3 s |
| 24 | Switch to the owner window | That window is in front | 5 s |
| 25 | Choose "No access" in the member's row | "Access updated", the member's row goes and "Add people" is back | 10 s |
| 26 | Switch to the member window | That window is in front | 5 s |
| 27 | Open `http://localhost:3000/chat/projects` | No card "QA Shared" | 20 s |
| 28 | Switch to the owner window | That window is in front | 5 s |
| 29 | Choose "Everyone in the workspace can view" in "Who can open it" | "Project shared with your workspace", a row for the member with "Can view" and "Everyone else in the workspace can view this project." | 15 s |
| 30 | Choose "No access" in the member's row | "Access updated" and the row stays, reading "No access" | 10 s |
| 31 | Click "Stop sharing" | A dialog "Stop sharing QA Shared?" with "Everyone you shared it with loses access to its instructions and files. You keep the project and can share it again.", "Cancel" and "Stop sharing" | 3 s |
| 32 | Click "Cancel" | The dialog closes; still shared | 3 s |
| 33 | Click "Stop sharing" | The same dialog | 3 s |
| 34 | Click "Stop sharing" in the dialog | The notice "Project is no longer shared" and the window shows the list box and "Share" again | 15 s |
| 35 | Open `http://localhost:3000/login` in a new private window | The sign-in page | 15 s |
| 36 | Set up SIGN-IN premium | You are signed in | 30 s |
| 37 | Open `http://localhost:3000/chat/projects` | The projects of `premium`; make one with "New project" first when there is none | 15 s |
| 38 | Click the three dots on a card | The list with "Share" | 3 s |
| 39 | Click "Share" | "Only you can open this project. Switch to a team workspace to share it." and "Copy link" | 15 s |

### Edge cases

| Step | Case | Do | See | Wait |
| --- | --- | --- | --- | --- |
| 40 | Loading | Switch to the owner window | That window is in front | 5 s |
| 41 | Loading | Open `http://localhost:3000/chat/projects` | The cards "QA Shared" and "QA Second" | 15 s |
| 42 | Loading | Set up GATE-SLOW | The gate's page says "Network gate: Slow" | 2 s |
| 43 | Loading | Click the three dots on "QA Second" | The list with "Share" | 3 s |
| 44 | Loading | Click "Share" | A turning ring, then "Share" and the list box; "Only you can open this project." never shows first | 30 s |
| 45 | Repeated press | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 46 | Repeated press | Rapid-click "Share" | The button greys at the first press; one notice "Project shared with the people you invite" | 15 s |
| 47 | Input limits | Click the box "Search by name or email" | The list with the member | 5 s |
| 48 | Input limits | Type `zzz` | "No member matches "zzz"." | 5 s |
| 49 | Input limits | Clear the box | The member is listed again | 3 s |
| 50 | Input limits | Type `nobody@example.com` | "No member matches "nobody@example.com"." | 5 s |
| 51 | Input limits | Press Return | Nothing is added and no other notice; "Add" stays greyed | 3 s |
| 52 | Input limits | Run `printf 'a@example.com b@example.com' \| pbcopy` | Terminal is ready for the next command | 5 s |
| 53 | Input limits | Clear the box "Search by name or email" | The field is empty | 3 s |
| 54 | Input limits | Press Command V | "Not a member of this workspace: a@example.com, b@example.com. Invite them from Members first." and the box stays empty | 5 s |
| 55 | Session ends while idle | Set up SESSION-REVOKED | The other browser says this session was logged out | 30 s |
| 56 | Session ends while idle | Wait 90 s | The first browser may stay as it is or move to sign-in by itself; write which | 90 s |
| 57 | Session ends while idle | Choose "Everyone in the workspace can view" in "Who can open it" | A notice "User not authenticated" or "Authentication required", or sign-in already shows; write which. Nothing is changed | 20 s |
| 58 | Session ends while idle | Set up SIGN-IN team | You are signed in | 30 s |
| 59 | Session ends while idle | Open `http://localhost:3000/chat/projects` | The cards | 15 s |
| 60 | Session ends mid-action | Click the three dots on "QA Second" | The list with "Share" | 3 s |
| 61 | Session ends mid-action | Click "Share" | "Who can open it" still reads "Only people you invite" | 10 s |
| 62 | Session ends mid-action | Click the box "Search by name or email" | The list with the member | 5 s |
| 63 | Session ends mid-action | Click the member in the list | A chip with the name | 3 s |
| 64 | Session ends mid-action | Set up SESSION-END | The first tab shows sign-in or still the window; write which | 30 s |
| 65 | Session ends mid-action | Set up SIGN-IN team | You are signed in | 30 s |
| 66 | Session ends mid-action | Open `http://localhost:3000/chat/projects` | The cards | 15 s |
| 67 | Session ends mid-action | Click the three dots on "QA Second" | The list with "Share" | 3 s |
| 68 | Session ends mid-action | Click "Share" | Nobody was added: only your row, "Add people" empty | 10 s |
| 69 | Error | Click the box "Search by name or email" | The list with the member | 5 s |
| 70 | Error | Click the member in the list | A chip with the name | 3 s |
| 71 | Error | Click the title "Share QA Second" | The list closes | 3 s |
| 72 | Error | Set up GATE-FAILING | The gate's page says "Network gate: Server errors" | 2 s |
| 73 | Error | Click "Add" | The notice "The network gate answered instead of the server." and the chip stays | 15 s |
| 74 | Error | Reload | The cards do not load; "Something went wrong on our side. Try again shortly." with "Retry" | 30 s |
| 75 | Error | Set up GATE-NORMAL | The gate's page says "Network gate: Normal" | 2 s |
| 76 | Error | Click "Retry" | The cards | 20 s |
| 77 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 78 | Offline | Click the three dots on "QA Second" | The list with "Share" | 3 s |
| 79 | Offline | Click "Share" | "You appear to be offline. Check your connection." and "Copy link" | 10 s |
| 80 | Offline | Set up BROWSER-ONLINE | "Add people" and your row replace those words | 30 s |
| 81 | Offline | Click the box "Search by name or email" | The list with the member | 5 s |
| 82 | Offline | Click the member in the list | A chip with the name | 3 s |
| 83 | Offline | Click the title "Share QA Second" | The list closes | 3 s |
| 84 | Offline | Set up BROWSER-OFFLINE | Chrome shows "Offline" in the Network tab | 5 s |
| 85 | Offline | Click "Add" | The box and "Add" grey out and stay so; no notice says why | 10 s |
| 86 | Offline | Set up BROWSER-ONLINE | "Access updated" and the member's row, added once by itself | 30 s |
| 87 | Empty | Look under the rows | No "Add people" box, because nobody is left to add, so "There is no one else in this workspace yet." and "Search to change" do not show here | 3 s |
| 88 | Refresh | Reload | The cards; the window is closed | 30 s |
| 89 | Refresh | Click the three dots on "QA Second" | The list with "Share" | 3 s |
| 90 | Refresh | Click "Share" | The same member with "Can view" and "Only people you invite" | 15 s |

### Pass

Only chosen people could open the project, the member's page matched the right given, and stopping took access away after asking.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window size and how long you waited. Also write both accounts' lists.

### Reset

1. Set up GATE-NORMAL and BROWSER-ONLINE.
2. Stop sharing "QA Second", delete "QA Shared" and "QA Second" as `team`, and close the private windows.
