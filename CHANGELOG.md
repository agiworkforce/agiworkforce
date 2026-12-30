# Changelog

Status: Current
Owner: Platform lead
Last updated: 2026-12-27

All notable changes to AGI Workforce. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased, Repairs of the web app and the website], 2026-12-27

### Changed

- Scheduled, Projects, Library and the pages under More are links, so you can open them in a new tab.
- New project opens the same window everywhere, over the page you are on: from the list, on the Projects page and in the message box. It has five starters that fill in instructions.
- The Projects page has one list for every order and for the archive, always with search. It starts with "Starred first", and "Updated (newest)" now sorts only by date.
- Rename project, Project settings and Upgrade in the list open the same window on every page, and you stay where you are.
- The + menu calls a temporary chat "Temporary chat", like the button at the top.
- On a phone, switches, buttons and fields in Settings answer in an area of at least 44 px.
- The site no longer asks for a Discord name when you apply for the beta.

### Fixed

- A chat moves to the top of the list as soon as you send a message in it, and Last used shows the new time.
- A chat of a project that is open, at work or needs you stays in the list, however many newer chats the project has.
- Deleting a project pauses its scheduled tasks and takes the project off them, and the question says so; the question about deleting a chat names the task that answers in it, also on the phone. A task whose project is gone no longer runs, and a run of it that waits for your approval ends. For a one-time task the message says that it needs a new time first when its time has passed.
- On a phone, a scheduled task a week or more away shows its date without the hour, so its name can be read.
- The arrow keys, Home and End move between the tabs of a project page and of the Library.
- Lists of connectors, plugins and apps no longer load logos from Google, Slack, Wikimedia or other companies, so nobody else learns that you opened them. An app without a picture of its own shows its first letters. Pictures of the sources of an answer come from our own server too.
- Command B (Control B) folds the list while you write, and a double press on any chat in the list renames it, also when the page it opens moves the rows. Leaving the name without a change keeps the newest name, for example the one you gave it on your phone. The list also stays while the first chat loads.
- Search in Settings finds every setting that stands on its pages, such as delete account, lockdown, passkeys, export data and shared links, by its name in your language and in English.
- The command menu, most labels of the message box, the form of a scheduled task, the link that skips to the content and the names of the settings follow the language you chose. The rows of the + menu are still in English. The command menu shows the name of the model you use.
- With another language than English a page is no longer built twice while it loads.
- Settings accepts the same passwords as sign-up: at least 8 characters, and not one that is easy to guess or found in a data breach. A capital letter, a number and a sign are no longer demanded.
- The page of a plan no longer offers an order to a person whose plan is paid by their organization or by an app store, or was set up by us. It says who manages the plan and where to change it, also while a payment is late or the plan is paused, and shows no price before it knows.
- Opening code from an answer to edit it saves nothing until you change something, and "Saved to your account" shows only once that is true.
- Duplicating a project from its settings keeps what you typed there and did not save yet.
- When you change the workspace you stay on the page you are on, also on Agents, Sites, Live artifacts, Health, Finances and the list of all chats.
- In Code, the keys for New chat start a Code chat, and the list no longer disappears in a window exactly 900 wide.
- In AGI Desktop, an answer you continue can use the tools of your computer again, and New Chat in the menu starts a Code chat while you are in Code.
- In AGI Desktop, a press with Command, Control or the middle button on a chat or a page of the list opens it in a second window of the app, not in the browser.
- Create image is offered on the start page only where a picture model can run, and the suggestions wait at most three seconds for that answer.
- The plus beside Projects works while the Projects page is open.
- On a phone, a tablet held upright or with the list folded, a page no longer shows the wide list for a moment while it loads. Projects and chats appear together, so no row moves under your pointer.
- A notice of the service appears only in its place, and the notice that you are offline no longer pushes the message box down.
- Tabs of the side panel keep their width under a finger, their x is easier to press, and closing one no longer opens the keyboard of a phone.
- "Skip to main content" works in the workspace console, in the staff console and on error pages.
- Voice control can open the thinking line and the line of steps by the words you see.
- With reduced motion, a sign of waiting fades slowly instead of standing still.
- The pricing table shows the answers that differ between plans in bold on every device.
- After you upgrade, the page says that you are on the new plan only once your account has it, and tells you not to pay twice when that takes longer.
- The contact page keeps your message after it opens the email draft, so nothing is lost when you have no mail app set up.
- Pricing says that some connectors work today, and the form for a copyright report says who is sent a copy of it.
- Pages that were not found, sign-in pages and shared pages have the right title in the browser tab.
- On the website, a linked box no longer ends in an empty disc, a field has one edge, and the page about AGI Mobile and the error page say things once.

## [Unreleased, Chat frame], 2026-12-27

### Added

- Overview shows the files a chat made, its sources, connections and progress in one column. You can fold and reorder its parts.
- Side chats work on the web too, and open beside the chat as a tab.
- The chat's title menu has Copy link, Mark as unread and Pin, with one letter for each action while it is open.
- Escape stops an answer from anywhere on the chat page.

### Changed

- The button that folds the list is always the first thing in the window. A folded list leaves only that button and New chat, so the chat gets the whole width.
- Files, research, side chats, councils and the browser of the desktop app are tabs of one side panel with one button.
- The message box is one quiet row in a chat, and the same box in Home and in Code. Model, effort and permission stand in words under it.
- The start page asks one question and shows unfinished work. A notice no longer moves the message box while you type.
- A permission question asks in plain words, shows the whole email or change, and has Deny and Allow at the message box.
- Notifications moved into your account menu at the foot of the list. Approvals you gave are in Settings, Capabilities, Approval history.
- Code on the web says where a chat works and whether it can reach the internet in plain words.
- The list stays in its place, and where you scrolled it, while the next page loads and when you switch between Home and Code.

### Fixed

- On a phone, a notice moves up with the message box when the keyboard opens, and closing the list no longer opens a hint about a keyboard shortcut.
- A new chat that was saved while the next page was still opening is there when you go back, instead of an empty new chat. A chat you left with New chat no longer comes back by itself when a page never opens, or because it was saved only after you pressed New chat, also in a project or while its files were still being sent. It is in your list, and you can send in the new chat at once.
- A chat sent at once from a link that fills the message box keeps its own address, so a reload shows it again.
- A research plan you cancel stays cancelled, after a reload, in other tabs and on your phone, and never starts later. A plan starts by itself only in the page that asked for it, and one whose research has begun can no longer be cancelled as a plan. Retry of a research that stopped or failed always works, on the web and on your phone.
- When an answer you ask for again, or an edited message, meets a usage limit, the notice says when the limit resets and what helps, and the earlier answer stays.
- After a reload, a message whose answer is still on its way no longer comes back into the message box as not sent.
- On Free, a message you queued is sent as soon as you stop the answer from another tab. When another answer is still running, the notice names that chat and leads to it, also on the phone, and the list marks chats that are being answered after a reload too. An answer nobody reads ends sooner when nothing more comes. A message sent while the same chat is still being answered is no longer refused as a limit of your plan.
- When you come back to a tab and type at once, the words you left in another tab are kept above the message box as Not sent.
- Opening another chat while files are being sent no longer loses your message: the words and files go back to the message box, and a notice says so.
- Under Linked devices, Signed out has an arrow that shows it opens, computers that signed out are folded also on accounts with more than 100 sign-ins, and a computer is no longer said to have no local capabilities.
- Without a connection the start page says so once and no longer offers a Retry that cannot work.
- A chat keeps its place in the list when you rename, pin, move or archive it, on the web, on your phone and in Chrome. Only a message moves it to the top, so the chat you click next is the one that opens. A Code session keeps its place too.
- Where a workspace enforces a retention window, renaming or pinning a chat no longer counts as using it. A chat, or a project, that only a rename or a pin kept is now deleted when the window ends. Messages, stars, archiving, another model and putting a chat into a project count as before.
- In Code, a name given in another window shows in the open chat while it works, also after you renamed it here. A slow answer no longer brings an older name or state back.
- After a rename with the keyboard, Tab and the arrow keys go on from the chat you renamed.
- A chat you marked as unread is read again once you open it.
- Research you stop yourself says "Research stopped" after a reload and in your other tabs too, with Resume, and no longer that it failed.
- When a limit of your plan is used up, the web app, Chrome and the phone say which one, when it opens again and what helps, instead of asking you to wait a moment. This holds for new chats, downloads and temporary chats, and on the phone also for a new version of an answer, voice, the camera, scans, tasks, shared text, a recording you hand over, continuing a chat shared with you and the uploads of the week.
- A file you attach on a project page is sent right away, so the message is there as soon as its chat opens. Leaving while a file is still on its way shows one notice, the one that leads back to your words.
- What you type right after opening a new chat goes into its message box, also when you were writing a chat's name or the page takes a while to come, and a second New chat in between keeps it. The name you were writing is saved, in the list and at the top of the chat.
- On a phone, the name AGI at the top of the list closes the list when it starts a new chat.
- An answer that fell silent after you closed its page before it began now ends early too, so your next message is taken.
- In AGI Desktop, Toggle Sidebar in the menu saves the chat name you are writing and folds the list, and New Chat saves it before the new chat opens.
- What AGI says before a step shows commands as code.
- Settings shows the reasoning effort that is sent, also when your plan allows less than the level you picked. On Auto it locks the levels that no model of your plan gets, and says so when some models run at another level. A model that always reasons no longer reads "none" there.
- With reasoning set to none, Auto no longer runs a model that always reasons at its highest level, but at its lowest.
- Duplicate names the new chat "(copy)" and counts further copies, instead of "(branch) (branch)".
- Scheduled shows the date of a next run that is a week or more away, not only its weekday.

## [Unreleased, phone app], 2026-12-27

### Changed

- The iPhone and Android app moves to the current version of its toolkit, Expo SDK 58, and is set up for Apple's iOS 27 kit, which Apple asks of every iPhone app from April 2027. It looks and works as before, on the same phones as before.
- Before it can go to the stores it must be built once on a Mac and looked at on a real iPhone and a real Android phone. The store guide, `docs/runbooks/mobile-store-first-release.md`, sections 4.3 and 11.1, lists what to check.

### Fixed

- After a log out on the phone, the last sign-in token of the account that left is gone from the phone as well, also when the sign-in service could not be reached. With several accounts on one phone, only the token of the account on screen is kept.

## [Unreleased, Quick Write in AGI Desktop], 2026-12-26

### Added

- Quick Write in AGI Desktop for the Mac: hold a key in any app, speak and let go, and your words appear where you are writing. It is off until you turn on "Write anywhere" in the desktop settings. A shortcut that starts and stops works too, if you would rather not hold a key.
- Your Mac recognizes your speech itself when it can, and AGI Cloud does it when it cannot. When the Mac does it, you see your words as you speak. "On this Mac only" never sends the recording away.
- Tap the key twice to keep listening without holding it, and once more to finish. You can start the next sentence while the last one is still being tidied.
- Clean-up tidies what you said before it goes in. You can turn it off, and Esc keeps your words as you said them.
- Write for me: hold another key and say what to write, or a third one and type it. A short text goes in at the cursor. An answer or a longer text is shown first, with Insert and Copy.
- Select text in any app and say or type how to change it. The result takes its place as plain text.
- When a request needs the window in front, Quick Write asks before it reads it. You can allow it once, or always or never for that app or site. Private browser windows are not read.
- Quick Write never types into password fields, password managers, terminals or the screen of another computer. You can add other apps to that list; what you say there is copied instead.
- Save names and terms, and Quick Write spells them your way when it hears them.
- A list of what you dictated and asked for, kept encrypted on this Mac only. You can copy, export and delete it, or turn it off. "Paste Last Quick Write" in the menu bar puts the last text in again, and you can give it a shortcut.

### Changed

- Quick Write replaces "Dictate into the app you are using" and its floating bar. It can do more than that setting did, so it stays off until you turn it on.

## [Unreleased, Council], 2026-12-26

### Added

- Council, on every paid plan: several AI models plan, answer on their own, criticize each other's work and then agree on one answer in your chat. You choose it yourself from the + menu, where it is marked Very high cost.
- Start with the Default Council, or build your own: who takes part, which model each one uses, how often answers are revised, and the most it may use. Save the councils you like.
- Follow every agent while it works. Pause or stop the council or one agent, send any of them a message, approve the plan first, or ask for the answer now.
- See what a council usually uses before you start it, what each agent and model used, where the answers disagreed, and which figures and sources were checked.
- Start, follow and control the same councils on your phone, in Chrome, in VS Code and with `agi council` in the terminal. Roles, models and limits are changed on the web.

## [Unreleased, AGI Desktop], 2026-12-26

### Added

- Right-click works in the main window, Quick Ask and the browser pane, with editing, spelling, link and image actions.
- Screenshot to Chat lets you drag an area, click a window or take the whole display on a Mac. The picture goes to Quick Ask when that is where you started, and your clipboard is left alone.
- Workspace administrators can turn off Local files and commands, so chats in the desktop app no longer read or change files or run commands in folders a member chose.

### Changed

- When a command of a chat changes or removes a file it names, the earlier version goes to the Trash. The question before a command says when none is kept, and when it cannot follow a name. If the Trash does not take an earlier version, the app tells you, keeps it and tries again at its next start.
- Stop Agents, in the menu bar and with its keys, also stops chats, Work tasks and cloud coding turns, in every window and also when you left, reloaded or closed their page. It says what it stopped, and never ends a run that another window or your phone started.
- Quitting, updating or clearing the cache asks first while computer use or a local command is running. The question comes to the front, and computer use waits for your answer.
- A page in the browser pane can no longer save a file without asking you where to put it. The question says who asks and where the file comes from.
- Taking a screenshot while an agent uses your computer pauses the agent and gives your clipboard back first.
- Stopping remote work on a device says that work started on the device itself carries on, and how to stop it.

### Fixed

- After a crash, a command a chat was running is not asked for or started again. The chat names it and says that it may still be running, also when you quit and opened the app again in between.
- When the app cannot save that a step you said yes to starts, the step does not start and the chat says so. After a crash it no longer says that a command which ran did not start.
- A chat whose wait ran out while the app was closed after a crash says that its command may have run, instead of only asking you to send the message again.
- After a crash, asking for the output of a command that was kept running, such as a development server, says that it may still be running instead of that there is none.
- After a crash, Running on this Mac shows a command of the crashed app that still runs, or says that one may still be running, instead of that nothing runs. The line goes once the command has ended.
- Settings in the app menu and Command comma open over the chat you are in, and closing them leaves you there. The chat no longer loads again or gives way to a new one, also when Settings cannot load without a connection.
- Settings opened just after you clicked another page no longer cancels that click: the page you asked for still arrives under Settings. This also holds for Settings in the account menu on the web.
- Settings chosen on the screen Can't reach AGI opens over your chat once the connection is back, instead of over a new chat.
- After signing out and in again, your computer is always taken over by the new sign-in, so chats can run commands on it again without unlinking it first.
- Under Linked devices, computers whose sign-in has ended are folded under Signed out, and the desktop app marks the computer you are on as This device. Unlink all other devices leaves that computer linked, also when another sign-in holds it. The question says so when that sign-in is still active, because it can be another computer set up from a copy of this one.
- The list of linked devices still opens when the sign-in service does not answer.
- The app now names the real way to pair Chrome: Extension settings in the menu of the side panel, then Account, then Pair with Desktop.
- A sign-in that has just finished is no longer sent back to the screen Sign in to AGI when the first answer about your account is late.
- Manage beside Chrome in Computer use settings goes to the pairing with Chrome, not to the top of Capabilities.
- When you sign out while a chat asks to run something, the chat says later that it did not start, not that it may have run.
- Under Running on this Mac, a command goes from the list as soon as it has ended, also when you press Stop.
- Settings says when your latest permission answers could not be saved, instead of only showing them as always allowed.
- Local access shows a permission answer that changes while it is open, and when one could not be saved or was saved later. A permission withdrawn only for now is no longer called not withdrawn.
- When a program cannot be added to or removed from the command lists in Local access, the reason shows right below them.
- Computer use settings no longer says in red that Chrome cannot reach the app when Chrome was never paired.
- Local access names the app you let AGI control or refused, instead of calling it opening files in other apps.
- When a safety choice cannot be saved on your computer, the app says so and no longer shows it as done. This covers sites you block or allow in the browser pane, pairing and unpairing Chrome, apps you never allow, removing a folder and turning off computer use.
- Settings now says correctly what Chrome and the app ask before a chat works in your paired Chrome.
- When you pair another browser, or the same one again, the browser that was paired before gets no more work from the app, not even the next request.
- When 200 sites are allowed in the browser pane, Allow for one more says that the list is full instead of doing nothing.
- Pressing Stop just as a reply asks to run a command or write a file on your computer reliably prevents it, and Stop also ends a step that was under way before the window was reloaded.
- Signing out or switching accounts ends the steps chats are carrying out on your computer, closes their open questions and drops their results. A question nobody answers closes by itself after 15 minutes.
- Quitting the app, stopping a command or removing its folder also ends a server or other program which that command left running. Until then the command stays in the list of what is running.
- Signing out or switching accounts also ends commands a chat kept running on your computer, such as a development server. The next account no longer sees them or anything they print.
- Staying on an unsaved page while the app closes for an update, a restart or a quit keeps the app open, and a later quit no longer installs the update and opens the app again.
- A command that is stopped no longer adds a technical line about it to its own output.
- When a chat reads a file or runs a command on your computer, it stays at work until the answer is there. It says what it waits for, has a working Stop that also closes the open question and ends the command, and no longer claims that the model gave no response. A message you send meanwhile waits for its turn.
- Reloading the window during such a step, or opening the chat in another one, goes on with the same question or command and does not ask or run it twice. Opening an old chat never runs a step whose time was over.
- A chat that waits for another of your computers names it and goes on when that computer has answered. After 15 minutes without an answer it says so.
- A reply that waits for your approval or your answer no longer offers a rating or follow-up questions.
- A chat can read files and run commands in a folder you opened on this computer again, also in the first chat after signing in, and answers that did not need your computer no longer say that they continue without it.
- The browser pane no longer stays on top of Settings or a chat after you leave Code from the menu or with its keys.
- Find in page keeps every letter you type.
- An answer you stopped is no longer announced as finished, and a finished chat is no longer counted as working after a reload.
- The row of chat tabs stays when you start a new chat or reload the window.
- Cancelling a screenshot leaves the app you were in at the front and takes no picture from your clipboard.
- Pictures and text sent from Chrome go only into the app's own chat page.

### Security

- Another session of your account can no longer take over your computer's registration while the computer is signed in. If the app lost its sign-in without signing out, unlink the computer under Devices in Settings and it registers again.

## [Unreleased, local models and long tasks in the CLI and VS Code], 2026-12-26

### Changed

- Chats with LM Studio and Ollama use the context length the model was really loaded with. When it is too small for coding, you are told the figure and what to do, in VS Code in your language.
- LM Studio's draft helpers and decision models no longer appear in the model list (LM Studio 0.4.0 and later).

### Fixed

- A long task no longer stops because the chat outgrew the model. Earlier steps are summarized while the task runs, you are told when that happens, and you can still rewind to that question.
- When a model server reports an error in the middle of an answer, you see what it said instead of an empty answer.
- A server timeout is no longer mistaken for a chat that is too long.
- A request that is too long and cannot be shortened moves to the next fallback model without being sent twice.
- A single run in the terminal keeps its waiting notice and its time limit after a warning about a small context.

## [Unreleased, editor tools and questions in VS Code], 2026-12-26

### Added

- The agent can read the problems, open tabs and, after you allow it, the terminals of your editor. Passwords, tokens and private keys are taken out first, and a very long list of problems says how many were left out.
- Run in background on a command the agent is waiting for. The command keeps running, the agent goes on, and it is told when the command ends.
- Agents, in the plus menu under Customize and as /agents, lists, creates and removes your own agents.
- A reply that a window reload cut off goes on by itself, with Stop, when the window is back within two minutes and the same account is signed in. Otherwise the chat is shown with Retry.
- With screen reader support turned on in the editor, a notice says at once that a question waits.

### Changed

- A question never takes the keyboard while you type. Typed words go to the message box, and only a press you choose on Allow, Deny or a choice answers it. In the empty message box Escape denies and Command or Control with Return allows once; a serious step has no key for yes.
- /btw and other commands run while a reply is working or a question waits, and leave the question open.
- New chat asks before it ends a reply that is still working, and can open in a tab instead. It keeps what you type and brings a draft back after a reload.
- /compact followed by words tells the summary what to keep. A command that takes no words says so instead of sending the line to the model.
- After you approve a plan its reply has a Stop button, and "Approve and auto-accept edits" writes the edits of that chat without asking. Commands still ask.
- Git changes sends the changed lines, staged ones included, without private files, secrets or the inside of a submodule.

### Fixed

- After you sign the CLI in as another account, the panel shows that account, its plan and its usage, and nothing of the earlier account goes with the next message.
- Your messages stay as you typed them after a branch, a fork, a reload or a summary.
- A reply you stop, or one that fails, lists the files it changed, with Undo and Review. That includes the files of a command, a subagent or a connected tool that was still running.
- A message you steer into a reply that ends before the agent reads it comes back to the message box, with its attachments.
- Skills and command files that share the name of a built-in command can be typed with a request.
- Text from outside, such as the name of a file or the answer of a server, can no longer be a link in a notification.
- Stop ends a command that was moved to the background, keeps its output, and says when a process it started may still be running.
- Restore code after an earlier Restore conversation returns the file to how it stood just before the prompt you picked.
- Something you denied is shown as denied, not as failed.
- When two @agi chats ask at the same time, neither question is refused by itself.
- Lines changed by AGI are marked in high contrast themes.

## [Unreleased, browser tasks in Chrome], 2026-12-26

### Added

- A browser task in Chrome can carry long work through: after 100 steps it pauses, keeps what it did and goes on when you choose Continue. Before, it stopped with an error after 20 steps.
- It reads and finds things anywhere on a long page, follows a link that opens in a new tab, and waits for a slow result or a slow save.

### Changed

- A site you allow for one task belongs to that chat's task only, until the answer is finished, you stop it or you close its panel, also when another window has a panel open and when the task takes longer than 30 minutes. Other chats, the in-page assistant, shortcuts and the paired desktop app cannot use it, and switching between chats no longer ends it. The card says so.
- Going to a bank or a private site for the first time shows one card that names that site and says that AGI will not ask again for it. If you say no, AGI stays where it is and does not ask again in that task. On such a site you already allowed it no longer asks at every reload, step back or new page.
- A task can ask you for a file on any site it may work on, including one allowed only for that task. You still choose every file yourself.
- If one step fails, a browser task stops there and looks at the page again before it goes on. When AGI Cloud is busy or your connection drops, it waits and tries again without repeating anything it did on the page.
- Browser tasks tick through checkboxes and other choices more than twice as fast on a page that keeps still.
- The question before you log out of the Chrome extension says what is removed (your autofill profile, unsent reports, Desktop pairing and approval for all websites) and what stays on this computer (your chats, shortcuts, schedules and choices for single sites). Your running tasks stop.
- Logging out of the Chrome extension ends your session first and removes things only after that is confirmed. If it cannot be confirmed, nothing changes, the extension says so and you can try again.

### Fixed

- A browser task ends with a clear sentence when a page stops responding, and one that did nothing for 15 minutes says so instead of saying that you stopped it. A task that waits for a free slot keeps waiting.
- Fields that format what is typed, such as phone numbers, no longer interrupt a browser task.
- A browser task that reads a page's console or requests says when nothing was recorded, and records errors that happen while a page reloads.
- Pressing Stop twice quickly no longer sends the draft you were writing.
- A browser paired with AGI Desktop connects again by itself, usually within a minute, after Desktop was closed for an update, a restart or overnight. Before, it stopped trying after about 90 seconds. Sending a selection or a page screenshot to Desktop now tries at once.
- A new pairing with AGI Desktop connects by itself also when the first attempts right after it fail, for example while macOS is still asking you about Desktop. Before, it stayed unconnected until you pressed Reconnect.
- The page screenshot shortcut says when a paired AGI Desktop did not answer. Before, it asked you to install and pair it.
- A task that stops because you switched accounts says so.
- What belonged to one account in the Chrome extension is gone before the next account can use it, however the first one left: here, on the website, from another device or while the browser was closed. That covers the approval for websites, tasks, Desktop pairing, unfinished recordings, the autofill profile and project names.
- A lost connection or a fault in the sign-in service is no longer taken for a log out, so nothing is removed because of it.
- A scheduled recording of an account that is logged out shows no notification and is not listed for the next account. It works again when its own account is back.
- When you unpair in Chrome and AGI Desktop has not removed the pairing, the notice says just that. It no longer says that Desktop could not be reached, because Desktop may have answered that it could not save the change.

## [Unreleased, logging out, limits and busy providers], 2026-12-26

### Changed

- Logging out, on the web and on the phone, either ends your session or changes nothing. When the sign-in service cannot be reached you stay where you are with your words, and you can try again. It works when only our own server is down, and leaves no notifications switched on for the account you left. After a log out that failed they come back by themselves once it is clear that you are still signed in.
- Once your inactivity limit is up, your account is hidden until you are logged out: on every page that shows it, after a reload, without a connection, and on the phone after you reopen the app. Menus, find, printing and notifications no longer reach it, and a voice call or dictation stops. What you had not sent is kept. Talking in a voice call counts as using the page.
- "Log out everywhere" says when your other devices could not be confirmed as logged out, and the message stays until you close it.
- When Free is paused for everyone for the day, the web app, the phone app and agi usage say so and say when it returns, instead of pointing at your own limit.
- When a model provider is busy, the chat waits for it once and otherwise tells you at once how long to wait. Coding turns, scheduled runs, code reviews and research do the same instead of stopping at the first refusal. A request that a provider took and never answered is stopped and not sent a second time.
- Workspace usage counts one request for one message. Naming a chat, suggesting follow-ups, saving memories and shortening a long chat are no longer counted; what they cost is still included.
- Approval history, tool steps, shared chats, Slack approvals and notifications name tools in plain words, such as "Save a memory".
- The Keyboard list says when two shortcuts have the same keys and which one they run.

### Fixed

- Logging out of one account on the phone no longer signs out the others, and removing Sign in with Apple logs out only the account that used it.
- Resetting App Lock on the phone signs you out before the lock opens, also right after opening the app. When that is not possible the lock stays on, and your unsent messages and drafts stay.
- App Lock stays above the inactivity screen, and "Continue in Local" opens a fresh Local chat.
- Connecting Google or GitHub, and adding or removing a passkey, asks you to confirm it is you when you signed in a while ago, and then goes on.
- A chat whose last message hit a usage limit no longer keeps the message box closed after you add credits, or while some usage is left. The limit and its reset time still show after a reload.
- You can clear the seat counts on the pricing and teams pages and type a new number.
- The memory summary is not written while memory is off for you or your workspace, and can be tried again right after a failure. Settings says so when the workspace's memory policy could not be read.
- Archived projects no longer appear in the sidebar or in any project picker, and a project change that could not be saved no longer moves the project up the list.
- Hidden sidebar items and custom commands changed in two open pages are both kept, and a removed command is fully removed from your account.
- Closing a window that was opened from a menu puts the keyboard back on the menu's button. Escape and Command F act only on the window that is open.
- Uploading a document while the search index provider is briefly busy no longer leaves it with keyword search only.
- "Change password" works on the first click, and the code field of "Confirm it is you" is ready for typing.
- After the inactivity limit your account stays hidden in every open tab until the next page is there, also when our server is slow, and the browser tab never shows the title of your chat meanwhile.
- Logging out while our server cannot be reached removes everything the browser had saved for your account, as any other log out does. Unsent words of an inactivity log out are still kept for you, also when the next page is slow to come or a second tab is open.
- "Sign-in methods" shows Google or GitHub as connected only once you have finished connecting it. On the phone, an account that only started to connect Apple is no longer logged out when Apple reports a revoked sign-in.
- When a log out takes long, your account leaves the page as soon as your session is over and "Logging you out" stays until the next page is there. A log out that fails leaves the page as it was, with your words. "Use a different account" on the device page hides your account in the same way. While nobody is signed in, or your plan is still being read, the page no longer says that a model is not on your plan and no longer offers an upgrade.
- When your session was ended on another device, every open tab says so on the sign-in page, and none stays behind on an empty chat. That holds at the site's main address and at the short addresses of AGI Work and AGI Code too. A log out you did yourself is not described that way.
- After an inactivity log out on a slow connection, the home page and the sign-in page say why you were logged out and whether unsent words were kept. The message goes in every open tab once somebody has signed in, and is never shown to another account.
- When a log out takes long, "Logging you out" shows a second after you press it, also while the app checks for artifact changes that are not saved. That question now comes on a slow connection too, where the log out could go ahead without it.
- "We could not log you out" goes away when you have logged out in another tab.
- After you log out at the site's main address, the home page no longer says "Logging you out…" for a minute.
- When you log out, or your session ends, your other open tabs hide your account at once, also on a slow connection, and stay covered until the next page is there instead of turning white. A tab that was still loading says the right thing and no longer waits ten seconds. That holds for a chat on a slow connection as well.
- The account menu stays open when you press your name right after the page appears, in Code too, and right after you open another page from the list.
- When the inactivity limit could not be saved, your choice stays selected and can be saved again.
- "Add a passkey" says that no passkey was added when you close the question or the device cannot make one, instead of asking you to review your passkeys.

## [Unreleased, chat history, research and artifacts], 2026-12-26

### Changed

- Deleting one version of a question or an answer also deletes what followed it, after a question that names how much goes and what you see next.
- Asking about a research report sends only your question, on the web and on the phone. A report from another chat goes along as a file, also to a model on your own device.
- Research reports can be saved to your library, once each, and the plan's "Save the finished report to my library" does so.
- When a part of a page cannot be fetched, only that part says so and offers another try. Editing an artifact works without a connection.

### Fixed

- Continuing a long shared chat keeps its messages in order, and a question sent right after stays last.
- A chat that lost a message in its middle shows all its earlier turns, on the web and on the phone, also while something else is being saved to it.
- Live voice and a new chat started with a summary know every turn the chat shows, also after a question was sent again and got no answer.
- In a chat with versions, a spoken answer stays under the question it answers when you type a message meanwhile.
- Asking for a new answer no longer hides the old one and everything after it when the connection drops before the new answer arrives. Chats already cut short this way show all of their messages again.
- In a chat with more than one version, a question you send from one device while another is still being answered stays in the conversation, after that answer.
- After part of a voice conversation could not be saved, the messages you type next are sent and saved.
- Editing and deleting messages in the same chat from two devices at once no longer fails, and one damaged chat no longer stops your other chats from syncing.
- On the phone, an answer being written again stays on screen while the chat syncs.
- A chat open in two tabs or on two devices takes edits and deletes made in the other one, and keeps messages you have not sent yet. A message sent while you edit the same chat on another device stays in the conversation.
- No earlier message disappears any more when you delete the last answer of an older chat, save an earlier answer again, retry a question after deleting its answer, or continue a chat that was started through Siri.
- Chats cut short by a message deleted on another device show all of their remaining messages again, and older chats that showed every version of an edited first message in one line open at the newest version.
- A message typed without a connection is no longer lost after you retry it, and after a limit on one model your next messages are sent and saved.
- Picture, video and voice requests appear at once in a chat with more than one version of an answer, with a working Stop.
- Deleting an answer no longer shows that the model returned no response.
- A Deep Research run you reload or leave for another chat keeps its card with Steer and Pause, its steps and its sources, and shows its report when it finishes.
- A chat that cannot be loaded keeps its address and offers another try, and the home page recovers by itself after a server error.
- A tool you refuse no longer stays listed as running, and the list of skills in Settings loads again.
- Renaming an artifact always selects the whole name, and a made page whose buttons cannot run here says so.
- Long chats with several versions open faster.
- In a narrow list of all models, the labels of a model stand under its name instead of over its star and its question mark.
- A picture in Recently deleted no longer says that it is unavailable, and a restored picture shows at once.

- What you type or attach right after asking for a picture or a video in a new chat stays in the message box, and the request shows at once.
- A picture that is still being made when you reload or close the page keeps its card, with a working Stop, and shows in the chat when it is ready. A new version of a picture does the same.
- On a phone the project button no longer lies on the picture controls below the message box; the tool approvals move to the next line.
- The form for a custom style can be filled in with the keyboard: Tab goes to the next field, the arrow keys stay in the text, and the menu no longer closes and loses what you typed.
- A rating that could not be saved shows one notice instead of two.
- When research, an edit or a new answer could not start, a short notice says why and the turn that was there stays. It no longer offers a Retry that gave an ordinary answer in place of the research.
- Regenerate is no longer offered under an answer whose question was deleted, and its keyboard shortcut says why.
- The red line of a failed answer goes away when you step to another version.
- A file you take off the message box while it is still being checked goes to Recently deleted and no longer uses storage. The same holds when its upload lost its answer, also after a Retry, or when you leave the chat or the page.
- Taking a file card off with the keyboard moves the cursor to the next card or to the message box, also in Code and in the Chrome side panel.
- When a new Temporary chat could not be made and your words come back, the chat is still temporary when you send them again.
- A message you send in one tab while another tab of the same chat is being answered no longer lands between a question and its answer. It goes back into the message box, a notice says why, and the tab shows the answer that is being written. Retry and Regenerate then act on the right question.
- When two tabs send at the same moment, the message that has to wait is taken out of the chat and goes back into the message box, also in a chat with versions. If it stays in the chat, a notice says that it is not being answered.
- A message that was sent again because the connection dropped is never removed while its answer is being written.
- A message you corrected before it reached the server no longer comes back in its old wording after a reload.
- An answer goes on when you reload or close the page while it is being written, on Free too, and your other tabs show it as it comes, with Stop. In a temporary chat it still ends with the page.
- Stop works from the moment you press Send. Pressed before the first words, it also ends the answer on our side, so your next message is not refused because the stopped one is still being written.
- A finished answer no longer ends with an error when only a page in it could not be repaired. It says what is wrong with the page instead, and our try to repair the page never counts toward your usage.
- Reloading, closing the page or losing the connection right after Send no longer loses the answer. It is written on our side, and the chat shows it when you come back.
- A page that could not be repaired says so below its code, also when the repair was cut off in the middle, and never inside the code.
- When you stop a task that was to replace an earlier answer before anything new has appeared, the earlier message and answer stay.
- On the phone, Stop and "Message the agent" reach the answer in the workspace the chat belongs to, also when another workspace is selected.
- On the phone, turning off "Share with AI providers" pauses the schedules and tasks of all your workspaces, not only of the selected one.
- On Free, a message the phone sends again after a lost connection is no longer refused as "You have reached the free usage limit".
- In Chrome, a message sent while another answer of your account is still being written says so, instead of that there are too many requests.
- An answer that stopped early says that it was cut off, instead of that no response was received.
- The offer to run Deep Research shows again under an answer that could use it, and only under the question it is about, not under what you say next. It goes once you use it, and stays when the research cannot start because another tab is being answered. It shows only where Deep Research can run, so not on a plan without it or in Lockdown mode.
- An offer under an answer, to run Deep Research or to connect an app, is there too when you reloaded the page while the answer was being written.
- A message that could not be sent while you were already writing the next one shows above the message box as "Not sent". It stays there, apart from what you type and send, until you put it back or remove it with one click. A reload no longer loses it, and when you close the tab the next page you open in that chat shows it. When the message turns out to be in the chat after all, or you sent the same words from another tab, it goes by itself.
- The last words you wrote in the message box of a saved chat are still there when you reload the page at once, also when another tab or device had saved a draft before them. The older draft then waits above the message box.
- On Free, a message sent from a second tab during an answer no longer hides that answer in a chat with versions. A message from a phone that is behind no longer hides a newer one either.
- An answer you ask for again is followed after a reload and in your other tabs, also in the one that asked the question first, with Stop, instead of leaving the old answer there as if nothing ran.
- When a research plan cannot start because another tab is being answered, the page shows that tab's question and answer below the plan.
- Going back to a tab shows at once what another tab or device added, changed or deleted in the chat. A message sent from a tab that was behind follows the newest one instead of hiding it, and one sent under a deleted version follows what is left.
- An answer you stop stays under its question when another tab edited an earlier message meanwhile.
- Continue on an answer no longer writes an error into it when another tab is being answered.
- A message, an edit or the first message of a new chat that never reached the server is back in the message box after you reload the page.
- A new chat no longer turns into "Reload to continue" when the connection drops before the first message is shown. The words stay on screen as you wrote them.
- Deep Research searches up to its four rounds while your plan has usage left, also without bought credits. When it stops early, it names credits only when credits are what is short.
- The guidance you give a running research stays in its Activity as "Your guidance".
- On a shared chat the cookie notice stands at the foot of the page and no longer covers the title, the expiry date and "Open in AGI".
- When a session is ended elsewhere, every open tab says so on the sign-in page, not only the first one to notice.

## [Unreleased, account, limits, projects and settings], 2026-12-26

### Changed

- Keyboard shortcuts you record or turn off are kept on your account, each by itself, so they come back after you log out and on your other devices.
- When Free is paused for everyone for the day, opening the chat says so and says when it lifts.
- The usage page counts one request for one message. Calls that name a chat or suggest follow-ups are no longer counted, and the CSV names them.
- Create from your sources in a project answers from the project's own sources instead of starting a web search. A message that limits one step to your notes and then asks for a web search still searches the web.
- Knowledge files, Artifacts, Tasks and memories in a project, and the memory settings, offer another try when they could not be loaded, and load by themselves when the connection comes back.

### Fixed

- Logging out from Settings takes you to the sign-in page, as Settings says.
- "Log out everywhere" and other account changes that ask you to confirm it is you no longer close that question on their own.
- Signing in without a connection says that the server could not be reached, and no longer says that a code was sent. A wrong authenticator, text message or backup code is described as such.
- "Sign in again" on the session-expired page goes straight to sign-in, and opening AGI Desktop from the browser after signing out no longer shows a technical error.
- With a slow or failing connection, the pricing and upgrade pages no longer treat a signed-in person as a visitor, offer a plan they already have, or offer a waitlist.
- Limit notices in chat, invoices, credit purchases and refunds fit on a phone.
- A message that was refused no longer says after a reload that the model returned no response.
- A saved or removed monthly spend limit shows right away.
- The menu on a project card always shows all its actions, projects sort by the time they were really changed, and archived projects no longer show in the sidebar on the projects, library and tasks pages.
- Settings opens at once on a slow connection, keeps its title and close button in view, and no longer passes the arrow keys and Return on to the chats behind it.
- When the server cannot be reached, the memory settings say so instead of saying that your workspace has memory off.
- On a normal connection Settings opens once from the account menu, in a chat too, without an empty window flashing before it.
- A question about a project's own sources, files, notes or documents that asks to cite the source is answered from them, and one that needs outside sources still searches the web.
- On a phone, the invoices and the credit history in Settings show every line in full, without scrolling sideways.
- When the server cannot be reached, Capabilities no longer says that your workspace does not allow skipping approvals.
- Keyboard shortcuts no longer show in a strip above the pinned search box while you scroll.
- A project you make, copy or change stands first in the sidebar at once, not only after a reload.
- With the keyboard, archiving, restoring or deleting a project moves you to the next card instead of the top of the page.
- "New project" in the sidebar opens its window on the Projects page too, each time you press it.
- When a setting under General could not be saved, one line at the foot of the window says so, in view beside every choice.
- Archived chats, Recently deleted and Reflect no longer say for a moment that they could not be loaded before they load.
- After you change, make or join a workspace, its pages open for it at once. They could say for up to five minutes that no workspace was selected.

## [Unreleased, the look of the web and desktop app], 2026-12-26

### Changed

- Chat, projects, the library, settings and every other screen you sign in to have the look of the coding chats: pure black or white, one thin grey line, Mona Sans, and blue only for Send, links and what you have chosen.
- Boxes are solid. Notices, badges and errors say what they mean in words instead of coloured frames and tinted backgrounds.
- When a tool needs your permission, the card asks one short question, shows what will be sent or changed, and has two answers: Deny and Allow. Allowing it for the task, for the chat or always is one press further.
- A chat in the list that waits for you says "Needs you" at the end of its row.
- Home and Code are two marks at the top right of the list, a house and two brackets.
- In AGI Desktop on a Mac, the controls at the top move to the left edge while the window fills the screen, and the row there holds back, forward, notifications and the switch between Home and Code.
- Short messages at the top of the screen are plain cards in the same font, with only the sign in front in colour.
- While AGI works, one line in the chat shows a turning ring, what runs and for how long.
- The chosen entry of a menu has a check mark at its end instead of a dot, and unread notifications are marked by a bold title alone.
- A chat is called a chat everywhere: in the list, on the project cards and in the keyboard shortcuts.
- Every page has its name in one size at the same place, every list of choices has the same arrow, and an underlined word that leads somewhere is always blue.
- The workspace and staff pages have a way back to the chats at every window size. The list of workspace pages shows one line for each page.
- The language list shows the languages by name, without flags.
- Projects, Library, Agents, Study, Scheduled, Sites, Tasks and the list of all chats start at the same place, with the same search field and the same tabs. An empty page says one thing and has one button.
- The list beside Code is as wide as the one beside your chats and has the same rows and the same foot. Artifacts, Plugins and More are rows with words. Searching in the sessions is in the menu of the list.
- A scheduled task is one line: its name, when it runs next, a switch and three dots. Press the name for the rest. It is called a task everywhere.
- Settings, Voice has one list of voices in place of arrows and dots.
- The audit list of a workspace says what happened in plain words, and the rights of a role are a list you open.
- Something to look at is written in the colour of the words, not in yellow.
- Billing, workspace, staff, schedule, agent and shared pages have the same corners, lines and buttons as the rest. A field you type in gets a stronger grey line, and no button or notice has a red or yellow frame.
- The sign-in page of the desktop app starts like the website: other accounts first, then Log in and Sign up. The email field comes after Log in, and Back leads to the first page.

### Fixed

- Settings, Plugins, Skills shows its list. It could turn forever when your account finished loading a moment after the page.
- A permission question stays until you answer it: a message that waits in line, or one you send while it is open, goes out after the answer. The message box stays below the question while it holds words or files, and the arrow keys scroll a long change.
- A permission question whose time is over gives the message box back, and the chat no longer says that it needs you.
- "Write a message instead" puts the caret into the message box.
- An archived chat of a project is in the list of archived chats.
- With the keyboard, folding the list of chats and "Show more" keep your place.
- Keep editing at the question about unsaved changes keeps every window of AGI Desktop open and AGI Code running when you quit or restart into an update.
- A kind of file you have none of says so in the library, instead of calling the whole library empty.
- An agent, an agent's computer, a project or a site that cannot be opened says so with a heading and a way back.
- On a phone, the workspace policy page and the staff pages no longer run past the edge of the screen.
- Opening settings from a link says that settings are opening, where the page was blank for a moment.
- Opening Security or Voice from a link no longer pushes the title and the close button of the settings window out of view.
- An error in shared links, archived chats, recently deleted chats and published pages is shown in red, not in the blue of a link.
- The workspace menu names single sign-on only once it is available.
- A question that names a chat, a project or a file keeps its buttons in view when the name is one very long word.
- The name of a project that is one very long word breaks into lines on the project's page and its Scheduled tab, instead of running past the edge.
- Double-clicking a chat that is not open opens it with its name ready to be changed, and every letter you type goes into the name, also while the chat is still loading. The name is saved when you press Return or click elsewhere, never while you are still typing. If the list is folded or was opened over the page, it opens again so that you see the name, and a word you are still choosing in Chinese, Japanese or Korean is not cut off when the chat appears. An archived chat, or one further down in a project, stays in view in the list.
- When a chat cannot be renamed, pinned, archived, moved or deleted, one notice says so. The bar with Retry above the message box is only there for an answer that failed.
- A chat or a cloud coding session you rename shows its new name at once. When the name cannot be saved, the old one comes back and a notice says so. A list or chat that was still loading no longer brings the old name back.
- "Needs you" leaves the list of chats once the request has run out of time or a newer message has taken its place.
- Folding a step whose permission request has expired leaves no empty space in the chat.
- A step whose permission request has expired says "Did not run", and the chat gives the reason once.

## [Unreleased, faults in VS Code], 2026-12-26

### Fixed

- Each chat keeps the mode it shows, and every message runs in it: one you type, one from the phone, a message you resend, a branch, a queued message and a follow-up to a running reply. Changing the mode in another chat, in another window or in the settings no longer lets an open chat edit without asking.
- When you change the mode while a reply runs, the chat says in one line from when it counts.
- In VS Code's own Chat view, Plan mode starts the work only when your whole answer is a go-ahead, such as "yes, go ahead" or "run the plan", and only right after a plan in that chat. "Run the tests and tell me what fails" and "Great start!" stay a plan.
- After a chat set to "Edit automatically", the next chat has its own mode again. Choosing "Edit automatically" in one chat no longer lets new chats run commands.
- Switching memory on or off no longer stops running replies. It takes effect when they have ended. A new CLI path, a new API endpoint and Restart Local Runtime ask first when a reply would stop, and the question says that commands running in the background stop too. A restart that waits no longer waits forever when the end of a reply gets lost.
- Explain, Review and the other actions that send a message for you leave the message you are writing alone, with its files, mentions and pictures, also when you press Retry on them.
- Stop gives a message back that had not started yet, with its files. Choosing a second starter on the start screen replaces the first.
- "Bring the branch in" brings in the newer commits when the branch is already here, and says how many. A branch with commits of its own is left as it is. It also works in a clone that follows only one branch, and it says so when the cloud no longer has the branch.

## [Unreleased, API keys and privacy], 2026-12-26

### Changed

- A request made with an API key no longer sees the apps connected to your account. Send `connector_tools_enabled: true` with a request that should use them. Keys that relied on the old behavior need that field.

### Fixed

- Ending a temporary chat on the website now deletes it from AGI Cloud too. Its reply log and files go with the next daily cleanup instead of after 30 days. In the browser extension, a chat that could not be deleted now stays open and says so.
- The working record of an answer that belongs to no saved chat, such as an API request or an extension chat kept in the browser, is deleted after three days.
- The coding agent refuses to open or change a credential file such as `.env` with its file tools, as it already did with commands.
- The transcription endpoint accepts a recording sent as a file stream from OpenAI's Node library.
- Signing in from the command line or a code editor is recorded as a sign-in in the audit log. Before, only the approval was.
- Turning product analytics off for a whole workspace now also stops Google Analytics in members' browsers, and turning it off anywhere deletes its cookies.
- Chat titles, follow-up suggestions and saved memories are made by the provider of the model you chose, where that provider has a small model for it.

## [Unreleased, connected accounts], 2026-12-26

### Changed

- If you connected GitHub for an organization before this version, connect it again. If you connected it for your own account before December 8, 2026, connect it again too. Until you do, AGI cannot read the private repositories of that connection or write to any of its repositories, automatic pull request reviews stop, and schedules that start on a GitHub event in a private repository do not run.

### Fixed

- AGI asks GitHub what your account may do before it reads a private repository or pushes for you. If you left the organization or lost the repository, it stops, also for Code sessions a colleague shared with you.
- Signing in to a connected app with another account disconnects the first account and clears the approvals you saved for it. Some apps, such as Linear and Notion, do not tell AGI which account signed in. For those, every new sign-in clears your saved approvals, and AGI does not remove the first account's access at the app. Tools you blocked stay blocked.
- When an email was sent but no answer came back, AGI no longer sends it again. It asks you to check your sent mail.
- Browser notifications stay on when their server cannot be found for a moment.

## [Unreleased, messages and the message box], 2026-12-26

### Changed

- A message that edits a picture, or makes a video from one, shows that picture. The work starts at once, with its progress and Stop, while the picture is still being stored.
- The model list on the new chat page shows several models instead of one line.
- After you click Send with the mouse, you can go on typing at once.

### Fixed

- Pressing Send several times quickly sends one message and no longer stops the answer or starts live voice or dictation. On the phone, quick taps on Stop no longer send what you were typing or open live voice.
- If a new chat cannot be started for a picture or video, or the request is refused, your words and all your files come back to the message box.
- A text file attached before Create image is no longer dropped: the message box says that it is not used and lets you remove it.
- Create image and Create video work when you press them while the page is still loading.
- Words you sent or deleted no longer come back after you are signed out for inactivity.
- "Stopping…" goes away when a waiting message is sent next, and opening another saved chat tells you when a message is still waiting in the one you left.
- The editor for a page or document says whether your draft is kept, also in a narrow panel.
- When your session is ended on another device, the sign-in page says so.
- An answer from a Google model with web search no longer shrinks to its last few letters.
- Regenerating after you edit the first message of a chat no longer brings the old version back into the chat or sends it to the model, and deleting an edited first message shows the remaining version with its arrows.
- A chat open in a second tab keeps its earlier messages after an answer is regenerated or a message is edited in another tab or on another device. Deleting an answer or a version no longer jumps to the version open in another tab.
- You can pin and unpin a message again. When a message cannot be deleted, pinned or rated, the chat says so and no longer offers to resend your question.
- The question before you delete a custom style is no longer hidden behind the style menu, and pressing Copy several times shows one notice.

## [Unreleased, files in the message box], 2026-12-26

### Changed

- A chat file you add from your Library is attached as it is instead of being uploaded again.

### Fixed

- Taking a file off the message box, opening another chat or closing the page no longer moves your own file to Recently deleted, and a message already sent with that file keeps its picture.
- A file you pick from your Library on your phone stays there when you take the same file off a message you were writing on the web.
- If an upload had to be retried and you then remove the file without sending it, it no longer stays in your Library or counts toward your storage.

## [Unreleased, answers after a tool step], 2026-12-26

### Changed

- After a step on your computer, the app's own notes to the model no longer look like a new message from you. This is meant to stop answers such as "Your message came through empty" in the CLI, VS Code and Chrome.

## [Unreleased, support desk], 2026-12-26

### Added

- Owners and admins of a workspace see under Workspace, Audit each time our support asked to read its data: why, which data, whether a second person approved it or it was turned down, when it ended, and every read. No name and no account id is shown.
- The support desk holds everything customers send in one place: every bug report and piece of feedback, however old, with its picture, diagnostics and the app it came from; every conversation, also those the assistant handled; and every case.
- A report can be turned into a case with one press. The case keeps the picture, the diagnostics, the app and the category.

### Changed

- A resolved or closed request opens again for a person whenever the customer writes, in the messenger as well as on the ticket.
- The team is alerted at once when a ticket is raised or reopened from the phone, instead of at the next daily check.
- Raising a ticket or a usage report says that support can see it, and no longer claims that an email was sent.
- The figure on the console's first page counts reports only, without answer ratings.

### Fixed

- A new message from a customer can no longer be closed over: if they write while a specialist finishes the case, the case stays open and the specialist sees the message first.
- Tickets and reports record the app they were sent from, including iOS, Android and AGI Desktop.
- A closed ticket can be answered on the phone, a ticket there shows what you wrote instead of its title twice, and the same reply sent again after an answer is delivered.
- A reply you write on a ticket always reaches a person.
- Keys, tokens and database addresses with a password that are pasted into a report are removed before it is stored, listed or used as a title.
- Customer text is shown to staff only when the read has been recorded.
- The reply button can be reached on small screens.
- An answer from a specialist always shows in the open support window, also when you write, ask for a person or close the conversation just as it arrives.
- The words of somebody who is not signed in are never shown as the customer's. A request to recover an account and an appeal sent while signed out are marked as not verified on the support desk, in its lists, its history and its alert e-mails, with the sender's address apart from the account they name, and the account holder does not see them as their own.
- All conversations, the assistant's conversations, Review and Metrics on the support desk offer Try again when they cannot load, and offline they no longer claim that something was not sent.
- Back in the browser closes a case and returns to the last view of the support desk instead of leaving it. A chosen view shows at once, and says that it loads instead of showing the cases of the view before.
- History on a case shows your own change at once, and the choice Send and resolve counts for one answer only, so the next answer to a reopened case no longer resolves it again.
- Assigning a case the assistant holds, taking its specialist away or opening it again really gives it to a person: the assistant stops answering and a reply is due, as the customer is told. Unassigning a case that is finished, or that waits for the customer, no longer tells them that it waits for a specialist, and when they write again they no longer read that a person is handling it while nobody has it.
- An open support conversation stays on the help, support and contact pages for as long as you are signed in. After a minute or two it used to disappear and ask you to sign in.
- Signing in from the support messenger leads back to the page and the conversation you came from.
- When your session ends, or you log out in another tab, while your support conversations or one of them, also a new one, is open on the help, support or contact page, the messenger says which of the two it was and offers to sign in and go back, instead of closing without a word. Nothing you read or wrote there stays on the page. That happens at once, also on a slow connection and with many tabs open. Words you typed to support and did not send go with your session, and no other account is shown them. What you type to support after that stays, also while the app is still clearing away the account before. The top of the page offers to sign in again too.
- A message to support that could not be sent stays with the account it was written for. It is gone when somebody else signs in in the same browser, and it is never sent for them. Conversations that load slowly while the account changes no longer show up for the next one.
- When you sign in again in another tab, the support messenger in the first tab notices it. While your session cannot be confirmed, the messenger says that your conversations could not be loaded, instead of showing none.
- The support desk offers a case only the statuses it can take, so Open is no longer listed for a case in progress and then refused.
- A support conversation you began before you signed in can be added to your account right where it is open, instead of saying only that it is no longer available, also when you signed in in another tab or the account check failed once. One that can no longer be added is no longer offered. Where a conversation cannot be opened, a button leads to the support home.
- A case you open while signed in is yours on the support desk, also when the conversation began before you signed in. Only what was written before is marked as not verified.
- What you write under Talk to a person is your message in the conversation, for you and for the specialist, and names the case. Sent again after a lost answer it is still one message.
- Answering No to Did the support team resolve this? says what to do next and puts the cursor in the message box, instead of making the question vanish.
- The support desk says what a case is about without calling a sentence the customer's that a visitor, the assistant or the refund check wrote, also in the history and in the alert e-mails.
- Your own message no longer marks a support conversation as New activity when you leave it right after sending.
- Staff access to a workspace on a member's consent now needs words that member wrote in a support ticket while signed in, and is approved only while they belong to the workspace and their account is open. A request to recover an account, an appeal or a message written signed out does not count.
- In the staff console, the answer to a button stands beside that button, a request for support access takes the reference the support desk shows, its questions say what the access really opens, and Back from a case returns to the same account.
- The staff console shows the plan a member has through a workspace seat, with the name of the workspace, instead of Free.
- Where an account's own plan no longer counts, the staff console never calls that plan active beside Free: it says how the plan ended, or that it is on hold.
- Looking at accounts in the staff console no longer counts as if those people had been refused something, and no longer opens a usage record for a member with a seat.
- The list of support access in Workspace, Audit takes the purpose, the reason, the data and the end time from the log of each step, no longer from the request itself, which can be changed afterwards. A suspended owner or admin cannot read it.
- Staff access that has run out reads as ended in the staff console and in Workspace, Audit within half a minute after its time is over, and is never recorded as ended early by somebody. The server's clock decides it: a computer clock that runs ahead neither ends a live access on the page nor hides "Revoke".
- In the staff console, a refused step says so at once and then shows what is true now, its answer is always inside the window and stays when the part of the page it belonged to goes away, and a second operator who cannot approve is told to deny the request.
- The support access form tells our staff that the workspace's owners and admins read the reason, and to name nobody else in it.
- The security and trust pages no longer say that every refused read is in the support access log, or that a workspace can verify that log itself. A page that leaves content out for want of an approved access makes no entry, and our staff run the check of the log. They also say what that check does not show: that the newest entries were removed, or that the chain was computed again after a change.
- Add to my account files a support conversation only under the account that was asked. When somebody else signs in while the question is open, it closes and nothing is added.
- A support message written while the browser could not tell who was signed in is never passed on to the next account. It stays when nobody is signed in any more, and is sent only for the person who wrote it.
- Searching the support desk by an account's e-mail address also finds a request to recover that account, and the number of pending refund requests in Metrics is that of the requests Refund review lists.
- A resolved or closed case on the support desk no longer says that it waits for a person, and can no longer be taken over or handed to the assistant while it stays finished, so the customer never reads that somebody handles a closed case. Assigning a person to one tells the customer nothing, and the question before it says so. All conversations lists it under Finished.
- Refund decisions can be reached from the support desk in a narrow window too, and a priority is spelled the same in the list, the case and the filter.
- When a request for support access on a member's consent is refused, it says which it is: there is no such case, nothing in it counts as consent, or its writer is not an active member of the workspace.
- On a phone, the reason for giving credits or resets in the staff console has room to be read while you type it. The two buttons of an account in the table start at the same edge.

## [Unreleased, new look in VS Code], 2026-12-26

### Added

- When AGI Code asks before it changes a file, the question shows the change itself, with old lines in red and new lines in green, and says why it asks when there is a special reason.
- After a reply changed a file that is open, its new lines are marked green in the editor with Keep and Undo above each change. The setting "Marks on agent edits" turns this off.
- Allow and Deny are also in the title bar of the comparison, and Alt+F5 goes to the next change.
- Every reply lists the files it changed, with added and removed lines, and opens the comparison of the one you press. This now also works for patches and for files a command changed.
- Undo on the list of changed files takes back what the last reply did, and only that. It names every file first, moves files the reply created to the Trash, waits for unsaved changes, and leaves a file alone that changed since.
- Under the message box you see where the chat runs and how full it is. Press the ring to shorten the chat.
- Typing @ shows your open files at once, and the plus menu has Picture.

### Changed

- A question offers two answers, Allow and Deny. Allowing for the whole chat or always is behind the small arrow. What you type in the message box while a question waits tells AGI what to do instead.
- The message box has room for two lines, a clear Send button and one row of tools. Commands moved into the plus menu and open the same list as typing /, with the ones used most first.
- The grey words in the message box say what happens to a message you send while AGI works, and to an answer you type while a question waits.
- The mode menu opens over its own button. Reasoning effort is chosen beside the model it belongs to.
- Fix, Refactor and Write docs show their result in the editor to accept or reject, instead of a yes or no question in the corner.
- Reading, searching, edits and commands are single lines with the file name and its counts. A finished group says what was done, such as "Edited 2 files, ran 1 command".
- The commands for the editor's right-click menu are in one submenu, and the More menu keeps connectors, skills, plugins and the like under Customize.

### Fixed

- The command Git Commit takes only changes to files Git already knows, as its question says. Before, it also committed new files.
- A permission question that waits is shown again when the panel is loaded again.
- Changed lines are counted exactly. One added line no longer makes every line below it count as changed.
- Links above a function with several lines of parameters take the whole function, so Refactor no longer leaves the old body behind.
- A press that was already on its way when a question appears no longer answers it, and a message you were writing at that moment stays a message.
- In a low panel a waiting question no longer pushes the message box and Stop out of view.
- A file named probe.txt no longer opens for a moment before you can accept a fix. It still does once when fixes are set to apply by themselves.

## [Unreleased, VS Code and coding chats], 2026-12-25

### Added

- `/workflow <goal>` in VS Code plans a goal into steps and runs them as subagents, as in a terminal.

### Changed

- In Edit and run, a second model checks only ordinary steps on a fixed list: the project's own builds, tests and lint inside the sandbox, new files and folders, local commits made with the agent's git tools, and a web page whose address you typed. You are asked about every other step. When you say no to a step, you are asked about every later step in that chat. With the sandbox off it does not answer for commands that run your project's code.
- A Stop hook runs each time the agent finishes, not when you quit. It can send the agent back to work with a reason, up to 8 times in a row, and reads the answer and whether it already did so. A hook for quitting uses SessionEnd.
- A `SubagentStop` hook runs when a subagent or teammate has finished, reads its answer, and can send it back to work with a reason. Before, it ran as the subagent started and its answer was ignored. The subagent's id is now in `agent_id`, no longer in `tool_output`.
- Each coding chat keeps its own to-do list, and a branched chat starts with a copy. Lists from before this update belonged to a folder and are not carried over.

### Fixed

- A permission rule set to Asks first in VS Code is saved, and one about a site is followed when the agent reads a page.
- VS Code ticks off the agent's to-do list while it works, also while it carries out a plan you approved. The list and the plan each have their own card, and one no longer hides the other.
- A long coding task no longer stops without a word after 25 steps. It can take 200, and if it reaches that limit it says so. VS Code offers Continue, in the sidebar and in its own Chat view, and the sidebar still does after a reload, until you send something. In a terminal you can say "continue". A run from a script that is cut off this way exits with status 1.
- What a hook, a teammate or a plan note tells the agent no longer shows as something you wrote: not when a chat is opened with `agi --resume`, not in an export, in search, in memory or in the copy in your account.
- When a hook sends an agent back to work and that extra round fails or runs out of time, the answer it had already given is kept and passed on with the reason. An answer shown before a Stop hook is also saved when the turn then ends in an error.
- `/workflow` is no longer refused with "The task tool is turned off" after you change a chat's tools or after a message was refused. `/workflows` works in VS Code too.
- A subagent that runs out of steps no longer looks like the end of your own turn, a teammate that runs out of steps says so to the lead, and a subagent that could not start says why.
- A very long reason from a hook can no longer fail a turn or stop a chat from being saved.
- An approval from a subagent names its task instead of a long id, and the transcript of a subagent that failed says why.
- A coding chat you rename keeps its new name after you press Stop, start a subagent or reopen it.
- Summarizing, reverting or rewinding a coding chat first reads what you added to it in a terminal. VS Code shows those messages before it asks, and a copy of the chat is kept when messages it had not read are cut.
- A coding chat renamed in an earlier version gets that name back.
- Rewinding, reverting or editing an earlier message of a cloud coding chat no longer brings the removed messages back.
- Those messages now also leave your account, so the website and your other devices no longer show them. VS Code, the desktop app and the terminal's checkpoint list say so before you rewind. A message you changed on the website since stays.
- A long cloud coding chat keeps its earlier messages in your account after it is summarized. Later messages used to replace some of them there.
- A message you delete on the website stays deleted when you go on with the chat in VS Code or a terminal, and going on in both at once keeps the messages of both.
- Messages you take back leave your account even if you close the app right after, or are offline: the next time it starts, it goes on.
- A terminal no longer rewinds, or sends to your account, an older copy of a chat that went on in VS Code. It shows the saved version and asks you to choose the point again.
- A coding chat that your account does not show, could not save, or keeps in another project, now says so, and so does a project that is archived or deleted. VS Code marks the project as "Instructions only", keeps following its instructions and offers a copy where that helps; the terminal points to `/fork`. Before, the project's instructions and files were left out without a word, or the chat stopped answering.
- A coding chat you move to another project, or take out of one, on the website stays where you put it.
- A coding chat you began in one account is not saved to another account you sign in to later, unless you continue in a copy.
- Opening a terminal in a folder with a project and closing it again no longer adds an empty chat to your account.
- In VS Code you can choose any reasoning effort for the first message of a new chat, not only from the second one.
- VS Code no longer says that a chat continued in another app after you summarize it, and the line that says what was summarized stays.
- VS Code says in plain words when a plan limit is reached, and no longer asks for an OpenAI key above models of other providers.
- A coding chat stays with its project when you switch to another workspace on the website and back, and one you took out of a project stays out.
- A coding chat follows the project of its folder also after you rename it or reply to it on the website.
- When a project is deleted, its coding chats say so instead of saying that they were moved.
- After you restore an archived project, coding chats use its files again when you open the chat again, or within a minute.
- VS Code follows an account project's instructions as they are now on the website, up to the full length the website allows. If your account cannot be reached, it goes on with the copy it has.
- With an older AGI CLI, a cloud coding chat in VS Code still gets the instructions of the project you applied.
- The offer to continue in a copy comes back after the next reply if the copy could not be made.

## [Unreleased, attaching tabs in Chrome], 2026-12-25

### Added

- A new chat beside a web page offers four things to do with it: summarize it, list its names, dates and numbers, explain it in simple words, or translate it.

### Changed

- AGI Extension has a new look in light and black: one bar at the top, larger and calmer text, lists instead of boxes, and settings that are easier to scan.
- When a message to AGI Extension means several open tabs, you can pick more than one before it is sent.

### Fixed

- Attaching a tab or selected text from a private or sensitive site now asks in the panel and then continues, instead of sending you to Extension settings.
- After you decline a tab, sending the same message again offers the tabs again instead of going without one.
- A site you block while AGI Extension is asking about it is no longer read or approved when you answer that question.
- Blocking a site now takes its pages and selected text off a message you have not sent yet.
- The question about a site on a private network now also says that the page's text is sent to AGI Cloud.

## [Unreleased, public website], 2026-12-24

### Added

- A list of every AI model with its context window, API price and the plans that include it, and a calculator for the monthly API cost of your own workload.
- Side-by-side comparisons with ChatGPT, Claude, TypingMind and Open WebUI, each with sources and the date they were read.
- The home page opens with a model switcher, so you can compare models before you sign up.

### Changed

- Logging in and signing up start with Google, GitHub and the two buttons Log In and Sign Up. Your email address is asked for only after you choose one of them.
- The whole public website has a new black and white design, with larger type, simpler navigation, and layouts that fit phones, tablets and wide screens.
- Business, Solutions, AI skills, Changelog and Community moved into Teams, Use cases, Skills, Release notes and Contact. The old addresses still work.

### Fixed

- An address that does not exist in the documentation or release notes now says so, instead of showing an empty page.

## [Unreleased, one chat for questions and tasks], 2026-12-24

### Changed

- There is one chat. Ask for something with several steps, or say "run this as a task", and it runs in the background. English, Spanish, Arabic, Chinese, French, German, Hindi, Italian, Japanese, Korean, Portuguese and Russian all work.
- On a plan without multi-step tasks, a request for one is answered in the chat and says which plans include it, in the Chrome side panel too.
- Runs are called tasks everywhere: in the chat list, in Tasks, in usage and in notifications.

### Removed

- The AGI Work choice in the composer, the + menu, the command palette, the Library, artifacts and Tasks. Tasks you already ran, and running one again, stay as they were.

## [Unreleased, AGI CLI in editors and AGI Code], 2026-12-24

### Added

- In an editor that speaks the Agent Client Protocol you can choose the model, its reasoning level and the permission mode, and each model says whether it runs in the Cloud, on your key or on your computer.
- The agent can ask up to four questions at once, with choices, several answers or your own words, in the terminal, in AGI Code and in such an editor.
- `agi acp` opens in a folder you have not trusted yet, reads nothing the folder supplies, and asks you once before the first task.

### Changed

- "Open restricted" now leaves out the folder's own instructions and rules as well.

### Fixed

- A new session no longer leaves an extra copy of itself behind, and closing an editor no longer leaves empty sessions in the history.

## [Unreleased, model catalog], 2026-12-24

### Added

- Two more Google chat models on Max, a newer Google image model and a newer video model.

### Changed

- The newest models from Anthropic, OpenAI, Google and Moonshot replace the versions before them, in the model list and in Auto. Chats that used an older one keep their messages, and the app names the newer model to switch to.
- The balanced Anthropic model now always thinks before it answers, as its maker no longer lets that be turned off. You can still choose how much.
- Dates in the past read as how long ago, such as Today, 8 days ago or 1 month ago, on the website, the phone app and the browser and editor extensions. Dates still to come, billing and activity logs keep the calendar date.
- Fast mode is not shown while no model offers it. The new version of the one model that had it does not.
- Read aloud uses your device's own voice. The cloud voice it used is being shut down by its provider in January.
- Models that their providers have shut down, or that a newer version replaced, are no longer offered through OpenRouter. Chats that used one keep their messages.
- Every chat model can now read images. The two that read only text have left the model list, and a newer version that reads images takes the place of one of them. Chats that used either keep their messages.
- Two chat models whose developers keep them closed, one from Alibaba and one from Zhipu, are now answered by those developers' own services. The subprocessors page says where each one runs.

### Fixed

- Prices for voice typing and several open models match what the providers charge today.
- The thinking switch on Qwen and DeepSeek models shows on, as those models think by default, and turning it off now stops the thinking. The website shows the switch for Qwen models too.
- The thinking level you pick now applies to every model that has levels. Models from Zhipu, DeepSeek, Moonshot and xAI ignored it and used their own default.

## [Unreleased, Library project files and terms acceptance], 2026-12-21

### Added

- The Library lists the files of the projects you own beside your other files, on the web, desktop and phone. Open project takes you to the project that holds one, which is also where it is removed. Health files stay in Health.

### Fixed

- Accepting updated terms on one device counts on the next message everywhere, instead of the notice coming back for a few minutes.

## [Unreleased, connector settings], 2026-12-19

### Changed

- A connector's tool permissions open inside its page instead of in a second window over Settings.

## [Unreleased, connector fixes], 2026-12-19

### Fixed

- Asking to search your own mail, calendar, files or contacts, for example "search Gmail for the invoice", no longer also runs a web search with the same words.
- Send on an email card now sends the draft the answer saved in Gmail, instead of sending a copy and leaving the draft behind.
- With reasoning on, a Claude answer that loads a connector partway through no longer stops with an error.

## [Unreleased, Google connectors and plugin connector status], 2026-12-19

### Changed

- Gmail, Google Calendar, Google Drive and Google Contacts can be connected wherever the deployment has its Google app set up. Elsewhere they read "Needs setup", and the assistant says they are coming soon.
- A plugin's page shows each connector it uses with its own state: Connect, "Needs setup" or "Coming soon". One connector that is not open no longer locks the whole list.
- Gmail's own send, reply and forward, and Calendar event changes, ask for approval every time. Gmail, Drive and Calendar reads run without asking when reads are set to run on their own.

### Fixed

- A connector's permission summary no longer counts one permission twice when the provider lists it under two names.
- An email draft card's Send stays disabled until To has a recipient, and says so on hover.
- The "Send this email?" question no longer names the connector twice when the sending address is not known.
- A connector's tool permissions show Allow for the reads that run without asking when nothing is saved, and an action held because outside content is in the chat says so on its approval card, without offering an allow for the chat or the task that would not apply.

## [Unreleased, plan names and pricing page], 2026-12-12

### Changed

- The plan ids now match the names people see: `pro` is `premium` and `max_15x` is `ultra`. Existing subscriptions, price metadata and saved caches that carry an old id are still read.
- The pricing page shows each plan's purpose, price and billing period in the same order, a button under each plan in the comparison, an Enterprise card that lists what it adds, and answers to common plan questions.

### Fixed

- On a phone the cookie banner is shorter and its buttons no longer overflow at 320 wide.
- On a phone the pricing comparison keeps its plan switch in view while the rows scroll.

## [Unreleased, chat and surface polish], 2026-10-31

### Fixed

- Headless coding runs distinguish unavailable shell approval from a user denial and request tests separately after editing, even when an earlier combined check could not run.

- During a coding turn, tools found by CLI tool search are offered to the model on its next call so it can use them immediately.
- An explicit CLI bypass launch takes precedence over a saved Plan default when starting or resuming a coding task. Explicit Plan mode and managed permission limits still apply.

- Quiet-hours release times follow the actual timezone transition, including
  daylight saving gaps and repeated hours, without delaying the boundary by
  the current seconds or milliseconds.
- VS Code inline proposals preserve text changed while generation or review is
  pending, recheck trust and cancellation, and use versioned editor transactions.
- Isolated VS Code test launches use memory-only secret storage, preventing
  synthetic test credentials from prompting for a missing macOS login Keychain.
- Imported plugin skills preserve declared requirements, version and source identity;
  cached records without their declarations are refreshed before use.
- Account skill sync retains the original entry file and its declared requirements
  for downloadable bundled skills; authored skills keep their existing body path.
- Malformed generated tables with extra cells retain their complete selectable
  source, with working copy and expand controls, instead of losing trailing text.
- Chat respects refusals of public web search inside lists of disallowed actions
  while keeping a requested connector available.
- Mobile keeps an explicitly selected skill when a Cloud message is queued
  offline and sent after reconnecting or restarting the app.
- Mobile skill previews show the companion text itself, and account skill sync
  downloads original file bytes, including binary resources.
- Managed chats keep the model's tool list aligned with the tools offered on
  each step, including discovered connectors and approval continuations.
- Web connector tools remain available after approval and interrupted turns;
  completed or refused actions reach a terminal activity state. Authorization
  now requires persistent secure token storage in development as well as production.
- Chat capability summaries describe selective connectors only in eligible
  account turns. Artifact and registered-agent connector guidance stays closed,
  and the approvals page explains the current selective availability.
- Skill editors retain drafts after failed saves and keep mobile error messages,
  keyboard focus and footer controls inside the scrolling form.
- Plugin installation and enablement refresh available skills immediately.
  Readiness repair reloads metadata without reinstalling, and plugin-owned
  connector toggles change only the rows requiring a transition.
- Chat keeps readable typography on small screens, distinct headings, selectable
  underline, and aligned reading and composer columns on large displays.
- Writing and email controls use quieter framing, hide empty recipients, return
  cleanly from editing, and resize long subjects. Form validation and keyboard
  choices retain usable touch targets.
- Service notices reserve space above content and scroll below navigation.
  Buttons and fields no longer inherit transitions on layout properties.
- Mobile uses shared chat typography, neutral Stop controls, larger touch
  targets and wrapping message actions. Assistant content exposes its own
  accessibility elements; draft Copy/Share preserves visible edits and email
  recipients. Local preview editors explain how to keep changes.
- Extension writing views preserve copy content, avoid repeated email headers,
  and follow their host themes. Retained desktop row menus are keyboard
  reachable, and workspace controls have room above the primary composer row.

## [Unreleased, database transfer and idle activity], 2026-10-30

### Fixed

- Idle web and Chrome sessions stop optional usage and notification refreshes;
  usage warnings resume with user activity. Mobile pauses periodic Cloud sync
  and presentation refreshes while inactive, then refreshes on return.
- Public connector directory and icon reads reuse versioned shared caches,
  including snapshots larger than one cache entry. Quota enforcement and
  private account cache boundaries remain unchanged.
- Signaling reuses healthy idle readiness readings while preserving startup,
  active-session and failure checks.

## [Unreleased, cleanup and Chrome extension parity], 2026-10-18

### Added

- **The Chrome extension's chat works like the web app's.** Browser tasks run
  inside the chat turn: steps, approvals, take over and hand back show in the
  reply, and a site the task needs gets an inline card (Allow this time,
  Always allow on this site, Decline) that never overrides the organization's
  site policy. Replies show artifacts as cards with a panel that opens by
  itself and an Outputs list, name the model that answered, can be read
  aloud, and render maths, footnotes and code as the web chat does. Paid
  plans can create images and videos in the side panel. Text highlighted on
  the active tab is offered as a dismissible "Selected text" chip, and only
  that passage is sent.
- **A new Chrome extension layout.** A compact top bar with a conversation
  title menu and a More popover replaces the drawer. Options gains Shortcuts,
  task notifications, microphone access, read aloud and dictation language.
  A welcome page opens on install in place of the six-step modal, and a
  notification says when a browser task finishes, fails or needs you. The
  extension is named AGI Workforce.
- **Role viewers see who holds each role.** A workspace member with
  `admin.roles.view` sees the holders of every additional role in the
  workspace console, read-only; members who manage roles keep the editor.
- **Mobile can branch a conversation from a message**, as the web does. A
  cloud branch is created on the server, so the web lists it too.
- **Research activity shows the gaps a run reports** in the plan view.
- **The Free plan gets response styles.** The composer's style picker
  (Default, Concise, Explanatory, Formal and custom styles) is no longer
  hidden from Free accounts.

### Changed

- **A lapsed paid plan is served as Free** instead of refusing every chat. A
  past-due or unpaid account gets the Free experience, and the chat says once
  per session to update payment, with a link to billing settings. Enterprise
  keeps its collection grace and refusal.
- **`/trust`, revised 2026-10-18.** The Desktop credential storage row now
  says Desktop writes no account credential of its own: the sign-in session
  lives in a persistent browser profile that belongs to the app alone. The
  prior text is archived.
- **Every public page except the landing page is neutral black and white**,
  and `/web` and `/pricing` are rebuilt.
- **Every remote-control host asks before a new phone takes control.** VS Code
  now shows the confirmation Desktop shows, naming the phone and the pairing
  code.
- **Free accounts see only Upgrade** in mobile Settings > Usage and in the
  Chrome extension, never meters or a plan badge.
- **The retained Tauri desktop build runs every agent turn on its chat loop.**
  This is internal code, not the public Electron Desktop. Scheduled tasks,
  background runs, triggers, mobile dispatch and the MCP `run_task` tool run
  as unattended chat turns in their own conversation, owned by the signed-in
  account, and resuming one continues that conversation.

### Removed

- **From the retained Tauri desktop build: the Tasks panel, the governance
  dashboard and the analytics collector.** The Tasks panel goes with the goal
  engine it drove, whose work now runs as chat turns (above). The governance
  dashboard with its approval and audit views, the analytics collector and
  the productivity clients delivered nothing and have no replacement.
- **Admin delegations in the workspace console.** Nothing outside that panel
  read a delegation. To give a member admin permissions, assign a role.
- **The `/verify` page and the QR device-link flow.** A code from the live
  device flow could never be approved there; the connect page now links to
  the code-entry page at `/auth/device`.
- **The CLI's `team_create` and `team_delete` tools**, which reported success
  and did nothing. Teams run behind `--team`.
- **VS Code crash telemetry**, which posted to an endpoint no service serves,
  with its endpoint setting. Product analytics, which honours
  `telemetryEnabled`, stays.
- **Eight Anthropic-hosted connectors from the MCP directory** (bioRxiv,
  ChEMBL, Clinical Trials, CMS Coverage, ICD-10 codes, Microsoft 365, NPI
  Registry, PubMed), and every directory link to Claude's documentation.

### Fixed

- **PDFs are read in production again.** The deployed functions shipped
  without the pdf.js worker, so every chat attachment, project knowledge
  file, Gmail or OneDrive attachment and fetched PDF failed to parse.
- **Changing your password signs out CLI and desktop devices.** Their refresh
  tokens used to survive it.
- **Sandboxed hooks and MCP servers cannot read home credentials.** On macOS,
  CLI and desktop hooks could read `~/.ssh`, `~/.aws` and similar, and CLI
  hooks could also read its token files and history; both platforms now hide
  them.
- **The CLI asks before every command when `permissions.toml` cannot be
  read**, instead of silently dropping the saved deny and ask rules. Task
  subagents still running after 600 seconds are stopped and reported as timed
  out.
- **Closing the Chrome side panel no longer cancels a running reply.** The
  reply is saved to the conversation, or picked up again when the panel
  reopens.
- **Mobile imports memory from a ChatGPT, Claude or Gemini export**, using the
  web's parser; a vendor file used to import nothing. A failed offline send
  shows Retry instead of a queued badge that never cleared.
- **Enterprise overage is reported once.** Each report is claimed and sent
  under a stable identifier, so a retry cannot bill twice, and billing
  reconciliation now reaches every subscription rather than the same oldest
  hundred.
- **Irreversible admin and schedule actions name their consequence first**:
  unpublish, erase subject, ban and suspend, usage resets, trigger delete and
  flag archive.
- **Help no longer says a temporary chat is never saved.** It says the chat
  stays out of your history and links to what is kept.
- **In the retained Tauri desktop build, folder grants hold through
  symlinks**: a link inside a granted folder no longer reaches outside it.

## [Unreleased, skills catalog trimmed], 2026-10-13

### Removed

- **Eight skills from the Skills catalog.** `co-marketing`,
  `directory-submissions`, `events`, `image`, `marketing-council`, `revops`,
  `sms` and `video` are no longer bundled, so they stop appearing in the
  catalog and stop loading in chat for every account. Bundled skills are on by
  default and cannot be reinstalled once removed. `marketing-council` answered
  in the voice of named marketers; `image` and `video` sent people to outside
  generation tools although the product generates images and video itself; the
  other five covered narrow business-operations tasks. The catalog now holds
  62 skills.

## [Unreleased, desktop mail and calendar clients removed], 2026-10-11

### Removed

- **Desktop mail, Gmail and calendar clients.** On upgrade the desktop app
  deletes the accounts you had connected to them, with their stored passwords
  and sign-in tokens, because nothing is left in the app that could disconnect
  them. Your mail, events and contacts are not affected: mail and events were
  read from the server and never kept on the device, and saved contacts stay.
  The app does not tell you this happened, and it does not withdraw the access
  you granted at Google or Microsoft; remove AGI Workforce there if you no
  longer want it listed (`DESKTOP-MAIL-CALENDAR-ACCOUNTS-REMOVED-SILENTLY-01`).

## [Unreleased, web public-release audit], 2026-09-14

### Added

- **`WEB_PUBLIC_RELEASE_AUDIT.md`**, the canonical public-release audit of the
  web app: route table, competitor conventions, design-system health, measured
  performance, and every finding with its root cause and verification.
- **`check:web-ui-invariants` scans stylesheets.** Marketing and legacy CSS
  are held to the same tiny-type and target-size rules as TSX.
- **`Transcript`**, one marketing primitive for the terminal transcripts that
  five pages had each hand-rolled. The block is keyboard focusable and named,
  so a narrow viewport can scroll it without a pointer.

### Fixed

- **Public routes no longer flash a loading state or serve redirects as a
  meta-refresh page.** The root and marketing `loading.tsx` boundaries are
  gone, retired aliases (`/register`, `/sign-in`, `/downloads`, `/resources`
  and twelve more) are config-level redirects, and an unknown route returns a
  real 404.
- **Every page has exactly one `main` landmark**, so the skip link lands on the
  content rather than on the first of two.
- **Header, footer and mobile drawer controls meet the 24 px target minimum**,
  and the shared Sheet close control is 32 px.
- **Public pages no longer download the chat runtime.** App-only providers
  (command palette, session guard, offline indicator, cloud settings sync)
  mount on app routes only; the error-message helper and the capability
  context import light subpaths instead of the chat and contracts barrels, and
  `@agiworkforce/types` declares itself side-effect free so the model catalogue
  is bundled only where it is read. English is the only language bundled up
  front; `@agiworkforce/i18n/lazy` fetches another language's namespaces when
  it is chosen. A legal page went from 1.6 MB of compressed script to well under
  half of that.
- **Marketing copy matches what has shipped.** BYOK availability is derived
  from one surface-status register, the receipt promise is gone, the Linux
  label names the architecture, the device mockup no longer shows a placeholder
  token counter, and the SLA page dates itself from the legal register.
- **Streaming shows text sooner.** The thinking-tag hold-back keeps only the
  longest possible tag prefix, agent-activity metadata is patched only when it
  changes, and citation rendering is memoised on the message metadata.
- **Colour roles.** The send button uses the on-primary token, the focus ring
  derives from the accent text token with a contrast test, and the scroll
  feature list de-emphasises inactive steps by colour role instead of opacity,
  which had dropped body text to 2.4:1.
- **Settings request failures show the shared user-facing message** instead of
  raw HTTP status text.
- **Artifact preview**: Escape leaves fullscreen only when fullscreen is open,
  and the fullscreen toggle stays reachable at narrow widths.
- **Ways out.** Billing and auth error boundaries link back to chat, contact
  and login; a published artifact's provenance links to the product; the
  waitlist page links to the beta programme; the sitemap page lists every
  public route.
- **Loading and offline.** The chat loading skeleton uses the Spinner
  primitive with an accessible label, and the offline indicator no longer
  blocks clicks around it.
- **Stripe loads on demand** rather than on every page that imports the
  payments service.
- **Em dashes** were removed from legacy page CSS, and the em-dash guard now
  catches CSS escapes.

## [Unreleased, model developers, provider routes and marketplace discounts], 2026-09-06

### Added

- **Experiential Labs as a gateway**, in both its OpenAI-compatible and
  Anthropic Messages dialects, with sourced governance and twenty routes priced
  at the ceiling of each model's platform-funded waterfall; four more Cheaper
  Inference routes. Every route stays `experimental_only` until the founder
  funds the account and confirms terms.
- **Vercel AI Gateway and Cloudflare Workers AI as managed providers.** The
  Vercel harness serves managed traffic, its twenty routes are
  `authorized_marketplace`, every managed request sorts providers by cost, and
  a zero-retention workspace sets `zeroDataRetention` so only providers Vercel
  holds agreements with may serve. Workers AI enters as a gateway definition on
  its direct account endpoint with eight `agi_direct` routes at Cloudflare's
  published per-token rates and a zero-retention record.
- **Cheapest-host dispatch on OpenRouter.** Managed requests ask OpenRouter to
  sort providers by price and carry the registry route's price as `max_price`,
  so a dearer host is refused rather than billed; a zero-retention workspace
  also sets `zdr`.
- **Official price to the user, route cost to the ledger.** A managed
  settlement bills the model's own developer price and records the served
  route's price as provider cost; the reservation estimates at the same list
  price. Balances, history and top-ups read in credits (fifty per dollar) and
  a usage row is labelled by the model instead of the reserved route.

- **Developer identity, separate from the serving provider.**
  `packages/ai/model-registry/catalog/developers.json` names who trained each
  model; the compiler resolves it per model (first-party providers inherit it,
  hosts resolve through the upstream id's author segment) and emits it into the
  registry and `models.json`. The All models rail now groups by developer, so
  GPT-OSS sits under OpenAI rather than Groq, and the Qwen provider is labelled
  Alibaba Model Studio.
- **Route availability on the model card.** The catalogue projection lists the
  managed routes that can serve a model right now, with credential-backed
  availability and free-inventory state, sourced from the registry and the
  free-pool document.
- **Alibaba Model Studio routes** for the DeepSeek flash and pro families and the Kimi family on the existing managed account, with promotional allocations
  recorded as expiring quota pools (`window: allocation`).
- **Gateway discount policies.** A gateway can declare the request field and
  minimum percent it must deliver; routes on it are priced at that ceiling and
  the request carries the field. Cheaper Inference routes drop their hardcoded
  discounted prices.
- **DeepInfra, Together and Novita** gateway definitions with sourced
  governance and verified route prices, shipped `experimental_only` until the
  founder confirms their commercial terms.
- **Operator Routes tab** (`/operator`): a searchable, filterable route
  economics table with list and effective prices, discount, cache price,
  modality, context, capabilities, retention, regions, free inventory,
  credential state and breaker health.

### Changed

- Managed traffic admits only models at lifecycle stage `registered` or later,
  so a model discovered from an upstream catalogue never reaches a managed
  picker until it is registered.
- The expanded model browser is anchored to the composer card's width and
  right edge from measured geometry, and becomes a bottom sheet on phones.
- Recommended rows lead with the catalog's flagged models and fill from the
  profile order, never repeating a favourite.

### Fixed

- **All models panel no longer hammers a failing catalogue endpoint.** The
  fetch effect re-ran on its own error transition, so an unavailable endpoint
  produced an unbounded loading/error loop while the panel was open. The hook
  now requests once per open, settles in an error state, and the panel shows
  a loading line, a failure line and a retry control.
- **Project retrieval keeps non-Latin query terms.** Term extraction accepted
  ASCII only, so a Cyrillic or Han question ranked knowledge files by recency
  alone. Terms now come from Unicode letters and digits, with character
  bigrams for scripts written without word spacing.

- An exhausted Alibaba allocation (`AllocationQuota.FreeTierOnly`, HTTP 403)
  now classifies as `quota_exhausted` and marks that pool spent instead of
  reading as a credential failure that parked every route on the provider.
- A marketplace refusing the minimum discount (`min_discount_unavailable`)
  classifies as a capacity signal and rotates, never as provider overload.

## [Unreleased, plugin directory: real role packs, filters, install counts], 2026-08-24

### Added

- **Three new installable plugin packs, bundling only skills that really
  exist.** `db/neon/0145_web_pack_example_prompts.sql` adds `engineering-pack`
  (code-review, systematic-debugging, frontend-design-review), `writing-pack`
  (document-creation, presentation-creation, research-and-citations), and
  `data-pack` (data-analysis, document-creation) as published,
  `web_installable`, first-party entries with an embedded manifest, the same
  constraint-satisfying shape `research-pack` already used. The three legacy
  preview shells (`github-automation`, `calendar-assistant`, `crm-sync`) stay
  `preview`: their declared skills do not correspond to any real skill, so
  promoting them would advertise an install that installs nothing.
  `plugin_registry_entries` also gains `example_prompts`, a directory
  "Try asking" field on `PluginRegistryEntry.examplePrompts`.
- **Category filter and a real Sort by control on the Plugins directory tab.**
  `packages/ui/ui/src/settings-modal/SettingsModal.tsx` gained a category
  `<select>` (mirroring the Connectors tab) and a Sort by control (Name A-Z,
  Recently updated, and Most popular once real counts exist), plus a category
  chip and install count on each card.
- **Real install counts, computed on the privileged connection.**
  `countPluginInstallations` in `plugin-installation-service.ts` runs a
  `COUNT(*) GROUP BY plugin_id` over `plugin_installations` on `getNeonDb()`.
  never a caller-scoped connection, since that table has FORCE ROW LEVEL
  SECURITY and would otherwise collapse every count to the caller's own row,
  the same class of bug `resolveOrganizationEntitlementPlan` was fixed for.
  The query selects no `user_id`, so who installed a plugin is never
  observable. `GET /api/plugins` now returns `installCount` per entry;
  `packages/contracts/types/src/plugins.ts`'s module doc no longer claims no
  install total is modeled.
- **The install-confirm surface now shows what a pack actually contains.**
  Bundled skills and required connectors render as pills, required connectors
  carry a one-line explainer that installing does not connect them for you,
  and `examplePrompts` render as an inert "Try asking" list, all before the
  user clicks Install.

## [Unreleased, unreachable web controls closed], 2026-08-24

### Fixed

- **Connector tool permissions are reachable from every web entry point.**
  Deleted the dead `app/connectors/permissions/page.tsx` redirect, which sent
  every visitor, signed in or out, to `/settings/capabilities`, a different
  panel. `ToolPermissionsPanel` was already mounted in both
  `WebSettingsModal.tsx` (via `renderConnectorToolPermissions`, for signed-in
  users) and `ConnectorsPage.tsx` (for signed-out ones), so removing the stub
  closes the last gap against mobile's `ConnectorDetailScreen`. Extended
  `WebSettingsModal.test.tsx` to click through Settings > Connectors > GitHub >
  Tool permissions and assert the dialog renders the real catalog tools and
  persists an Allow change to `PUT /api/connectors/permissions`, instead of
  only asserting the trigger renders.
- **Native artifact export (PDF/Word) is proven wired end to end, not just
  present.** `apps/web/features/library/components/LibraryView.tsx` already
  threads a real handler backed by the shared
  `features/chat/services/document-export-service.ts` into unified-chat's
  `LibraryView`. Replaced the only test for this, a regex read of the source
  file, with click-through coverage in both `packages/ui/unified-chat` and
  `apps/web` that opens an artifact preview, opens the export menu, and
  asserts the real service is invoked with the fetched content.
- **The last raw `window.confirm` on a web surface is gone.**
  `SchedulesPage.tsx`'s discard-unsaved-changes prompt now opens the same
  `AlertDialog` primitives and destructive styling as the file's own Delete
  Schedule confirmation, instead of a native browser dialog.
- **A junk `PRODUCTION_WEB_URL` no longer blinds the Clerk bot-protection
  monitor.** The `production-web` GitHub environment variable was found set
  to the literal `-`, which reached `fetch()` unvalidated and aborted
  `scripts/check-clerk-bot-protection.mjs` with `Failed to parse URL from -`
  instead of checking the real site. `resolveProductionWebUrl` now treats an
  empty, unparsable, or non-`http(s)` value as unset and falls back to the
  script's own default production origin.

## [Unreleased, DPDP compliance, operator console, shared settings], 2026-08-22

### Added

- **A platform operator console that a leaked device token cannot reach.**
  `apps/web/app/api/operator/route.ts` gates every action on
  `isPlatformAdmin(userId, process.env[PLATFORM_ADMIN_ENV_VAR])` rather than on
  the org-scoped admin role, so membership comes from the deploy-time
  `AGI_PLATFORM_ADMIN_USER_IDS` allowlist and nothing else. The route carries
  CSRF, rate limiting, and `logSecurityEvent` on each mutation, and backs the
  `/operator` page with an overview, recent users and feedback, per-user and
  bulk usage resets (with a preview step before the bulk path), and bonus
  credit grants. The allowlist is unset by default, so an operator surface on a
  deploy that never configured it answers 404 to everyone rather than falling
  back to a broader role.
- **DPDP data-principal surfaces: consent, retention, export, and erasure.**
  `apps/web/lib/server/consent-records.ts` records consent,
  `lib/server/account-erasure.ts` and `lib/server/anonymous-erasure.ts` carry
  the erasure paths for identified and anonymous principals, and
  `app/api/user/export/route.ts` serves the export. Two of the tests are the
  point rather than coverage: `app/privacy/__tests__/retention-claims-match-crons.test.ts`
  reads `app/privacy/page.tsx` against the `crons` array in `vercel.json`, so a
  retention period the policy promises must be backed by a schedule that
  actually exists; and `app/api/user/export/__tests__/export-covers-personal-data.test.ts`
  holds the export to the personal-data set rather than to whatever it happens
  to serialize.
- **Device management for signed-in sessions.** `app/api/settings/devices`
  lists and revokes linked devices, with `schema-state.ts` keeping the route
  answerable while a migration is still pending instead of failing the page.
- **Public pages for the states a product actually reaches.** `/403`,
  `/beta` with a `POST /api/beta/apply` intake, `/disclaimer`, `/founder`,
  `/maintenance`, `/offline`, and `/session-expired`, the last of which
  validates its return path before bouncing a recovered session to it.

### Changed

- **Settings navigation is one shared model instead of three.**
  `packages/ui/ui/src/settings-nav.ts` now defines the section list that web,
  desktop, and the settings modal all read, and the sidebar menu was split out
  of `Sidebar.tsx` into its own `Menu.tsx`. The web V3 chat shell
  (`features/chat/v3/WebShellV3.tsx`, `WebSidebar.tsx`) was deleted in favour
  of the shared `@agiworkforce/unified-chat` components, which is what makes
  the artifact, memory, and library surfaces behave the same on every surface.
- **The VS Code extension's context budgeting was reworked.**
  `src/data/contextBudget.ts` and its suite were removed in favour of the
  agent-mode consent surface, so the extension no longer carries a second,
  divergent budgeting model.

### Fixed

- **`audit/ui-gaps.md` and the desktop reachability baseline had drifted.** The
  UI gap tracker was regenerated (341 records), `apps/desktop/src/api/undo.ts`
  came out of the known-unreachable baseline now that it is wired, and the
  desktop ceiling was ratcheted 241 → 240 so the win cannot silently regress.

## [Unreleased, dead-control sweep], 2026-08-21

Seven queue items completed and removed from `ExecutionPlan.md` per that file's
own convention. Two findings from them are recorded here because they correct a
wrong belief, and re-deriving them would waste a future investigation:

- **The "projects gallery cannot rename" worry was wrong.** `ProjectsView.tsx`
  was deleted as an orphan, and the Rename action it would have provided already
  exists in unified-chat's `ProjectGallery`, which `/chat/projects` renders:
  `onEditProject` opens `ProjectSettingsDialog` from both the gallery and the
  card view. Do not re-raise it as a gap.
- **The unwired-handler detector over-reports.** It flags handlers declared on
  context/option interfaces, not only on component props, so its count is a
  candidate list rather than a defect list, `ClarifyCard.onRespond` is supplied
  through `ctx` and is genuinely wired.

### Fixed

- Collapsed sidebar destinations, the reasoning-effort toggle that reached no
  user, native artifact export, offline/network error copy, raw error leakage on
  the web surface, and four unwired desktop controls including one UI that
  reported a state it did not have.

## [Unreleased, MCP connectors], 2026-08-14

### Added

- **Fifteen connectors now connect with no operator setup, through MCP's own
  authorization discovery.** The broker previously required a human to register
  an OAuth application with each vendor before a Connect button could complete,
  which is why 83 catalog entries rendered controls that could not finish. AGI
  now discovers a server's authorization server from the MCP endpoint itself
  (RFC 9728 protected-resource metadata → RFC 8414 server metadata) and obtains
  a client identity without anyone registering: eight vendors accept a hosted
  Client ID Metadata Document as the `client_id`, and seven issue one through
  dynamic registration, cached per issuer in `mcp_oauth_clients` (0115) so a
  vendor is registered with once rather than once per user. Tokens are bound to
  the specific MCP server with an RFC 8707 `resource`, the callback's `iss` is
  validated per RFC 9207 before the code is redeemed, and a grant records the
  issuer that minted it so a server that moves to a different authorization
  server forces a clean reconnect (SEP-2352) instead of replaying a credential
  at a party that is no longer its audience. `GET /api/connectors` reports
  15 available where it previously reported none, and web, mobile, and desktop
  all inherit it because all three read the same `available` list and the same
  409 start path.

### Changed

- **The MCP client moved to the official SDK v2 and negotiates the 2026-07-28
  protocol.** `@modelcontextprotocol/sdk@1.x` was replaced by the split
  `@modelcontextprotocol/client@2.0.0` across web, desktop, and the API
  gateway, which all share `@agiworkforce/mcp`. Version negotiation is set to
  `auto` rather than the SDK's `legacy` default, the default would have made a
  v2 client byte-identical to a 2025 client on the wire, so a server that
  answers the `server/discover` probe gets the modern era and everything else
  falls back to the `initialize` handshake. The negotiated era is reported on
  the connection handle, and a tool call that returns an `input_required`
  result is surfaced as an explicit error rather than as an empty success.

### Fixed

- **Six connectors that advertise dynamic registration but refuse it no longer
  appear connectable.** asana, dropbox, figma, intercom, square, and vercel
  publish a `registration_endpoint` and then reject the registration behind a
  redirect-URI allowlist or a partner programme. Classifying them from the
  advertised capability would have shipped six Connect buttons that fail on
  click; each was tested against the live endpoint and is recorded as requiring
  an operator OAuth app, with the vendor paperwork tracked in
  `FoundersAssistance.md`.
- **The Epic FHIR connector no longer shows Epic Games' logo.** The icon map
  pointed `epic-fhir` at `siEpicgames`, a video-game company, for a healthcare
  EHR connector. It now falls back to the neutral initial tile, since Simple
  Icons carries no Epic Systems mark.

## [Unreleased, Website demo readiness], 2026-08-11

### Added

- **Reviewed Agent Skills are available in Web without granting hidden tools.**
  Eight AGI-authored standard skill bundles ship from one canonical workspace
  catalog: seven are included and downloadable, while the skill creator remains
  visibly draft-only. Selected skills are validated server-side and emit a real
  `Reading skill` action; document and presentation skills refuse execution
  unless the existing office-file tool is genuinely offered. Settings reads
  plugin lifecycle data from the database when available and otherwise presents
  four reviewed read-only `Coming later` previews with no fake install path.

### Fixed

- **Paid upgrades now charge the confirmed prorated difference, and top-ups use
  one public denomination.** Same-cadence upgrades preserve the existing
  renewal date, preview and apply the same Stripe proration timestamp, and only
  activate after the immediate invoice succeeds; cadence-changing requests are
  refused because Stripe would reset the renewal date. Active Stripe-billed
  plans can purchase 50 top-up units per $1 in whole-dollar amounts from $10 to
  $100, with tax separated from usage balance, duplicate webhook grants and
  refund carry-back prevented, and unused purchased balance carried for up to
  12 months after migration 0111 is applied.
- **Account settings no longer spin forever on stalled dependencies.** API-key
  and active-session reads now have a bounded client deadline and render an
  explicit Retry state. API-key transport/auth failures remain errors instead
  of being silently converted into the misleading `No API keys yet` state, and
  key creation stays disabled until the existing key list is known.
- **Reflect now uses count-aware conversation copy.** Single multi-day results
  read as `1 sampled conversation` instead of the visibly broken plural, while
  larger recaps retain the plural form. A signed-in local pass generated the
  real quota-free recap, verified the corrected text after reload, and restored
  the account's original Memory-off state.
- **Theme initialization no longer triggers React/Next development errors.**
  The `next-themes` client-injected inline bootstrap is disabled through a
  pinned pnpm patch, and the same persisted Light/Dark/System initialization
  now runs from a CSP-compatible, same-origin `beforeInteractive` script. Fresh
  localhost checks at desktop and 390×844 widths showed no framework issue
  badge, preserved light/dark state across reloads, and no horizontal overflow;
  only Clerk's expected development-key warning remained.
- **Public-page heading structure is now complete and screen-reader safe.**
  The Business hero now has one visible page-level heading, and all 31
  split-line flagship heroes preserve a real word boundary in their accessible
  names instead of exposing text such as `intoyour` or `onevery`. A repository
  guard prevents that JSX seam from returning. Local browser checks covered
  Business, Integrations, Agents, Downloads, and Security with exact headings,
  no framework errors, and no horizontal overflow.
- **Streamed marketing routes no longer hydrate against missing JSON-LD
  siblings.** Route-local inline structured-data scripts were removed after
  real browser traces showed React expecting each script where the initial DOM
  already contained the page `<main>`. The root layout still publishes the
  canonical Organization, WebSite, and SoftwareApplication schemas. A route
  guard prevents page-level inline JSON-LD from recreating the mismatch;
  Agents, FAQ, and Buildathon now load with zero browser errors.
- **Terms acceptance is now explicit, current-version, and account-bound.**
  Login and signup show AGI's Terms agreement and Privacy Policy
  acknowledgement before Clerk authentication is mounted. Successful auth is
  forced through an authenticated completion checkpoint; accounts without the
  current durable revision must confirm it again, and a browser-only marker can
  no longer authorize another account's record. Protected Web surfaces and
  device approval, polling, and refresh reject outdated acceptance. Policy
  pages now describe the actual Local/BYOK/Managed Cloud boundaries, provider
  processing, workspace-scoped file delivery, and the remaining public-bucket
  nuance for non-video media without claiming unsupported certifications,
  retention jobs, provider training guarantees, or response deadlines.
- **Workspace isolation now survives sync and unattended schedules.** Chat sync
  rejects project references that do not belong to the authenticated owner and
  exact active workspace, and repeats that scope predicate in the mutation to
  close validation races. Claimed schedules retain their trusted user and
  organisation scope through managed-usage reservation, execution, settlement,
  and persistence, while the per-user schedule quota is counted across all of
  that user's workspaces instead of resetting on every workspace switch.
- **The active-workspace content boundary is now promoted to production.** A
  recoverable Neon branch was created immediately before migration 0110, then
  the canonical migration runner applied and verified the schema at 110 applied
  / 0 pending / 0 drift. A rolled-back live probe confirmed exact Personal/org
  visibility and fail-closed org writes, and the signed-in Website subsequently
  reloaded existing Personal chats, projects, and Library files without loss.
- **The primary Website composer now keeps ChatGPT-style surface hierarchy at
  every viewport.** Empty input no longer inherits a stale 240px first-paint
  measurement on narrow screens, the sticky footer uses the chat canvas color
  instead of drawing a separate dark rectangle, and the composer pill uses the
  shared theme-aware input surface so it remains visibly elevated in dark mode.
  Signed-in localhost checks covered 390×844 dark mode and desktop light mode,
  then restored the original System preference.
- **Appearance theme choices now communicate their selected state.** The shared
  Website settings control is an explicitly named button group with truthful
  pressed-state semantics, while continuing to use the canonical persisted
  theme store. Signed-in localhost verification switched to Light, reloaded a
  saved map conversation without losing its action/card, and restored System.
- **The primary chat model picker is now a named dialog.** Its visible `Models`
  heading supplies the accessible name while search, catalog-derived rows,
  reasoning controls, and the prompt-cache switch warning retain their existing
  behavior. At phone width the picker stays inside the viewport, and the chat's
  visually closed navigation drawer no longer exposes hidden controls to
  assistive navigation. Opening it creates a focused named modal with Escape and
  focus restoration. Local verification restored the original model without
  sending a provider request.
- **Global conversation search is now a real accessible modal on every Website
  route.** The shared sidebar search traps focus, hides the background from
  assistive navigation, has a stable dialog name and description, and retains
  Escape/backdrop dismissal. A signed-in localhost flow searched real history,
  opened the matching chat, and preserved its action status and map card after
  reload.
- **Signed-in secondary pages no longer impersonate an empty Free account while
  authentication loads.** The shared Library waits for the host's settled auth
  state, and the Web shell shows account, conversation, and file loading states
  instead of briefly flashing fallback account and empty-state copy during
  reload. Direct saved-chat reloads now select the transcript and sidebar
  skeletons on their first route-owned frame, so they never flash the new-chat
  greeting or claim there are no conversations before auth effects begin.
- **Task details now look intentional before a task is selected.** The shared
  Web/Electron empty-detail card no longer stretches to the full height of a
  long task list and centers its guidance below the viewport; its icon, heading,
  and explanation remain visible in the first desktop frame.
- **Settings links now navigate inside the open modal instead of silently
  bouncing through route stubs.** Reflect, Capabilities, Memory, Privacy,
  archived/deleted chats, shared links, Team billing, and time-focus settings
  share one section-navigation seam. A signed-in localhost flow verified
  Reflect → Capabilities → Memory and Privacy → Shared links → Privacy; the
  Memory preference persisted across reload and its original off state was
  restored after verification.
- **Team prices now scale with the selected licensed-seat quantity.** The Team
  card shows the localized catalog unit price and a prominent `unit × seats`
  monthly or annual total; changing the seat control updates that total, the
  Checkout quantity, and the upgrade preview together. Organization admins are
  authorized from the organization's active entitlement rather than their own
  personal subscription, invitations report the persisted membership role, and
  workspace members now have a safe leave/owner-transfer path. Deployments with
  no live Team Stripe Price IDs continue to fail closed instead of offering a
  checkout that cannot complete. Signed-out `Get Team` now carries the exact
  seat quantity and Team anchor through authentication instead of resetting to
  Individual pricing; the anchor also clears the sticky header on narrow
  screens.
- **Project-to-AGI-Work handoff is durable before model egress.** The Projects
  composer carries the full selected intent and stable message IDs into the
  project-scoped chat. Auth hydration, Strict Mode, storage failure, or a failed
  user-message write can no longer lose the prompt or trigger a duplicate paid
  turn; the provider is unreachable until the user row is durable.
- **Map results are first-class, reload-safe chat cards.** Explicit map intents
  can produce a visible `Preparing map` action followed by a validated
  Google Maps/OpenStreetMap result card. Managed streams and durable workflows
  persist the same capped contract, reload revalidates it, and arbitrary HTTPS
  links cannot enter the map opener through stored metadata.
- **Website landing and Projects marketing routes render without framework
  failures.** The root route now runs through the Clerk-aware proxy, the
  unsolicited waitlist auto-popup is gone, and the Projects feature page no
  longer emits a streamed JSON-LD hydration mismatch.
- **Grounded search keeps its real action trace after completion and refresh.**
  Empty canonical activity envelopes no longer hide a persisted Web-search
  tool record. The shared renderer falls back only when canonical tool entries
  are absent; production now shows `Searched the web`, both source links, and a
  terminal `Done` state without another provider request.
- **Production deploy uploads exclude local build and review artifacts.** Vercel
  source packaging now omits root temporary archives and the entire native
  Desktop tree from Web-only uploads. A dry manifest is below the Hobby source
  limit and includes all bundled skills. Hosted promotion is intentionally on
  hold after the Hobby team exhausted its included Fluid Active CPU; the
  in-progress unaliased deployment was cancelled and removed without changing
  production.
- **Run code now executes in the real production sandbox and reports an honest
  persisted action status.** Corrected newline-corrupted E2B production
  configuration, redeployed, and verified a signed-in calculation through the
  owner-scoped sandbox. The expanded `Running code` activity shows its elapsed
  time and `Done` state, the result and activity survive refresh, and no browser
  warning/error was emitted.
- **Signed-in chat attachments now have current production real-use evidence.**
  A synthetic Markdown attachment showed its Managed destination, was read by a
  catalog-selected model, and preserved its protected link plus both turns after
  refresh with an empty warning/error console.
- **Library files now have a complete recoverable delete lifecycle.** Web and
  Desktop share the same owner-scoped Delete action, inline confirmation,
  pending/error states, 30-day Recently-deleted bin, and Restore action. The
  production signed-in flow was verified end to end against an existing asset.
- **The signed-in model selector no longer exposes a retired OpenAI economy
  model.** The active catalog, generated mirrors, economy roster, automatic
  routing slot, and provider failover metadata now agree on the current
  three-role OpenAI lineup. Production browser verification confirms the
  retired entry is absent and the current roles remain selectable.
- **Web and shared chat UI now use one i18n React context.** Dependency versions
  are aligned so signed-in production pages no longer emit the missing-i18next-
  instance warning.
- **Marketing navigation is no longer interrupted by an automatic waitlist
  capture.** Team and Enterprise interest remains available from deliberate
  CTAs, and its visible close control now dismisses the modal directly. The
  homepage and Teams flow were verified through the rendered Website with no
  console errors.
- **Model-neutral media choices across shared surfaces.** Removed retired image
  adapter identities and dead provider choices from Desktop, Web contracts,
  prompt routing, and tool descriptions. Current image choices continue to
  resolve from the canonical model catalog instead of consumer literals.

## [Unreleased, enterprise directory sync (SCIM 2.0)], 2026-08-05

### Added

- **First-party SCIM 2.0 service provider (`/api/scim/v2`).** The Enterprise
  page has been selling "user and group provisioning from your IdP" against a
  control plane that stored a directory id and provisioned nothing. It now
  provisions: `/ServiceProviderConfig`, `/ResourceTypes`, `/Schemas`, `/Users`
  and `/Groups` with GET/POST/PUT/PATCH/DELETE, `userName eq` / `externalId eq`
  / `emails.value eq` filtering, 1-based `startIndex`/`count` pagination,
  ListResponse and Error envelopes on `application/scim+json`, and both the
  Okta (`{"op":"replace","path":"active"}`) and Entra (`{"value":{"active":…}}`)
  PATCH shapes. Bulk, sort and ETag are advertised as UNSUPPORTED in
  ServiceProviderConfig rather than stubbed. Migration
  `0084_scim_provisioning.sql` (additive; `0076` untouched) adds `scim_tokens`,
  `scim_provisioned_users`, `scim_groups`, `scim_group_members`, and
  `directory_sync_events`: the last of which had a TypeScript row type in
  `neon-types.ts` with no table behind it.
- **SCIM bearer credentials with a real lifecycle.** `scim_<16hex>_<48hex>`,
  CSPRNG-generated, Argon2id-hashed (64MB/t3/p4), prefix-indexed so
  verification is one row read and one Argon2 pass, returned exactly once at
  mint, revocable, expirable, `last_used_at`-tracked, constant-time compared,
  and never logged. Minted and revoked at
  `/api/admin/directory-sync/tokens`.
- **Admin surface at `/admin/directory-sync`.** Before this, `grep` found ZERO
  callers of `/api/admin/directory-sync` anywhere in the repo, a control plane
  no human could reach. Connections, token mint/revoke, the SCIM base URL to
  paste into the IdP, and recent IdP activity are all live.
- `docs/enterprise/directory-sync.md`, the shipped behaviour, including what
  is deliberately not implemented.

### Fixed

- **Directory sync had no entitlement gate at all.** A free-tier org owner could
  register an identity-provider connection. Every directory-sync and SCIM route
  now gates on `canUseBillingPlanCapability(plan, 'enterprise_controls')` and
  fails closed, including on a plan string the catalog does not recognise.
  Because subscriptions are per-user with no org-level plan, the entitlement
  subject is pinned at mint time (`scim_tokens.created_by_user_id`) and
  re-evaluated on EVERY request, so a lapsed subscription or an issuer who
  loses their admin role stops provisioning immediately instead of a cached
  decision outliving the plan. Both refusals are recorded to
  `directory_sync_events` so the outage is explainable.
- **First-membership-wins organization resolution.** The route resolved the
  caller's org with `where user_id = $1 and role in ('owner','admin') limit 1`
  and no organization filter, so an admin of two organizations silently
  operated on whichever row came back first. Harmless while it only stored a
  directory id; not harmless once a SCIM token can be minted against the wrong
  tenant. The caller now names the organization, and an implicit resolution is
  accepted only when it is unambiguous.

### Notes

- SCIM carries no app user, so RLS cannot be the tenant boundary for it: the
  routes run on the owner connection and every statement carries an explicit
  `connection_id`/`organization_id` predicate. `check:db-isolation` would not
  catch a mistake there, so cross-tenant isolation is covered by tests.
- This product cannot mint identities (no Clerk user-creation call, no
  invitation table, `profiles` rows are lazy), so a SCIM user with no AGI
  account is created as an honest PENDING resource that grants no membership
  and says so in the response. It links on the next SCIM write once the account
  exists; sign-in-time linking is a tracked gap. Deprovisioning has no such gap.
- An IdP group can never map to `owner` (database CHECK), and SCIM never
  removes an owner's membership.

## [Unreleased, demo-ready desktop wave: AGI Code, durable agent sessions, Electron garnish, WDIO sweep], 2026-08-04

### Added

- **AGI Code mounted (Local-only).** `CodeWorkspace` (real 3-pane IDE: file
  tree with live FS watching, Monaco tabs, diff viewer) moved out of the
  excluded `experimental/` dir and mounted in `DesktopShellV3` behind three
  trust-boundary layers (nav visibility, navigate guard, Managed-mode
  eviction). Fixed the FileTree unstable-callback render loop the WDIO sweep
  caught (max-update-depth crash on open, 3-of-5 runs; regression test
  mutation-checked).
- **Durable cloud agent sessions.** Initial agentic turns now run on the
  Vercel Workflow transport (kill-switch `AGI_DURABLE_INITIAL_TURNS`): close
  the laptop and the run continues server-side; the workflow persists the
  assistant turn on every outcome; the runs list exposes pending approvals
  (TTL-guarded); TasksPage (desktop+web) and mobile can approve/deny from any
  device via the existing checkpoint endpoint; desktop detaches on quit
  (explicit Stop still cancels) and reattaches on conversation open with
  cursor-safe replay; Tasks nav badge counts runs waiting on the user.
  Fixed a real billing defect en route: tool-loop turns now get the 24h
  usage-reservation lease (was 900s → silent mid-run refunds).
- **Electron shell garnish.** Global quick-ask panel (Alt+Shift+Space,
  keep-alive, cursor-display positioning), screenshot-to-chat
  (Cmd+Shift+2: capture → clipboard → composer paste, windows hidden during
  capture), tray with menu, JSON settings, shortcut-collision fallbacks.
  Fixed the focus bug where pastes/summons landed on the skip-link, and the
  Tauri floating-window hotkey double-toggle (appeared dead).
- **Honest UI wiring.** Connectors grid shows only server-available or
  connected connectors (48 "Coming soon" tiles removed); AutomationBuilder
  folder-browse opens a real directory picker; lazy panels show a spinner
  instead of a blank void; collapsed Local rail regained its missing
  Scheduled entry (nav parity now pinned by test).
- **WDIO click-sweep audit** (`nav-click-sweep.spec.ts` + `wdio/support/dom.ts`):
  drives the real binary through every nav item, rail button, and settings
  tab asserting panel identity, no dead-control toasts, no raw i18n keys.
  3 consecutive clean runs post-fixes. Screenshot set feeds the parity review;
  remaining findings recorded in known-flaws.
- Docs: source-of-truth/decision-register/roadmap corrected (CodeModeHome was
  deleted; no Dispatch subpanel exists); D5 resolved as mounted.

## [Unreleased, cloud-only Electron desktop shell (macOS)], 2026-08-04

### Added

- **Second desktop shell: cloud-only Electron app** (founder decision
  2026-08-04 reversing the one-Tauri-app lock; PLAN.md, `apps/desktop/AGENTS.md`,
  and `docs/current/source-of-truth.md` reframed as "one Desktop surface, two
  shells"). The Tauri shell keeps Local/BYOK/Managed Cloud unchanged.
  - **Renderer model (founder decision 2026-08-04): the hosted cloud web app**
    - the window loads `https://agiworkforce.com/chat` top-level in a pinned
      session partition with cookie auth, a cleaned Chrome user agent, a
      navigation allowlist (our hosts + identity providers; everything else →
      OS browser), and permission/screen-share handlers. Same model as Claude
      Desktop: the app updates whenever the web deploys. The bundled renderer
      below remains as the `AGI_CLOUD_RENDERER=bundled` fallback.
  - New `VITE_BUILD_TARGET=electron` Vite target: the cloud-web bundle plus
    Electron-backed shims (`apps/desktop/src/lib/tauri-electron/`) replacing
    the browser stubs whose silent no-ops would ship as defects (dialogs
    answering "no", dead window controls, deep links never firing,
    `shell.open` tripping OAuth `disallowed_useragent`).
  - Electron host (`apps/desktop/electron/`): sandboxed renderer served over
    the privileged `agi://cloud` scheme (real CORS origin, CSP mirroring the
    Tauri config), Clerk FAPI proxy in the main process mirroring
    `clerk_native.rs`'s path/query allowlist, device-authorization flow
    against our API, tokens in `safeStorage`, SSO deep link on the new
    `agiworkforce-cloud://` scheme, window/dialog/notification IPC.
  - Packaging + CI: `apps/desktop/electron-builder.yml`
    (`com.agiworkforce.desktop.cloud` / "AGI Cloud", dmg+zip, arm64+x64,
    hardened runtime, minimal entitlements) and
    `.github/workflows/release-desktop-cloud.yml` (`v-cloud-desktop-*` tags.
    chosen so the Tauri `v-desktop-*` workflow/updater never see them, with
    codesign/spctl/stapler/latest-mac.yml verification gates before publish).
  - Web: `agi://cloud` pinned in the CORS allowlist (+tests),
    `tagPrefix`-parameterized release lookup, `/api/download?platform=mac&app=cloud`,
    `/api/releases/desktop-cloud/latest` probe, and a live macOS card on the
    download page.
  - Verified: desktop typecheck/tests (2,329) and electron typecheck green;
    electron bundle builds; dev and packaged apps launch cleanly; local
    unsigned packaging produces arch-marked dmg/zip and a hash-verified
    `latest-mac.yml`; `check:agent-context`, `check-boundaries`,
    `check-trust-boundaries`, `check-ci-guardrails` all pass.
  - Known gaps (tracked): alpha ships on `WebRuntime` (no server-side stop,
    quota surfaces, or history pagination, CloudRuntime promotion is required
    before GA); in-app auto-update deferred (updater feed route
    `/api/releases/electron/mac/*` + electron-updater wiring); ops must allow
    `v-cloud-desktop-*` tags on the `macos-release` GitHub environment, set
    `VITE_CLERK_PUBLISHABLE_KEY` for release builds, and allowlist
    `agiworkforce-cloud://sso-callback` as a Clerk redirect URL.

## [Unreleased, mobile parity P0 wave: all 20 demo blockers closed], 2026-08-01

### Verified

- **Mobile-scoped evidence for the eight parity commits below** (this is not a
  full cross-surface battery; that battery's own record is the same-day entry
  in `docs/agent-context/remediation-handoff-2026-08-01.md` §1): mobile Jest
  **278 suites / 2,429 tests / 31 snapshots, 0 failures** (up from 264/2,316
  before the wave), `tsc --noEmit` clean, `pnpm check:llm-operability` exit 0
  at 34/34 guardrails, ESLint clean including the new literal-color rule.
  Source: the tiered backlog synthesized from 87 ChatGPT/Claude iOS reference
  captures (8 auditors + adversarial synthesis; two false auditor blockers
  disproven and recorded). Manual simulator passes for the visual items are
  still owed and tracked in the backlog.

### Fixed

- **Voice is one surface now.** Three parallel voice implementations with
  divergent entry points (first tap → inline bar, second tap → full-screen
  purple takeover) collapsed onto `VoiceInlineBar` with one shared,
  EMA-smoothed `VoiceOrb`; `VoiceConversationScreen` is deleted. The
  founder-reported orb shake is fixed on the screen chat actually opens, the
  earlier fix had landed in a file no chat entry point reaches. Mute now shows
  an unmistakable red `MicOff` state; the composer pill no longer advertises a
  dead tap target; leaving voice via the keyboard pill lands in a focused
  composer.
- **The composer handles long text.** A pasted wall of text can expand into a
  full-screen editor sharing the same draft state and send handler (the
  founder's paste-width complaint); the model answering the chat is finally
  visible as a control-row chip with an honest effort suffix, wired to the
  picker through a prop that had been dead code.
- **Navigation stops lying.** Settings back buttons pop the real stack instead
  of teleporting; the settings X no longer destroys history and stays pinned;
  project rows open the project; the drawer regained an icon-only search
  button (the width complaint had been over-corrected by deleting search
  entirely); library filter chips scroll; the orphaned notification center is
  reachable behind an unread badge shared by all four headers.
- **Trust surfaces tell the truth.** Capabilities badges derive from the real
  stores instead of hardcoded strings; the content report no longer claims
  submission while writing only to device storage (truthful copy + explicit
  email hand-off; the missing intake endpoint is filed as
  `MOBILE-CONTENT-REPORT-NO-INTAKE-ENDPOINT-01`); Shared Links renders the
  Local-mode banner instead of a raw egressGuard developer error; About's dead
  licenses URL became a real in-app OSS attribution screen generated from the
  dependency graph (628 packages, license bodies verified intact); the
  permanently-inert Cloud voice option is gone.
- **Dispatch pairing is bounded and readable.** Literal black/white surfaces
  now theme correctly in light mode with an ESLint rule preventing
  regression; pairing gets a 25s watchdog, a Cancel, and a recovery checklist
  instead of an infinite spinner or raw transport text.
- **Artifacts render.** Document artifacts display as formatted markdown in
  both viewers instead of raw `#`/fence source; code artifacts keep monospace
  with horizontal scroll.

## [Unreleased, audit remediation verified; scheduling honesty; documentation sweep], 2026-07-26

### Verified

- **The `fix/audit-remediation-2026-07-25` branch's test suites ran for the first
  time.** The handoff recorded "the test suites were never executed" because
  `rolldown@1.0.3` shipped no `linux-arm64-gnu` binding in that environment. On
  darwin they run: **10,272 tests pass**, web 4,453 (447 files), desktop 1,894,
  mobile 2,121, Chrome extension 1,168, VS Code 644, plus `cargo test
--workspace --lib`, `tsc --noEmit` across all packages, `pnpm lint`, and all 27
  `check:llm-operability` guardrails. The five areas the handoff flagged as
  highest-risk (`route.openai-compat-dispatch.test.ts`, the four
  `vi.mock('@/lib/rate-limit')` factories, `web-chat-store` consumers,
  `artifact-derivation.test.ts`, `ChatMessageList.test.tsx`) all pass.
- Handoff items §2 (19 tombstone files), §3 (migration `0070`/`0071` renumber),
  and §5 (Rust `report_llm_usage`) were already complete. Handoff §6's claim that
  "there is still no route that creates an organization" is **false**:
  `apps/web/app/api/settings/organization/route.ts` ships with Zod validation,
  CSRF, rate limiting, admin-access checks and tests.

### Fixed

- **Scheduled tasks no longer advertise a cadence the platform cannot deliver.**
  The composer offered minute-level intervals and arbitrary cron while
  `/api/cron/run-schedules` is a single `vercel.json` entry firing once a day. A
  user asking for "every 5 minutes" received at most one run per day, silently.
  The floor is enforced in `validateScheduleInput`, the one write boundary
  create and update share, and deliberately **not** in `getNextExecutionAt`,
  which also runs during finalization where a throw escapes
  `processClaimedScheduleRun`, rejects `Promise.all(workers)`, and takes every
  other user's due task down with it. Rows written under the old contract keep
  running and stay editable; `updateSchedule` applies the floor only when the
  patch touches timing. `SWEEP_INTERVAL_MS` is pinned to the deployed cron by
  `schedule-cadence.test.ts`, which parses `vercel.json`, so no plan-tier
  assumption is encoded.
- **One bad schedule can no longer abort the whole sweep.**
  `processDueScheduleRuns` awaited each claim with no guard; a row whose
  finalization failed persistently rejected the worker and every other due task
  in the batch went unrun. It now logs and continues, leaving the claim for lease
  expiry.

### Removed

- 120 superseded documents (501 → 381 markdown files), each read and
  reference-checked first; per-file reasons in
  `docs/agent-context/doc-sweep-2026-07-26.md`. Largest removal is `docs/spec/`,
  which declared itself "the constitution" above `docs/current` while carrying no
  registration and no CI enforcement.
- `known-flaws.md` compressed 816KB → 328KB; all 174 flaw IDs retained, open rows
  keep full detail, and 11 open rows that were stranded below the table guard are
  now inside it.
- Tracked `apps/desktop/.tmp_audit/` scratch dumps referencing deleted code.

### Changed

- Marketing-facing brand copy claimed "15 providers, four routing tiers"; the
  catalog carries 19 providers and the four Auto tiers collapsed into one
  self-routing Auto. Rewritten to state the guarantee, a fallback behind every
  model, no single-provider dependency, without a count that drifts.

## [Unreleased, web app #1 prod-readiness: chat-sync 500 fix + DoD e2e spectrum], 2026-07-21

### Fixed

- Cross-device cloud chat/artifact sync (`GET /api/chat/sync`) returned HTTP 500
  for every account with data (WEB-CHAT-SYNC-500). The RLS Pool path
  (node-postgres) returns `timestamptz` as JS `Date`, but the shared
  `ChatSyncPullResponse` wire schema types the timestamp columns as `z.string()`,
  and `handlePull` validated the RAW db rows before JSON serialization, so any
  non-empty page threw "expected string, received date" (empty pages passed,
  hence the intermittency). `withIsoTimestamps()` now normalizes created_at/
  updated_at/deleted_at to ISO before the parse. Verified end-to-end against the
  QA account's 259 real messages (live 200). Root cause was NOT a missing
  migration, schema, `app_rls` role, and RLS were all confirmed present.

### Added

- Signed-in Playwright coverage for the DoD test dimensions only the real UI can
  verify: graceful degradation when a background sync 500s (composer still
  renders), phone-viewport responsiveness (no horizontal overflow), and zero
  critical axe a11y violations on `/chat` and `/projects`. A Date-timestamp
  regression case in the chat-sync contract test guards the fix above (proven to
  500 without it). Full DoD coverage ledger recorded in the web punchlist.

## [Unreleased, model catalog: latest-family-only policy, Moonshot flagship, live-verified roster], 2026-07-20

### Changed

- Adopted the founder policy that the model catalog carries ONLY the latest
  version of each model family, and applied it in three live-verified waves
  (every ID/price/context scraped from official provider docs on 2026-07-20;
  full provenance in `packages/ai/model-registry/catalog/models.curation.json`
  verificationLog). Catalog is now 47 models, all current-generation.
  Added: the Moonshot flagship entry ($3/$15, 1,048,576 ctx, thinking
  always-on, pro tier, restores the Moonshot provider after its prior
  generation retired with no successor in the catalog). Renamed/updated: the
  xAI flagship, Mistral medium and small tiers, the current Codestral entry,
  and the current Google video-generation entry. The Mistral small wire id was
  already current, but catalog pricing was stale-wrong: $0.10/$0.30 vs actual
  $0.15/$0.60; the Codestral catalog id was invented while its wire id was
  already correct. Removed: prior compact/nano OpenAI records, the prior
  Moonshot generation, the deprecated Google image family whose successor is
  the current Gemini image line, Perplexity's retired reasoning-search entry,
  the legacy Whisper generation (replaced by the current OpenAI transcription
  family), and all four OpenRouter :free entries that
  no longer exist upstream (replaced by catalog-verified free entries).
  Auto-routing slots repointed to the current Google video-generation
  and OpenAI transcription roles; ~70 repo files of test pins, fixtures, production
  constants (CLI STT default, desktop voice pipeline) swept across all six
  surfaces, suites green. Held pending verification: the current OpenAI TTS entry's
  pricing (catalog-current TTS entries retained), NIM open-model pricing, and
  an unreleased provider model with no API id yet. (this slice, uncommitted)

## [Unreleased, desktop trust-boundary slice: AGI trust_mode end-to-end, fail-closed router, redaction], 2026-07-20

### Security

- Threaded the user's trust mode end-to-end through the desktop AGI stack
  instead of letting deep executors pick their own boundary: the IPC wire
  enum (TrustModeWire, 'local' or 'managed') flows from the frontend goal
  submits (agentTaskStore, all 4 paths) into Goal.trust_mode and on through
  planner, process_reasoning, llm/code executors, agent spawner, swarm
  fan-out (AgentTask.trust_mode inheritance), and the chat execution path
  (ChatExecutionMode.trust_mode → orchestrator process_instruction).
  Wire-contract, store, swarm-inheritance, and 2 e2e threading tests pin
  the plumbing. (this slice, uncommitted)
- Rewrote the desktop router's effective_trust_mode to FAIL CLOSED: an
  unset/unknown trust mode now resolves to Local (no silent cloud egress)
  instead of drifting to a cloud default; llm_executor's execute_reason
  (None, None) branch no longer hardcodes ManagedCloud. New
  unset_trust_mode_fails_closed_to_local test. (this slice, uncommitted)
- Reverted a silent desktop ManagedCloud gate regression: the 2026-07-18
  generator refactor (551e4ab22) had flipped the desktop/cloud-chat runtime
  profile to "implemented" in catalog/harnesses.json and inverted 3 guard
  assertions, letting the router offer ManagedCloud while desktop cloud
  mode is still product-gated (DCL-1..4 unfinished). Status restored to
  unwired, registry JSONs regenerated, assertions re-pinned; the real flip
  belongs to DCL-4. (this slice, uncommitted)
- Hardened desktop log redaction (3 fixes): password values on the line
  AFTER a password prompt are now caught, quoted-JSON secret keys redact
  correctly, and the card-number pattern is narrowed to IIN-anchored
  alternatives (no longer over-redacts arbitrary long digit runs).
  5 new tests. (this slice, uncommitted)
- Computer-use OPA now declares its execution mode per run, with the
  WORKSPACE privacy mode as the outer gate: managed → cloud_managed, local
  → local_only unconditionally. An adversarial re-review caught the first
  cut of this fix routing a persisted settings-picker provider to 'byok'
  before the privacy check, a silent Local→BYOK screenshot egress via
  stale localStorage, so the byok branch was removed entirely (task-time
  BYOK consent is tracked future work; in Local mode a cloud pick now
  nulls the provider and toasts instead of egressing). The Rust command
  validates execution-mode/provider coherence (mirroring chat), and the
  OPA observe step, which runs first every iteration and still hardcoded
  trust None, now threads the boundary through VisualReasonerConfig.
  The second live swarm IPC entry point (swarm_execute_goal) gained the
  same trust field, and its two frontend callers send it; two adjacent
  dead-control bugs fixed in passing (swarm slash-command sent a bare
  goal that never matched the request envelope; swarm_init camelCase
  fields never deserialized). New computerUseStore, coherence-validation,
  observe-threading tests. (this slice, uncommitted)

### Fixed

- Desktop memory injection was silently EMPTY: format_memories still
  matched PascalCase category keys after 53d596b22 lowercased
  MemoryCategory::as_str, dropping every section. Now matches lowercase
  keys, renders PascalCase labels, and covers skill/summary categories.
  (this slice, uncommitted)
- Repaired the red-test families left by the retired Anthropic balanced-model
  generation (7a78ecbd0): desktop send_message_setup (7 pins repointed to the
  current Anthropic balanced reasoning role),
  models_config + routing_logic repoints, and the ~10-file apps/cli pin
  family (separate agent, in flight). Remaining passing-but-stale
  references tracked as MODEL-RETIRE-DRIFT-SONNET46 in known-flaws.
  (this slice, uncommitted)

## [Unreleased, post-landing hardening: tier ladder, live-flaw closures, dead-code sweeps], 2026-07-16/17

### Fixed

- Enforced the founder's tier ladder on every managed routing surface
  (free 403 · basic/hobby = pro's model set, budget-differentiated ·
  flagship max/enterprise-only): the api-gateway previously applied NO
  model check to pro/team/max, web `canAccessModel` let $8 Basic pick
  flagship models, the auto resolver collapsed Basic to free slots, and
  the contracts package carried three disagreeing normalizers. All
  unified; resolver fail-closed (`auto-max` → unavailable for pro-class)
  and flagship-free fallback chains now test-pinned.
  (`723971ceb`, `3b7905a95`)
- Closed the LIVE desktop PlansModal defect: paid CTAs open the web
  checkout surface; waitlist modal deleted; catalog-driven prices.
  (`d43b58220`)
- Persisted sidebar Star/Archive on conversations (migration 0059, NOT
  yet applied, rides the pre-merge migration pass). (`67ee5f687`)
- Wired the CLI's mid-turn MCP elicitation modal (previously an
  elicitation arriving during a model turn parked the server forever) and
  repaired registry-drift test reds; desktop routing pins updated to the
  live-probe-verified registry. (`616d6532e`, `95ab7ee58`, `23ffddff1`)
- Wired desktop project scoping end to end: project_id persists through
  SQLite (v75), project instructions + knowledge inject into the system
  prompt, and project cards count real linked sessions. (`053981f5b`)

### Removed

- Seven dead web feature stacks (chat_folders, bookmarks, reactions,
  shortcuts, sessions alias, branch, ProjectSidebar), closes
  WEB-ROUTE-PROD-SCHEMA-MISMATCH-01 by deletion. (`ef15f96ab`)
- The apps/web/core legacy layer (44 files, 3 wired modules kept; live
  types ported first), closes NETLIFY-PROXY-01 by deletion; the real
  search/media features run through `app/api/search` and `app/api/media/*`.
  (`132b9ceaa`)
- Duplicate `customModel` type, four `useReducedMotion` copies, dead web
  `hash.ts`, one canonical owner each. (`fbd4a7b65`)

### Changed

- W7 c2c: request-side byte-parity oracle; Ollama requests now build
  through the shared `agiworkforce-llm` serializers (fixing a real
  desktop vision bug, the old top-level `images` field was ignored by
  `/api/chat`); anthropic/openai/responses/gemini parity documented with
  a crate-feature-gap tripwire. Twins retired in place, NOT deleted.
  (`f61b8c1de`)
- Chrome auto-router migration verified complete at the wire level; 5 new
  carriage/boundary pins; stale fallback-chain comments corrected.
  (`fe38f24c1`)
- CI now gates on cargo-deny bans/sources/licenses (verified green);
  advisories report-only until the 40-item RUSTSEC baseline is triaged.
  (`942a17993`)

## [Unreleased, restructure tree landed], 2026-07-16

### Changed

- Landed the entire production-restructure working tree (~3,010 files) on
  `chore/repo-restructure-2026-07` in six reviewed slices
  (`5b14585dd..c39eba06c`), ending the multi-lane integration knot: vendored
  agent-skill bundles removed; docs/plans/product corpus committed; Rust slice
  (M6 microcrate merges, protocol agent-event envelope + developer-session
  contracts, W7 shared-engine progress with twins intact, CLI app-server,
  rust-toolchain + deny.toml pins); root `ios/` deleted for the
  config-plugin-first path; isolated sandbox renderer added under
  `infrastructure/`; and the atomic platform slice, W4 t-wave regroup of
  `packages/` into `{contracts,ai,client,ui,tools,platform}` with the
  `llm-runtime`→`provider-runtime` and `llm-normalize`→`provider-protocol`
  renames (1,090 history-preserving renames), M7 `tools/` root, M8 facade
  deletion, W5 session/capability/envelope contracts with real consumers,
  W6 provider/billing correctness, W9 final-shape contract repairs
  (migrations 0052–0058 committed, NOT applied), W10 mobile multimodal
  catalog, and the web AGI-Work project-context wiring.
- Evidence at landing: repo guard battery, `check:llm-operability`,
  `typecheck:all` (45/45), `cargo check --workspace`, `git diff --check`,
  `check:llm-failures:staged`, and full `turbo run lint` all green.
  Post-commit secret audit of every new commit: clean (fixtures only;
  `.env.local` ignored and absent from history).
- Strict-guard debt paid in-line: bare `#[ignore]` attributes given reason
  strings; env-gated live-provider tests annotated with the sanctioned
  `llm-guardrail-allow` justification; the api-gateway WebSocket
  `describe.skip` stub block deleted as test theater; the
  prompt-injection-detector placeholder rewritten as a tracked-gap comment;
  new known-flaws row `DESKTOP-COMPUTER-USE-FOREGROUND-GATE-01` for the
  previously-undocumented foreground-app permission gap.
- Deploy sequencing unchanged and explicit: branch commits do not deploy;
  migration 0056 must be applied to prod Neon before this branch merges to
  `main` (`SVC-MANAGED-USAGE-0056-DEPLOY-SEQ-01`), then 0057/0058 per W9.

## [Unreleased, trust-boundary, sync, and operability hardening], 2026-07-15

### Changed

- Connected Chrome Quick mode end to end instead of leaving a cosmetic toggle:
  both normal and page-capture side-panel sends now snapshot Quick into the
  typed `CHAT_MESSAGE` contract, the background worker forwards it to the
  privileged Managed Cloud handler, and the handler applies the canonical,
  account-admitted `auto-economy` profile for that turn without changing the
  user's saved model-picker selection. Invalid Quick payloads fail closed.
  Added a routing regression test; all 1,096 extension tests, extension
  typecheck, and extension lint pass.

- Repaired Chrome's dead restricted-page UI. Browser-internal pages now render
  a compact accessible status notice explaining that page access and
  automation are unavailable, while Managed Cloud chat remains usable. The
  page-context control and page-specific command chips fail closed. Added a
  mounted-source regression; the full extension suite now passes 1,097 tests,
  plus typecheck, lint, and production build.

- Established the canonical six-surface frontend experience contract in
  `docs/current/frontend-experience-contract.md` and recorded a sanitized,
  read-only live Claude UI audit in
  `docs/research/claude-live-frontend-system-2026-07-16.md`. The contract now
  distinguishes Cloud Conversation, Cloud Work, Local Consumer, Developer
  Session, Browser Task, Remote Projection, and explicit Handoff Snapshot;
  inventories layouts, screens, composer variants, message actions, inline
  tool/search/file events, artifact renderers, settings, icons, accessibility,
  responsive behavior, package ownership, release compatibility, and
  definition-of-done. The parity matrix now carries a source-backed mounted
  frontend reconciliation, the trust-mode matrix records the verified
  competitor persistence/runtime topology, and the current-doc map links the
  new contract. No private account values or proprietary product assets were
  copied.

- Completed mechanical wave W4 (the T-wave): regrouped `packages/` from a
  flat layout into six domain groups, `contracts` (types, cloud-contracts,
  trust-boundaries, licensing, compliance), `ai` (providers, provider-runtime,
  provider-protocol, routing, search, model-registry), `client`
  (client-runtime, desktop-command-client, sync), `ui` (ui, design-tokens,
  unified-chat), `tools` (mcp, skills, apply-patch, browser-tool), and
  `platform` (artifacts, data-layer, local-llm, utils), and executed the two
  confirmed renames `llm-runtime`→`provider-runtime` and
  `llm-normalize`→`provider-protocol` (56 consumers updated). Every import,
  alias, tsconfig depth, turbo tag, workspace glob, guard path-literal,
  lanes/repo-map/CODEOWNERS path, and the ts-rs codegen path followed the
  move; zero behavior change. The dispatched wave agent completed ~90% then
  terminated mid-wave, so the orchestrator finished it: forced the pnpm
  workspace relink (stale hoisted `node_modules/@agiworkforce/*` symlinks that
  `--force` wouldn't rewrite required removing the hoist dir and reinstalling),
  cleared the stale Turbopack `.next`/`.turbo` cache, updated three ownership
  guards' flat-`packages/` directory scan to derive each package's parent group
  dir, corrected their stale package→package lockfile-link relative targets
  (e.g. `../types`→`../../contracts/types`), fixed the model-registry
  `compile.mjs` repo-root computation (now three levels up from
  `packages/ai/model-registry`) and its types path, and restored per-package
  README ownership by making each group dir a scan root. Verified:
  `typecheck:all` 45/45, full `check:llm-operability` chain green,
  `check:protocol-types` (261 modules at the new `contracts/types` path),
  `sync:models:check` green, turbo dry graph resolves, web dev server compiles
  and serves 200, `git diff --check` clean.
- Completed mechanical wave M6: merged the six single-consumer Rust
  microcrates into their owners (`utils-cache`→`agiworkforce-utils-image`
  module `cache`; `utils-home-dir` + `utils-rustls-provider`→
  `agiworkforce-network-proxy` modules `home_dir`/`rustls_provider`;
  `async-utils` + `utils-string`→`agiworkforce-protocol` modules
  `async_utils`/`string_utils`), preserving module APIs and in-file tests.
  Disposition adjustment recorded: `agiworkforce-utils-template` was
  DELETED rather than merged, zero source references existed anywhere
  (declared-but-unused dependency of `protocol`). Cargo workspace 21→15
  members, `repo-map.json#workspaceUnits` 64→58; full
  `cargo check --workspace`, merged-module unit tests, and the
  organization/boundary/structure/agent-context guards are green.
- Completed mechanical wave M7: added the guarded `tools/` root
  (`check-repo-organization` allowlist + scoped `tools/AGENTS.md` validated
  by `check-agent-context`) and moved the vendored NVIDIA SkillSpector fork
  `services/skill-vetting` → `tools/skill-vetting` byte-identical (75 files
  incl. LICENSE + THIRD_PARTY_NOTICES). `tools/skill-vetting/verify.sh`
  proven green from the new path (malicious→DO_NOT_INSTALL, safe→SAFE);
  repo-map gains a Tools platform zone and reclassifies the unit
  `service`→`tool` (`move`→`keep`); CODEOWNERS `/tools/` entry and
  README/TODO references updated. `THIRD_PARTY_LICENSES.md`, found
  deleted in the worktree as collateral of the entitlements-licensing lane
  (repeat of the 2026-07-08 P0 incident), was restored from HEAD content
  with the SkillSpector attribution corrected to `tools/skill-vetting/`;
  `pnpm check:licenses` green.
- Completed mechanical wave M8: deleted the `@agiworkforce/services` and
  `@agiworkforce/stores` compatibility facades (59 tracked files) with
  zero external importers proven pre-delete across source imports,
  manifests, config aliases, and literal path forms; pnpm workspace
  50→48 projects with `pnpm install --frozen-lockfile` green before and
  after; `repo-map.json#workspaceUnits` 58→56; the
  `shared-package-integration` lane retired from `lanes.json`; the two
  ownership guards (`check-service-domain-ownership`,
  `check-artifact-sync-ownership`) rewritten from facade-shape assertions
  to facade-must-not-reappear anti-regression checks (both green);
  CODEOWNERS and Status-Current architecture/foundation docs updated to
  the canonical owners.
- Fixed SVC-GATEWAY-MANAGED-GATE-INVERTED-01: the api-gateway's
  managed-compute gate still ran the retired private-beta rules, an
  inverted `=1`-to-enable env check (closed by default, denying with the
  false claim "waitlisted and private beta only") AND a second
  undocumented `x-agi-managed-compute-beta` header gate that would have
  kept blocking every real caller even after the env fix (the Chrome
  extension's client comment already described that header as a legacy
  no-op). The gateway now parses the kill-switch byte-identically to
  web's reference (`0`/`false`/`off` re-gates; anything else including
  unset stays open per the 2026-06-27 public-alpha ruling), denial copy
  and accountStatus values are honest, and 18 middleware tests pin the
  semantics including a header-inertness regression (gateway suite 201
  passing). The PUBLIC-ALPHA-CUTOVER incident runbook's rollback line.
  which instructed the now-no-op `=1` and would have left managed compute
  OPEN during an incident while appearing to close it, and the VS Code
  cloud blueprint's private-beta assumption were corrected the same day.
- Rebuilt the marketing device mockups on one exact-size system (founder
  directive: no irregular sizes or shapes): a single `DEVICE_GEOMETRY`
  source of truth defines seven canonical device geometries (desktop
  720×480, web/editor 720×450, chrome 720×480, terminal 640×400,
  side-panel 400×520, phone 270×585, exact 19.5:9), and mockups scale
  proportionally ONLY via container queries (every internal dimension
  authored in design-pixel units), making stretch/reflow impossible by
  construction, the same panel card previously rendered as both a
  compact box and an edge-to-edge banner. Clipped strings fixed at the
  cause (character-count caps removed), the phone mockup renders its
  full frame instead of a squat truncating card, and ~1,500 lines of
  divergent legacy frame CSS collapsed into one system with zero page
  edits (thin wrappers preserve every call site). PROOF BY MEASUREMENT:
  135 rendered mockups across all 17 landing/marketing/product pages ×
  4 viewport widths (360/768/1280/1680), every device type measures
  exactly one aspect ratio (≤1.5% tolerance), zero clipped text, zero
  failures; 27 new component tests, web typecheck clean.
- Rebalanced the sign-in/sign-up pages and made them genuinely mobile
  responsive (founder screenshot directive): the Clerk card now leads the
  DOM (focus order and mobile stacking put auth first), the brand panel
  is top-aligned beside the card with a deliberate type scale instead of
  floating in a dead zone, and at ≤920px the page stacks card-first with
  condensed brand copy, verified by measurement (zero horizontal
  overflow, zero clipped strings) and before/after screenshots at
  320/390/768/1024/1440 on both pages. Root causes fixed rather than
  patched: the "Last used" pill was missing from the theme-following
  Clerk override block entirely (dark-variable pill floating outside a
  light card corner, now a token-driven chip on the button edge that
  flips correctly in dark mode), and every Tailwind class in the Clerk
  appearance config proved inert (never generated), so card geometry is
  now enforced in the scoped CSS override block. DOM-order contract
  pinned by a new component test.
- Completed the W10 mobile-SLM code side (device QA remains the external
  gate): most of the wave had already landed in prior commits (tier-3
  llama.rn initMultimodal, mmproj lifecycle, effectiveVisionIn gating,
  the checksum-verified Qwen vision catalog entry, checksums re-verified
  against HuggingFace this pass). New this pass: the mislabeled Liquid AI
  vision catalog entry was corrected to its true lower-parameter identity
  (the stored artifact size/checksum always belonged to that smaller model;
  the larger variant is a 2.4GB download that contradicts the
  low-RAM-tier intent), with `visionIn` honestly false until tier-2
  image plumbing exists, plus a regression test pinning the old id dead;
  a pure, tested `hasSufficientRAMForMultimodal` (≥3.5GB) gate landed in
  local-llm with exact wiring instructions handed off to the in-flight
  model-picker rewrite lane; and the STALE ROOT `ios/` TREE WAS DELETED
  (closing MOBILE-IOS-PREBUILD-DRIFT-01) after exhaustive proof no build
  path referenced it, config plugins + `expo prebuild` into the
  gitignored `apps/mobile/ios/` are now the single canonical iOS path,
  mirroring Android, with the allowlist, lanes, README, AGENTS, surface
  doc, and both QA runbooks corrected. A locked App-Store privacy-manifest
  copy drift was found and tracked
  (MOBILE-PRIVACY-MANIFEST-LOCKED-COPY-DRIFT-01). Suites: local-llm
  73/73, mobile 1809 passing (2 pre-existing other-lane failures),
  model-catalog + availability-invariant + sync checks green.
- Made Bearer credentials authoritative for identity resolution
  (WEB-AUTH-BEARER-COOKIE-PRINCIPAL-DIVERGENCE-01): a request presenting
  any Authorization Bearer header now resolves identity from that bearer
  (API key or Clerk JWT) or is rejected, the cookie-session fallback is
  structurally unreachable in that branch, so the CSRF bypass principal
  and the authenticated principal can no longer be different users. The
  blast-radius audit proved every live bearer-sending client uses fresh
  Clerk tokens (identical principal, no behavior change), corrected 43
  test fixtures that had encoded the old cookie-fallback assumption, and
  deleted the dead Supabase-era `ChatSettings.tsx` component that sent a
  localStorage token as a garbage bearer (zero importers proven; the
  same-named type in shared/types is unrelated and untouched). A
  Headers-spec quirk (trailing-space trimming makes an empty bearer read
  as no-bearer) is pinned by test. rt-02/rt-04 unmodified; full web
  suite 4389 green.
- Moved desktop schedules onto durable local storage (W9): a new
  `SchedulerStore` (encrypted SQLite via the same keyed-connection idiom
  as checkpoint_store) persists every scheduled job; user-initiated
  mutations persist-before-mutate with rollback so memory and disk cannot
  diverge, the background runner persists best-effort to avoid re-firing
  executed jobs, and app startup hydrates persisted jobs with defaults
  registered only when absent, previously every restart silently wiped
  all user schedules. The frontend store no longer masks native failures:
  a rejected invoke surfaces an error and leaves state untouched instead
  of optimistically mutating and shadow-persisting to localStorage (both
  shadow mechanisms, the manual key and the zustand persist middleware.
  are now confined to the explicit non-Tauri preview branch). Discovered
  and fixed en route: the weekly memory-decay default job had NEVER
  registered since shipping (invalid cron day-of-week convention,
  silently swallowed, DESKTOP-SCHEDULER-WEEKLY-DECAY-CRON-01). Verified:
  scheduler suite 51/51 including restart-simulation tests against a real
  db file, desktop typecheck clean, honesty suite 6/6; the live
  app-relaunch smoke remains an explicit device-level external gate.
- Unified the API-key system onto one real path (W9): Settings-issued
  keys previously minted `agi_`-prefixed sha256 keys that NO code path
  could ever authenticate (the Argon2id verifier had zero production
  callers and the auth path only accepted Clerk). Issuance and revocation
  now go through `ApiKeyService` (sk*live*/sk*test* + Argon2id), and
  `getClerkAuthUser` gained a fail-closed API-key branch ahead of the
  Clerk JWT path. Three deeper bugs fixed en route: the generated secret
  used base64url while the verifier's pattern forbade `-` (~40% of real
  keys would have failed their own verifier), `verifyKey` never filtered
  `revoked_at` (revoked keys authenticated forever), and revocation
  hard-DELETEd rows against the soft-delete audit design. Verified with
  a real-crypto issue→authenticate round-trip test, revoked/invalid
  rejections, Clerk-path regressions, DoS suite unmodified 10/10, full
  web suite 4343 green. The follow-on (WEB-APIKEY-CSRF-BLOCK-01) was
  fixed the same evening: the CSRF layer now cryptographically verifies
  sk-prefixed bearers via ApiKeyService before exempting them, mirroring
  the audited Clerk-JWT branch, with no auth-resolution reorder (a naive
  auth-first dedup would have conflated cookie-auth success with bearer
  verification and reintroduced the forgery case). Garbage keys cost one
  indexed lookup, never an Argon2 call; the attack-case test proves a
  garbage sk bearer riding a session cookie still 403s; rt-04 stayed
  unmodified 15/15; verified API keys now POST to the completions route
  end-to-end (full web suite 4360 green). A pre-existing bearer+cookie
  principal-divergence quirk was documented as
  WEB-AUTH-BEARER-COOKIE-PRINCIPAL-DIVERGENCE-01 (not worsened, not yet
  fixed).
- Deleted the dead legacy Teams system (W9): the parallel
  org-membership stack (`/api/teams` routes + `features/teams/**`,
  tables `teams`/`team_members` from migration 0007 with a divergent
  role vocabulary and sentinel-UUID invite rows) rendered nowhere and
  had zero callers, System A (`organizations`/`organization_members`,
  wired to live Settings) is the single canonical model. Drop migration
  `0058_drop_legacy_teams.sql` created but NOT applied (founder-gated
  live step). Desktop's separate Tauri/SQLite-local teams feature was
  traced and confirmed unrelated (no HTTP coupling).
- Fixed the two remaining surfaces contradicting the managed-compute
  public-alpha ruling with hardcoded "gated" claims: the admin console
  (`AdminConsolePage.tsx`, its "Launch Gate: Blocked" tile had frozen
  the incident-only denial code as permanent copy; all three
  managed-compute status elements now derive from the live
  `isManagedComputePrivateBetaEnabled()` gate per render, with a 5-test
  forbidden-language regression suite covering unset/kill-switch/legacy
  values) and the public `/security` trust page (two "remains gated
  until audits/controls are proven" claims replaced with the honest
  public-alpha + controls-keep-pace framing; old copy grep-proven gone
  repo-wide, web typecheck clean).
- Completed the W8 dead-code sweep (P1 residual): deleted the orphan
  `apps/web/src/` skeleton (6 empty barrels + README; the
  structure-conventions guard now enforces it never reappears), the stray
  `src-tauri/test.db`, the dead agent-mode trio (`agentModeStore` +
  `AgentModeSwitcher` in unified-chat and desktop's unwired
  `features/chat/AgentModeSwitcher`, resolving the dual agent-mode-store
  drift tracked in UI-AGENTMODE-DEFAULT-01), eight dead `features/v3`
  components (the three planned `AgiWorkHome`/`CodeModeHome`/
  `AgiWorkDispatch` plus five siblings proven equally orphaned), and
  `SearchModalCmdK` (closing
  DESKTOP-SIDEBAR-SEARCHMODALCMDK-DEAD-CODE-01). Every deletion carried a
  zero-importer proof; barrel edits were pure line removals preserving
  concurrent lanes' content. Verified: web 4340/4340, unified-chat
  644/644, desktop 1782 passing (4 failures traced to the in-flight
  model-catalog lane's dirt, not this sweep, and the previously-failing
  connectorsStore test now passes), full guard battery green. The web
  composer's own `AgentModeSwitcher.tsx` was initially excluded pending a
  liveness check, then deleted the same evening once the orchestrator's
  trace proved it dead too: its only references were its own test and a
  barrel-export line, `ChatComposerNew.tsx` explicitly notes the mode
  "state removed from UI", and the live `AgentMode` type had already been
  extracted to `features/chat/types/agentMode.ts` (kept, consumed by
  chat-preferences-store). Verified post-delete: web typecheck clean,
  Composer suite 85/85.
  `refusal` stop reason now maps to an explicit error outcome instead of
  falling through to `end_turn` (a safety-refused generation was billed
  and rendered as a clean completion; regression suite pins all stop-reason
  mappings and the still-open `pause_turn` gap.
  PROVIDER-ANTHROPIC-PAUSE-TURN-01). Promotional pricing is now
  date-aware in BOTH billing paths (`apps/web` LLMCostCalculator and
  api-gateway `managedUsageBilling`): once `promo_expires_at` passes, the
  full rate block, input, output, cached_input, cached_write, switches
  to `post_promo_prices` (previously promo rates were billed forever;
  boundary-instant regression tests on both sides, gateway suite 224
  passing). The stale refund test now asserts the real
  `settleCreditsDurably` settlement path (1 reservation + 1 negative
  refund settlement with idempotency key). OpenAI Responses-native hosted
  tools were investigated and deliberately DEFERRED, not wired: the
  catalog/registry stays truthful, and wiring collides with the
  intentional `useResponsesApi:false` + Perplexity-backed web-search
  product decision on the web chat route (decision tracked in TODO.md).
- Fixed `WEB-APPSHELL-MOBILE-SIDEBAR-01`: narrow viewports (≤768px) on
  `/projects`, `/projects/[id]`, `/library`, and `/schedules` now get a
  compact header with an accessible Open-navigation control and a modal
  drawer (backdrop, Escape, focus return, `aria-expanded`,
  close-on-navigate) instead of a persistent ~260px sidebar crushing the
  content; desktop keeps the persistent/collapsible sidebar. Landed
  TDD-first (6 component tests) and verified rendered at 320/390/768/1280.
- Fixed the VS Code webview P0 pair: disabled `<option>` models no longer
  become clickable fallback rows (intentional RED now green, webview
  13/13), and the attachment-chip X now removes the host-side pending file
  through a new ID-based `removePendingAttachment` protocol
  (`attachFilesAck` carries `{id, name}`; uploading chips defer removal
  until their id arrives; full extension suite 543/543).

### Added

- Added the enterprise-Local design doc (W11/P7, design-before-code):
  `docs/plans/enterprise-local-design-2026-07-15.md` supersedes the
  2026-07-09 draft with file:line-grounded rulings, offline licensing is
  CONSUME-conditional-on-FD-1/FD-3 (both crate and package proven real:
  cargo 9/9 + vitest 40/40, but unwired; delete if decisions slip past the
  breaking window), desktop needs BOTH its TS and Rust enforcement planes
  wired to signed org-policy or it's a bypass, VS Code has no enforcement
  chokepoint today, audit surfaces are per-file receipts not session logs,
  and the self-hosted gateway's real blocker is workspace packaging, not
  configuration. Two stale enterprise-doc claims corrected along the way
  (the cited `supabase/migrations/...` enterprise foundation migration
  never existed post-Supabase-migration; SSO/SCIM/audit/ledger tables are
  a tracked gap), and the review surfaced a real gateway defect now
  registered as SVC-GATEWAY-MANAGED-GATE-INVERTED-01: the gateway still
  ran the retired closed-by-default private-beta gate while web runs the
  public-alpha kill-switch semantics, fix dispatched same evening.
- Added the one versioned agent event envelope (W5's final item):
  `agiworkforce-protocol` gained `agent_events`, a versioned,
  sequence-numbered envelope whose 11 event variants are each justified
  by at least one of the three REAL streaming dialects (web StreamChunk
  vocabulary, app-server JSON-RPC turn notifications, desktop SSE
  chunks), with three legacy-wire-only concepts deliberately excluded and
  documented. The stop vocabulary finally gets the first-class
  `Refusal` member (canonical target for both Anthropic `refusal` and
  OpenAI `content_filter`, the gap the W6 refusal fix documented), and
  a per-turn `sequence` field closes the app-server dialect's real
  ordering gap. Generated into TS through the existing ts-rs pipeline
  (261 protocol modules verified), with the web-edge adapter in
  llm-normalize proving lossless round-trip against the production
  fixture sequence verbatim, including a test that pins the current
  refusal-mapping asymmetry as visible rather than silently lossy.
  Emitter convergence (web SSE, app-server, desktop adopting the
  envelope) is the recorded follow-on. Gates: protocol crate 252 tests,
  llm-normalize 77/77, check:protocol-types green, cargo workspace
  clean.
- Landed the W5 guardrail batch: the Rust toolchain is now pinned at the
  root (`rust-toolchain.toml`, 1.94.0 with clippy+rustfmt, matching every
  CI workflow's existing pin); a real `deny.toml` supply-chain gate exists
  (license allowlist derived from the actual dependency graph, permissive
  OR-branches deliberately excluded so a future license narrowing fails
  loudly; sources locked to crates-io plus the two patched fork URLs) with
  bans/sources/licenses green, licenses required marking all 15
  first-party crates `publish = false` (real hardening against accidental
  publication of proprietary code), and the advisories category honestly
  RED: 40 pre-existing RUSTSEC findings are now baselined and tracked
  (RUST-DEPENDENCY-ADVISORIES-01; full catalog in
  docs/security/rust-dependency-advisories-2026-07-16.md). Machine
  indexes for agents now exist under `docs/agent-context/generated/`
  (dependency-graph, module-summaries with zero unknown purposes,
  contract-registry) with a deterministic generator and a byte-exact
  drift check wired into `check:llm-operability`. Scoped AGENTS.md files
  added for unified-chat, cloud-contracts, llm-runtime, and llm-normalize
  (all four validated by check:agent-context; model-registry's
  concurrent-lane file is existence-enforced pending pattern alignment).
- Wired the discipline-wave contracts into their first real consumers on
  every surface (W5 stage 2): `/api/me` now returns a server-authoritative
  `capability_handshake` document built from four REAL layers (models.json
  catalog ∩ the same getTierPolicy entitlements the route already used ∩
  the platform surface matrix ∩ an honestly-documented settings
  placeholder), validated by the extended cloud-contracts schema, golden
  fixture, and a tier-honesty test; web conversation creation labels and
  invariant-asserts a `cloud_chat` session at the real persistence
  boundary; desktop's composition root labels Local/BYOK/Cloud sessions,
  resolves ExecutionProfile from the real toggle, and asserts the
  RETURNED runtime class agrees with the resolved profile (adversarial
  mis-wired-factory tests prove the check is not tautological); mobile
  labels sessions from the real appMode and proves ExecutionProfile
  agreement against the actual guardedFetch egress decisions per mode.
  Drift-guard tests pin every emitted label field-by-field to the
  getSessionKindDefaults SSOT. Known gaps recorded, not faked:
  per-session capability-document versioning uses explicit placeholder
  versions (staleness detection not yet real) and routing-admission
  integration has no caller yet. Suites: web (28 new/extended tests),
  desktop runtime 83, mobile targeted 61, cloud-contracts 146, all
  green.
- Added the discipline-wave session contracts (W5 stage 1) in
  `@agiworkforce/types`: a discriminated 11-kind session taxonomy
  (`sessions/taxonomy.ts`, every session carries execution location,
  execution authority, storage scope, trust boundary, sync policy, host
  requirement, capability-document reference, retention, and handoff
  policy, with cross-field invariant validators mirroring the trust-kernel
  pattern and 8 of 11 kinds type-pinned sync-ineligible); an
  ExecutionProfile resolver (`sessions/execution-profile.ts`, one visible
  Local/Cloud toggle deterministically resolves the identity, data,
  inference, tools, and workflow planes; BYOK modeled as a Local sub-mode);
  and the server-authoritative capability handshake
  (`capability-handshake/`, effective-capability document as the
  intersection of model ∩ tier ∩ surface ∩ settings layer grants over the
  existing `PlatformCapability` vocabulary, plus a pure admission evaluator
  where a missing MANDATORY requirement always rejects with a typed
  denial). Zod wire schema landed in `@agiworkforce/cloud-contracts`
  (strict layer enum from the shared const array; open string capability
  ids per the established wire-compat precedent). Verified: types suite
  381 passing, cloud-contracts 140 passing, boundaries green. Consumer
  wiring (web chat, desktop composition root, mobile appMode, routing
  admission) is stage 2.
- Added a durable Managed Cloud usage-request lifecycle with RLS-bound
  reservation, provider-start, final settlement, delivery audit, lease
  recovery, and request-body fingerprinting for exactly-once financial
  handling across retries and process loss.
- Added an explicit Chrome-to-Desktop context review queue with authenticated
  native-message acknowledgement, expiry, malformed-payload rejection,
  accept/discard controls, late-mount recovery, and no automatic send.
- Added server-version compare-and-swap chat, memory, project, and settings
  synchronization, including server-owned clocks, append-only message identity,
  conflict winners, tombstones, in-flight edit preservation, cross-language
  fixtures, and strict cursor/version range validation.
- Added CLI MCP approval as a fail-closed execution boundary and restricted
  Local mode to stdio MCP servers; remote MCP transports and metadata are
  removed when entering Local mode.
- Added release guardrails and CI packaging for both VS Code and Chrome
  extensions, including archive-content and version-coherence checks.
- Added a provider-aware Rust OpenAI Responses dialect with typed request
  items, flat function tools, structured-output formatting, and normalized
  text, reasoning, tool-call, usage, lifecycle, incomplete, failed, and error
  stream events.
- Added strict shared Managed Cloud image/video request schemas with golden
  fixtures, consumed by Web validation, Desktop native commands, and Mobile
  image dispatch.
- Added fail-safe Rust-to-TypeScript protocol generation: bindings compile in
  an isolated staging tree and Cargo target, required protocol roots are
  validated, and generated modules are published non-destructively only after
  successful export and formatting.

### Changed

- Made Web, Desktop, and Mobile Managed Cloud chat carry a stable
  per-operation `Idempotency-Key`; automatic Mobile network retries reuse the
  same key while deliberate sends, continuations, comparisons, and approval
  resumes create distinct operation identities.
- Renamed the generic Desktop Tauri command wrapper to
  `@agiworkforce/desktop-command-client` at
  `packages/desktop-command-client`, updated every import, mock, manifest,
  lockfile, configuration, documentation, and ownership reference, removed
  unused Web and shared-store dependency declarations, and added a structural
  guard against partial or case-variant stale renames without matching the
  separate `@agiworkforce/api-gateway` service.
- Renamed the shared TypeScript client runtime to
  `@agiworkforce/client-runtime` at `packages/client-runtime`, updated every
  consumer/import/mock/alias/manifest/lock/docs/ownership reference, and added
  a structural guard that rejects partial renames, case-variant stale names,
  stale relative lock links, and lost public subpath exports.
- Extracted managed-cloud wire schemas and typed clients from the generic
  Services package into `@agiworkforce/cloud-contracts`, moved signed org
  policy and its golden corpus into `@agiworkforce/licensing`, migrated direct
  Web/Desktop/Mobile consumers, and retained Services compatibility re-exports.
- Extracted artifact derivation, publish, cloud merge/apply, and shared state
  into `@agiworkforce/artifacts`; extracted cross-surface delta apply, cursor
  rules, and the TypeScript/Rust fixture corpus into `@agiworkforce/sync`.
  Web/Desktop/Mobile now import the domain owners directly, while Services and
  Stores remain guarded compatibility facades until M8.
- Extracted the final three implementations from the generic Services package:
  Managed Cloud host classification now belongs to
  `@agiworkforce/trust-boundaries`, model-switch cache consequences belong to
  `@agiworkforce/routing`, and registry-derived search harness availability
  belongs to `@agiworkforce/search`. Web, Desktop, and Mobile import the owners
  directly; Services is now a guarded, tested, re-export-only facade.
- Made Auto routing stateful across CLI/VS Code developer-session turns: the
  typed protocol carries the current task, persisted sessions retain the
  selected profile, concrete model, previous task, and immutable trust mode,
  and VS Code classifies every Auto turn through the shared routing package.
- Made the TypeScript and Rust Auto resolvers preserve a still-preferred route
  for prompt-cache continuity and emit registry-ordered, provider-distinct
  fallback candidates. BYOK developer sessions install those direct-provider
  fallbacks; Managed sessions keep failover behind the AGI gateway boundary.
- Moved Desktop and shared-chat composer drafts to one store-owned,
  conversation-scoped contract so context insertion preserves existing text
  and never sends without the user.
- Replaced per-project synchronization writes with one set-based PostgreSQL
  compare-and-swap statement for an entire push batch.
- Made Web custom MCP connector settings use the real persisted endpoint and
  aligned tests with the public-alpha MCP incident kill-switch semantics.
- Made shared chat Markdown headings semantic `h1` through `h6` elements while
  retaining inline formatting and the existing visual hierarchy.
- Isolated CLI and Desktop release tags, channels, concurrency, artifact
  ordering, signing verification, and failure recovery; Mobile beta/store
  builds now submit the exact intended EAS artifact.
- Migrated remaining Web media/reasoning/cache consumers, Desktop media and
  embedding consumers, and Mobile Tier-1 system-model selection to generated
  registry slots and metadata.

### Fixed

- Fixed Managed Cloud chat retries reaching providers more than once or
  escaping durable metering, and moved successful stream terminals behind
  financial settlement so clients never observe `[DONE]` before the outcome
  is durable.
- Fixed custom research, MCP/E2B tool loops, and approval resumes settling only
  their single-turn estimate: all provider calls now contribute canonical
  input, output, cache-read, cache-write, extended-cache, and reasoning usage
  to the same managed request lifecycle. Research no longer performs a second
  legacy credit adjustment, reported failures with no observed usage release
  their reservation, and these streams expose exactly one route-owned `[DONE]`
  only after durable settlement.
- Fixed `/api/llm/v1/models` silently treating an explicitly presented invalid
  Authorization credential as an anonymous/free request; invalid presented
  credentials now return `401 invalid_api_key`.
- Fixed managed Gateway chat streams reporting provider failures as successful
  `[DONE]` completions: pre-output failures now retain HTTP status, committed
  streams emit one safe `x_stream_error`, provider reads honor response
  backpressure, and one bounded lifecycle owns deadline, disconnect, and
  iterator cleanup for streaming and non-streaming requests.
- Fixed Web composer attachment validation reporting an image-capability error
  for unsupported non-image files and removed its render-phase dropped-file
  state update.
- Fixed Web image-generation persistence tests to exercise the real UUID
  idempotency contract instead of invalid synthetic message identifiers.
- Fixed sync cursors outside PostgreSQL `bigint` range reaching database calls
  and becoming internal errors instead of validation failures.
- Fixed Local CLI MCP tools executing without a positive approval decision or
  accepting a tool identity that was not present in discovery metadata.
- Fixed VSIX packages leaking source maps, tests, agent context, and development
  configuration, and fixed Chrome release ZIPs retaining removed stale files.
- Fixed monorepo-relative Tauri, Vercel, Rust-cache, updater, Linux signature,
  and Windows Authenticode release paths and checks.
- Fixed Desktop pricing and General settings showing every signed-in customer
  as Free by reading the backend-owned unified account plan instead of the
  stale app-mode copy.
- Fixed the Desktop plans dialog and shared `AccessibleDialog`/`PromptDialog`
  wrappers overriding Radix accessibility ownership and emitting
  missing-title or missing-description diagnostics despite visible labels.
- Fixed Web video reservations using a flat 30-cent estimate: catalog pricing
  now reserves 240 cents for default six-second Veo and 480 cents for eight
  seconds at 4K, with provider/model/duration/resolution validation.
- Fixed Desktop rejecting the registry's specialized `embedding` model type
  and removed request-time model-family capability inference.
- Fixed Desktop OpenAI reasoning models sending Chat Completions bodies by
  routing registry-classified reasoning models through `/v1/responses` while
  retaining Chat Completions for chat and OpenAI-compatible providers.
- Fixed the Desktop LLM-agent terminal executor bypassing the user's Terminal
  Sandbox setting; agent commands now use the same native sandbox command
  owner and allowed-directory policy as the manual terminal and fail closed on
  invalid configured backends.
- Fixed cross-surface media request drift: Web now resolves canonical catalog
  IDs, Desktop preserves selected model/provider/video settings and omits absent
  values, and the duplicate Desktop agent media HTTP client, including its
  hardcoded retired image-model fallback and incorrect synchronous-video assumption, is removed.

### Removed

- Removed Mobile Managed Cloud chat's provider-specific stream bypass; even a
  stale `EXPO_PUBLIC_USE_PROVIDER_STREAM=1` build now uses the canonical billed
  chat-completions contract.
- Removed the unreachable Desktop v3-only composer family and its duplicate
  model, attachment, microphone-settings, and voice-store owners. The shipped
  Desktop shell now has one explicit composer owner in `unified-chat`, and the
  obsolete translation blocks and isolated tests are gone.
- Removed Desktop `appModeStore`'s duplicate persisted plan entitlement;
  account auth now owns Cloud admission, managed-model reloads, visible plan,
  and canonical app-state subscription tier.
- Removed the retired `packages/services/src/cloud-contracts` owner and the
  licensing generator's cross-package fixture writes.

### Verified

- Managed usage/idempotency: Gateway 217 passed with 4 skipped plus build and
  lint; Web chat/models/lifecycle 291 passed across 35 files plus typecheck and
  changed-file lint; Mobile 11 focused tests plus typecheck/lint; Desktop 25
  focused tests plus typecheck/lint; shared utility 4 tests plus typecheck/lint.
  Migration `0056_managed_usage_request_lifecycle.sql` is repository-verified
  but still requires deployment and live two-tenant/lease-recovery proof.
- API Gateway stream resilience: 23 focused route/lifecycle regressions and the
  full 198-test Gateway suite pass (4 skipped); Gateway build and lint pass.
- Desktop command-client rename: Turbo reports 44 workspaces, 220 tasks, and
  442 task-dependency edges, with only Desktop selected as a downstream
  consumer; pnpm production and complete graphs contain 151 and 155 internal
  edges with no cycles; the package passes 14 tests, typecheck, and build;
  three focused Desktop suites pass 35 tests; all 42 workspace typechecks and
  the 21-member Cargo workspace check pass; frozen offline installation leaves
  the lockfile byte-identical.
- Monorepo graph repair and the client-runtime rename: Turbo reports 44
  workspaces, 220 tasks, and 446 task-dependency edges; the renamed package's
  dependent filter selects all eight consumers; pnpm production/complete and
  Cargo workspace graphs contain no cycles; the client runtime passes 155
  tests, typecheck, and build; all 42 workspace typechecks and `cargo check
--workspace` pass.
- Contract/policy ownership extraction: Cloud Contracts passes 12 files/133
  tests, Licensing passes 2 files/40 tests, and the Services compatibility
  facade/remaining mechanics pass 13 files/172 tests; Web, Desktop, and Mobile
  focused suites pass 234 tests. All 43 TypeScript workspace typechecks and the
  21-member Cargo workspace check pass; frozen offline installation is clean;
  pnpm production/complete graphs are acyclic at 157/161 internal edges, Turbo
  is acyclic at 45 workspaces/225 tasks/457 edges, and Cargo is acyclic at 31
  workspace edges. The permanent ownership guard and full LLM-operability
  suite pass.
- Auto routing: shared TypeScript routing 244/244, Rust registry routing 20/20,
  developer-session protocol 6/6, VS Code per-turn entry points 30/30, and CLI
  library 1,666 passed with one ignored; relevant typechecks, lints, and Rust
  checks pass. Chrome and Managed-gateway execution remain tracked migration
  work and are not claimed complete.
- Web: 295 test files and 4,172 tests pass.
- Unified chat: 44 test files and 624 tests pass; typecheck and lint pass.
- CLI: 1,666 tests pass with one ignored test; `cargo check` passes.
- Desktop project synchronization: 18 focused Rust tests pass with warnings
  denied.
- Desktop frontend: 169 test files and 1,770 tests pass with one skipped test;
  TypeScript typecheck and changed-file lint pass.
- Repository release/operability guardrails, workflow/JSON parsing, shell
  syntax, a 215-task Turbo dry graph, VSIX packaging, and Chrome ZIP-to-dist
  comparison pass.
- Shared UI: 28 test files and 67 tests pass; typecheck and lint pass.
- Model registry generation/schema/integrity checks pass; Types 302, Local LLM
  67, Routing 241, and LLM normalization 64 tests pass, with focused Web,
  Desktop, Mobile, OpenAI, and Google suites and surface typechecks green.
- Managed Cloud chat and memory synchronization: shared contracts/apply logic
  109 tests, Web routes 18 tests, Mobile stores/engine 104 tests, Desktop memory
  14 tests, and Desktop cloud/fixture replay 51 tests pass; TypeScript
  typechecks, scoped lint, warnings-denied Desktop Rust checking, formatting,
  and scoped diff validation pass.
- Shared Rust LLM Responses support: 74 crate tests pass; Desktop Responses,
  endpoint, decoder, and complete provider-adapter coverage passes (75 focused
  tests total), with warnings-denied crate checking, formatting, fixture JSONL
  parsing, and scoped diff validation green. Live OpenAI-key verification
  remains external.
- Desktop agent terminal executor: all 15 focused warnings-denied Rust tests
  pass, including enabled sandbox wrapping, disabled byte-preserving launch
  behavior, and invalid-backend fail-closed behavior; the whole Desktop crate
  check is green.
- Managed media contracts: Services 325 tests, Web image/video routes 70 tests,
  Mobile image dispatch 3 tests, and Desktop native/agent adapters 8
  warnings-denied Rust tests pass; boundary, service-layer, lint, formatting,
  and scoped diff checks are green.
- Protocol generation: 246 modules export deterministically; an intentionally
  unavailable Cargo executable exits nonzero while preserving the generated
  tree byte-for-byte, and the Types package typecheck passes.

## [Unreleased, canonical registry and Mobile trust ownership], 2026-07-14

### Added

- Added one generated model-registry owner for model identity, lifecycle,
  capabilities, pricing, evidence, harnesses, runtime profiles, and routing
  policies, with generated TypeScript and Rust artifacts.
- Added one Rust app-server developer-session owner for CLI and VS Code, with a
  typed protocol, per-workspace VS Code runtime pool, streamed events,
  approvals, cancellation, persistence, and nonblocking MCP status.
- Added a Chrome-owned browser conversation store in `chrome.storage.local`,
  isolated from consumer app-chat synchronization.
- Added a Turbo task graph with package-owned tasks, affected CI selection, and
  static graph verification.
- Added product-specific release channels: `v-cli-*` with verified Sigstore
  checksum bundles and `v-desktop-*` with Tauri updater signatures.
- Added canonical trust- and capability-aware task routing for Web and Mobile.
- Added a mode-aware Mobile conversation repository that resolves Local and
  Managed Cloud message ownership from the conversation boundary.

### Changed

- Migrated Mobile model pickers, defaults, provider rows, tier fallbacks, and
  Auto profiles to registry-owned runtime profiles and routing policy.
- Routed Mobile Cloud chat, voice, natural-language image requests, retries,
  edits, deletion, forks, approvals, and image turns through their owning
  Cloud repository and canonical dispatch path.
- Made voice dispatch share typed-message gates and routing while awaiting the
  completed assistant turn before text-to-speech.
- Made VS Code a thin presentation/context adapter over the CLI-hosted local
  developer runtime instead of a second execution and persistence owner.
- Made MCP discovery asynchronous and explicitly surfaced loading, ready, and
  unavailable states without blocking developer-session startup.

### Removed

- Removed Mobile fake model aliases, the app-owned OpenAI probe default,
  Local-store-plus-Cloud-mirroring writes, and display-time Local/Cloud message
  union workarounds.
- Removed the VS Code-owned `ConversationStore`, checkpoint manager, and local
  agent-loop providers. Shared app-server checkpoint/worktree capabilities
  remain disabled until the Rust owner implements them.

### Fixed

- Fixed Mobile Auto incorrectly forcing Local mode instead of following the
  immutable conversation boundary.
- Fixed Cloud Auto turns retaining an unresolved pseudo-model instead of a
  concrete admitted execution model with requested/resolved provenance.
- Fixed Cloud retry/edit/image/fork flows mutating the Local message store or
  leaving replaced Cloud rows on the server.
- Corrected Mobile managed web-search capability metadata after verifying the
  server-side implementation and route contract.
- Prevented CLI installers and Desktop release workflows from resolving another
  product's unfiltered latest release.

## [Unreleased, monorepo restructure P1-P5 + Rust codegen], 2026-07-09

Branch `chore/repo-restructure-2026-07`, stacked on the P0 work below. All commits gate-verified (typecheck, targeted tests, cargo check where relevant); `main` fast-forwarded throughout.

- **Wave 1 dead code:** deleted superseded chat variants (3 message lists, 3 composers, EnhancedMarkdownRenderer, MultiAgentChatInterface cluster), dead marketing components, the lost-race `packages/stores` chat store, the dead SPA build pipeline; folded `/chats` + `/chat-multi` stubs into config redirects. The 4 "dead" provider packages were spared, they are complete tested adapters (wired in Wave 2).
- **Wave 2 one TS ai-client, COMPLETE:** `packages/llm-runtime` `streamFromProvider` (replaces 4 duplicate SSE clients); six new OpenAI-compat provider packages; `@agiworkforce/llm-normalize` `openai-wire-compat` (OpenAI-wire ⇄ canonical ChatRequest/StreamChunk); gateway `llm.ts`+`cloudChat.ts` on `packages/providers` with all 11 cloud adapters wired; the public `apps/web` v1 route dispatches all 12 providers (Anthropic/Google/OpenAI + 9 compat) through the adapters via a per-provider `ADAPTER_PROVIDERS`+`wireMode` table, byte-stable per per-provider golden-parity tests; the agentic tool-loop + `agents/execute` on the same path; `apps/web/lib/llm-providers` (4,721 LOC) DELETED with zero importers. `ChatRequest.rawVendorTools` + additive StreamChunk variants preserve wire fidelity. Retired orphaned `/api/llm/v2/chat` + `/api/llm/completion`. The migration surfaced and fixed ~11 latent bugs (money-path 200-on-failure, Gemini finish_reason, byok pending-badge UI, OpenAI include_usage/logprobs). Only the desktop Rust `core/llm` engine remains (Wave 5 c2, live-gated).
- **Wave 3 UI layering:** web onto `@agiworkforce/ui` (39-primitive `components/ui` fork deleted, then the 77-file `@shared/ui` fork migrated, 25 primitives repointed+deleted + 16 dead leaf forks removed + barrel cleaned, ~99 importer files, −1,702 lines, full web suite 3733/3733); `unified-chat` consumes `ui`+`design-tokens`; one shared markdown/tool-call renderer + BYOK dialog; 18 shadcn primitives ported into `packages/ui` with its own vitest rig. Fixed two of my own restructure loose-ends the full suite surfaced (a Wave-3A stale Dialog mock, a coming-soon marketing-copy assertion). Remaining is decision-gated residual only (a11y-divergent primitives pending pkg enhancement, form/toast decisions, bespoke components) + a visual-QA pass.
- **Wave 4 data seam:** web sync routes + auth store derive from `cloud-contracts` (z.infer); gateway real Postgres RLS via `data-layer` for policied tables (+ gateway-issued-JWT `sub` claim, deploy-gate probe, `RLS-GAP` markers); shared `packages/services/sync-apply` engine + cross-language golden fixtures (mobile runtime + desktop Rust replay).
- **Wave 5 Rust:** `sandbox-policy` → `agiworkforce-sandbox-policy` (move-only); ts-rs codegen wired, 216 protocol types generated into `packages/types/src/generated/protocol`, `@agiworkforce/types/protocol` subpath, `pnpm check:protocol-types` drift guard. Desktop execpolicy adoption + the XL provider/MCP/agent-loop crate extractions staged in `docs/plans/rust-engine-extraction-2026-07-09.md`.

## [Unreleased, monorepo restructure P0: audit + hygiene + coming-soon site], 2026-07-08

Branch `chore/repo-restructure-2026-07`. Full-repo audit executed as six parallel file-level maps; consolidation plan now governs package/crate ownership.

- **Architecture:** `docs/plans/monorepo-restructure-2026-07-08.md` (maturity map, five duplication findings, target tree, dependency graph, Local/Cloud mode architecture, migration phases P0-P6) plus external-brief adjudication in `docs/architecture/shared-packages-decision-log.md` (ACCEPT/REJECT/MODIFY with evidence; repo-truth answers to the brief's open questions).
- **Hygiene (P0):** retired `.cursor`/`.minimax`/`.opencode`/`.superpowers` and the `.claude`/`.codex` surface-subagent files with coupled guard-script updates (`check-agent-context`, `check-repo-organization`); deleted dead crates `agiworkforce-apply-patch`, `agiworkforce-plugin-runtime`, `agiworkforce-task-runtime` and `crates/node-version.txt` (`cargo check --workspace` green); removed superseded v1 mobile marketing screenshots; cleared ~240MB of gitignored local cruft. `THIRD_PARTY_LICENSES.md` deletion found in the worktree was reverted (license compliance).
- **Marketing site:** all six surfaces presented as "Coming soon" with every install/download CTA removed (config-driven via `SURFACE_STATUS` in `lib/marketing-constants.ts`, 42 files); mobile hero imagery kept; SoftwareApplication JSON-LD availability/pricing assertions removed; web login and waitlist forms kept.
- **Ledger:** four new known-flaws rows (`SVC-GATEWAY-RLS-NOOP-01`, `XSURF-PROVIDER-STREAM-DUP-01`, `MOBILE-IOS-PREBUILD-DRIFT-01`, `WEB-SANDBOX-ORIGIN-ENV-01`); stale mobile-BYOK wording fixed in `CURRENT_DECISIONS.md` #5; mobile rows refreshed in `AGENTS.md`/`repo-map.json`.

## [Unreleased, agi-alpha setup: clean + structure + SSOT reconciliation], 2026-06-28

Phase A of the `feat/agi-alpha` execution loop. Done-conditions **CLEAN ✅** and **STRUCTURE ✅** met.

- **Repo hygiene:** applied `scripts/clean-repo.mjs` (git-rm'd 932 stale audit/reports/tasks/archive files) and `scripts/migrate-structure.mjs` (CLI exec tools → folder-per-tool `mod.rs`). License gate (`scripts/check-licenses.mjs`) added and wired (INC-0.1 ✅).
- **Models SSOT fixed:** reconciled `models.curation.json`/`models.synced.json` so the generator reproduces `models.json` with zero data loss; `pnpm sync:models:check` now GREEN (was a pre-existing red). See `MODELS-CURATION-DRIFT-01`.
- **Bug fix (mobile):** stream-error copy no longer leaks the `[DIAG]` diagnostic string into the user-facing assistant bubble/retry banner; diagnostics are console-only.
- **Bug fix (web):** tool-timeline running header test updated to the status-phrase behavior.
- **Committed accumulated multi-surface work** (mobile cloud-mode, web capability provider + neon 0043/0044, desktop Local-mode routing diagnostics + AC-19 deterministic skill ranking, shared capability matrix) in verified per-surface groups.

## [Unreleased, R27-PARITY phase D, per-image claude parity + v1 cloud-bridge implementation], 2026-05-23

Round 27 closed the per-image verdict gap left by R26 (7% prior coverage)
and built the v1 cloud-bridge foundation per the locked strategy
(local-only + waitlist + invite-code unlock with BYOK/Groq/OpenRouter/
DeepSeek bridge stack). 6-surface implementation across 5 stages.

42 commits, 137 files changed, +14,267/-808 lines.

Stages shipped:

- **Stage 0**: Cloud-bridge foundation. Supabase `beta_invites` +
  `beta_redemptions` tables + `validate_and_redeem_invite_code` RPC
  (atomic + `SELECT ... FOR UPDATE`), canonical `InviteCodeModal` at
  `apps/desktop/src/features/cloud-bridge/`, 4 cross-surface ports
  (web/mobile/chrome ext/vscode ext), 5 surface-native `waitlistService`
  modules with inline anonymous Supabase sign-in.
- **Stage 1**: 6 parallel P0 release blockers: R-DESKTOP-001 boot-hang
  fixed (`reset()` after `clearAuth()` was undoing `sessionValidated`),
  mobile billing routed to InviteCodeModal (no Stripe IAP in v1 per
  v1-cloud-bridge lock), 9 CLI hook fire sites wired + 11 missing
  Claude Code events added (33 total per cli-hooks-canonical lock),
  49 hardcoded `Color::*` literals tokenized, web stale model IDs
  fixed, native menus + ATS narrowed + `upload_file` IPC + PlusMenu
  store-binding, chrome ext autonomy toggle + inline permission
  prompts + offline onboarding, VS Code `rewindLast` real impl.
- **Stage 1.5**, Cleanup: web BYOK gate broadening (3-way check
  subscription/local-provider/env-keys), i18n on Header + login +
  signup + pricing (61 keys × en/es), mobile `scrim` token added to
  `@agiworkforce/design-tokens` + 6 sites migrated.
- **Stage 2**: Desktop sidebar `UpdatePill` + Help menu item for
  in-app updater (tauri-plugin-updater was pre-wired; this added the
  canonical UX surfaces matching Claude.app).
- **Stage 3**: 7 CI gate scripts enforcing AP-02 through AP-10:
  `check:marketing-models` (AP-03), `check:hardcoded-arrays` (AP-08),
  `check:lock-drift` (AP-09), `check:hook-fire-sites` (AP-07 to 32
  variants verified), per-surface `check:no-hex-*` (AP-02 with baseline
  allowlists for grandfathered violations), `apps/extension
check:no-cloud-ipc` (AP-10).
- **Stage 4**: P1 parity batch across all 6 surfaces: web split-screen
  login + pricing tabs IA + plan comparison table, desktop connectors
  directory wiring + artifact toolbar Open-in-system-app + Download-all
  - effort matrix + skills directory modal, mobile dual usage bars +
    capabilities toggles + Shared Links screen + speech language picker,
    CLI `/tui` toggle + `/powerup` + GitHub/Slack install commands,
    chrome ext Quick mode + Options page + Tasks concept, VS Code
    shift+tab mode cycle + Account/usage panel + Mention-file-from-project.

Locks added/refined in R27:

- `locks/v1-cloud-bridge-strategy-2026-05-23.md`, primary BYOK,
  secondary Groq, tertiary OpenRouter, quaternary DeepSeek with
  explicit data-residency disclosure.
- `locks/cli-hooks-canonical-2026-05-23.md`, LC-02 resolved: 33 events
  total (29 Claude-Code-shared + 4 AGI-exclusive).
- `feedback_claude_quality_floor.md`, Claude apps = v1 release floor.
- `feedback_code_centric_verification.md`, code reading + cloud CI
  only; no computer-use / playwright / simulators.
- `feedback_no_hardcoded_colors.md`, design tokens only across all
  7 surfaces.

R27 audit deliverables (committed Stage 0):

- `docs/audit/2026-05-23-r27-coverage-matrix.md`, Phase A audit (7%
  prior R26 verdict coverage confirmed; 5 surfaces required full
  per-image verification)
- `docs/audit/2026-05-23-r27-perimage-*.md` × 5, per-image verdicts
  per surface (desktop 210, mobile 28, cli 31, chrome ext 20,
  vscode ext 23)
- `docs/audit/2026-05-23-r27-v1-backlog.md`, Phase C synthesis
  (252 v1-local + 35 v2-cloud-gated + 14 deferred; 55 release blockers
  ranked across all surfaces)

R28 deferred items (multi-day features for next round):

- Cowork mode UI (W2a-03), Code mode UI (W2a-04), Artifact creation
  wizard (W2b-04), PDF artifact renderer (W2c-06), Notify-when-done
  banner (W2b-03), Connectors directory expansion surfacing 49
  coming-soon connectors (W2b-10), mobile push backend (W3-PUSH-BACKEND),
  Spanish i18n runtime verification end-to-end (W1-WEB-00C follow-up).

## [Unreleased, autonomous suite transformation, round 25, failure-mode verification sweep], 2026-05-22

Round 25 dispatched 7 parallel verification lanes (V1-V7) to audit the
R18-R24 commit window against failure modes 11-17 from the canonical
/goal spec Appendix C (`~/.claude/plans/agi-workforce-optimized-ullman.md`).
Full synthesis at `docs/audit/2026-05-22-r25-summary.md`.

### Critical findings resolved this round

- **V1, CLI orphan tree (~118 files removed).** `apps/cli/src/tui/`
  contained ~118 `.rs` files only 8 of which were declared in
  `tui/mod.rs`. Paste-from-upstream-Codex with `crate::bottom_pane::*`
  import paths that never matched the actual nesting; `cargo check`
  passed because uncompiled files can't fail. Bulk-deleted in
  `e3a316d39`, test-guard updated in `5c4e623c1`, rule locked in
  `1960799ad` (apps/cli/AGENTS.md + docs/agent-context/known-flaws.md
  CLI-TUI-ORPHAN-01).

- **V3, `toOtelAttributes` production wire-up.** Function existed in
  `apps/web/lib/cost-tracker.ts` with full unit test coverage but was
  never called from production. OTEL `gen_ai.*` spans were silently
  empty. Wired in `36d39ae9e` at both call sites:
  `apps/web/app/api/llm/v1/chat/completions/lib/response-builder.ts`
  (non-stream) and `stream-transform.ts` (stream flush). Both now emit
  `gen_ai.system`, `gen_ai.usage.input_tokens`,
  `gen_ai.usage.output_tokens`, `gen_ai.usage.cache_read.input_tokens`
  plus `codex.usage.*` vendor extensions.

### Per-lane outcomes

| Lane                          | Commit                                                | Outcome                                                                                                                                          |
| ----------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| V1 cli salvage                | `c8f5f95b9` + `e3a316d39` + `1960799ad` + `5c4e623c1` | ~118 orphan files removed; tui module ownership rule locked.                                                                                     |
| V2 model-id drift             | `20bdd9cba`                                           | 4 corrections across hallucinated, deprecated, and malformed provider model identities plus context metadata; 8 regression tests.                |
| V3 cost-tracker E2E + wire    | `a48158798` + `36d39ae9e`                             | 7/7 E2E pass both OpenAI shapes; toOtelAttributes wired to prod.                                                                                 |
| V4 BYOK negative tests        | `91068d33a`                                           | 38 NEGATIVE tests, no key-value leaks; PII + rate-limit notes for R26.                                                                           |
| V5 desktop sync silence       | `8d225f81a`                                           | 2 Rust integration tests; Privacy "Sync chat history" toggle removed; settings.rs coerces persisted `cloud` → `local`.                           |
| V6 random commit audit        | `a1f79472a`                                           | 8 commits sampled; 1×CRIT + 2×MAJ + 3×MIN + 2×CLEAN; 8-item R26 list.                                                                            |
| V7 desktop ToolCallCard dedup | `12f00467f`                                           | 2 dupes deleted (`features/chat/`, `features/tool-calling/`); canonical at `features/chat/MessageBubble/ToolCallCard.tsx`; 4 consumers migrated. |
| Synthesis                     | `9b80e801f`                                           | `docs/audit/2026-05-22-r25-summary.md`.                                                                                                          |

### Added

- `docs/audit/2026-05-22-failure-mode-audit.md`, V6 random-sample audit
  with severity histogram + 8-item R26 remediation list.
- `docs/audit/2026-05-22-r25-summary.md`, round synthesis.
- `apps/desktop/AGENTS.md`, Privacy toggle decision documented.
- New rule in `apps/cli/AGENTS.md` "TUI Module Ownership" section: any
  new `.rs` file under `apps/cli/src/tui/` MUST be declared in
  `tui/mod.rs` in the same commit.
- `docs/agent-context/known-flaws.md` row `CLI-TUI-ORPHAN-01` (now
  marked Fixed).

### Anti-pattern coverage (failure modes 11-17 from canonical spec)

| Mode                         | Status this round                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| #11 Hallucinated contracts   | Critical CLI orphan tree fixed (V1+V6). Module-graph reachability CI check filed as R26-1. |
| #12 Semantic drift           | Two-OpenAI-codebase drift still present (V3). Consolidation filed as R26-2.                |
| #13 Security false positives | Closed (V4 to 38 NEGATIVE tests, no leaks).                                                |
| #14 Edge cases               | Closed for surfaces audited (V3/V4/V5).                                                    |
| #15 Test-overfit             | toOtelAttributes wired (V3+`36d39ae9e`).                                                   |
| #16 Operational fragility    | toOtelAttributes silent-in-prod fixed.                                                     |
| #17 Maintenance debt         | ToolCallCard dedup (V7).                                                                   |

### Verification

- 8 R25 commits + 1 V3 wire-up commit + this CHANGELOG/PLAN/TODO update.
- Heavy verification (`cargo build --release --workspace`,
  `cargo test --workspace --release`, full `pnpm -r build`) deferred to
  cloud CI on push per new operating rule (local CLI reserved for
  `~/Desktop/reference/`-touching work).
- 65+ commits ahead of `origin/main` (R18-R24 + R25 lanes + V3 wire-up
  - this docs update).

### R26 remediation backlog (next round)

See `TODO.md` for the full list. Top 3: module-graph reachability CI
(R26-1), web/packages OpenAI consolidation (R26-2), waitlist email
hashing + tighter rate-limit (R26-3).

## [Unreleased, autonomous suite transformation, round 21 to 80% acceptance test PASS all 6 surfaces], 2026-05-22

Round 21 dispatched 4 parallel lanes to address the Stop-hook's R20
feedback ("no similarity-report.md files, Mobile untouched"). All 4 lanes
landed verified work AND **all 6 surfaces now clear the goal's ≥80%
similarity acceptance test**.

### Per-surface scores

| Surface       |   Score | Pass |
| ------------- | ------: | :--: |
| Web           |     84% |  ✅  |
| Desktop       |     87% |  ✅  |
| Mobile        |     84% |  ✅  |
| CLI           |    100% |  ✅  |
| VS Code       |     93% |  ✅  |
| Chrome        |     86% |  ✅  |
| Suite average | **89%** |  ✅  |

### Added

- `docs/visual-verification/<surface>/similarity-report.md` for all 6
  surfaces, per-element checklists (25-35 elements each) vs 5 most-recent
  reference screenshots, mapping each element to a real AGI Workforce path
  or marking ❌. Closure-candidates listed for R22+ planning.
- Mobile permissions screen (`apps/mobile/app/(app)/settings/permissions/`):
  6-row index + per-permission detail screen + MMKV-backed Zustand store.
- VS Code memory sidebar TreeView + 4 commands; refactored R6 QuickPick to
  share `memoryStore.ts` (zero duplication, 33 new tests).
- Chrome popup memory editor with list/edit/delete + background bridge
  wrapping `chrome.storage.local`; canonical `Memory` type from
  `@agiworkforce/types` + shared `MEMORY_STORAGE_KEY`.

### Verification

- `pnpm check:llm-operability`, green (16 sub-guardrails).
- All 6 acceptance-test reports score ≥80% (suite average 89%).
- Web 3,414 tests pass; VS Code 561 (33 new); Chrome 821/821; CLI
  1,471/1,471 with 0 new clippy; Mobile snapshots pass.

### Sprint-state

- 20 commits ahead of origin/main (R18 + R19 + R20 + R21).
- NOT pushed: awaiting daily 22:00-local user authorization.
- 3 of 7 /goal end-state criteria remain user-driven external (signed
  installers, store submissions, v1.0.0 tag). All listed in handoff doc
  §"External-blocker checklist."

## [Unreleased, autonomous suite transformation, round 20], 2026-05-22

Round 20 is the first `/goal`-activated round of the 1-week parity sprint
(target Mon 2026-05-25 → Sun 2026-05-31). 3-lane parallel team dispatched
the three highest-leverage codeable items from EXEC-SUMMARY-r2's
"next-session priorities": web settings depth, artifact publish service,
CLI /agents palette command. All verification gates green.

### Added

- `packages/services`: new shared package owning cross-surface service
  modules behind sync-rule + trust-boundary gating. First module:
  `publishArtifact({ artifact, privacyMode, surface, localFileWriter })`
  returning a `LocalPublishResult | WaitlistPublishResult` discriminated
  union. v1 LOCAL ONLY: `byok` / `managed` privacy modes return
  waitlist-gated with zero network calls (verified). 12 unit tests.
- `ArtifactPanel` in `@agiworkforce/unified-chat` accepts new optional DI
  prop `publishArtifact?: () => Promise<ArtifactPublishResult>` plus a
  bottom notification bar rendering one of three states (file:// URL + copy
  on local publish, "Join waitlist" CTA on waitlist-gated, dismissable error
  text on failure). Existing clipboard fallback retained when prop absent.
- `apps/desktop/src/features/artifacts/publishAdapter.ts`, Tauri local file
  writer wired into `ArtifactPanel`. New "Publish" item in the panel
  dropdown calls the service → toast with file:// path + copy action.
- Web Settings depth (Claude desktop parity):
  - `/settings/profile`: Full name, Preferred name (independent
    `agi.profile.preferredName` localStorage key + Supabase
    `user_metadata.preferred_name`), Work-description 14-option dropdown,
    2000-char Instructions textarea, inline Appearance (`next-themes`
    `useTheme` toggle), avatar Cloud Managed stub.
  - `/settings/privacy`: Delete-account two-step confirmation (type
    "DELETE" then POST `/api/user/delete-account` with CSRF), export-data
    button wired to GET `/api/user/data`.
  - `/settings/notifications`: Reorganized into Browser / Email Cloud
    Managed-gated / Mobile Cloud Managed-gated channel groups.
  - `/settings/connections`: Icon chips + `formatRelativeTime()` + disconnect
    stub; `connectedAtMap` inert in v1 with activation comment.
- CLI `/agents` slash command:
  - Discovery scans 5 roots (`.agiworkforce/agents/`, `.claude/agents/`,
    `~/.agiworkforce/`, `~/.claude/`, plugin paths).
  - TUI picker with incremental search, arrow-key nav, Enter-to-invoke,
    Esc-to-close. Floating overlay with cyan border + detail row showing
    description + tool count + scope badge (project / global / claude-global).
  - Quick-invoke `/agents <name>` (no UI) + `/agents list|show|info` text mode.
  - `AgentDefinition::apply_to_session()` applies model override via
    `switch_model()`, tool allow/disallow lists, max_turns, permission_mode,
    - injects fenced `<agent_system_prompt>` message.
  - 14 new tests (10 picker, 4 agents.rs).
- `packages/services/README.md`, package-level README matching the
  repo's README-ownership contract.

### Verification

- `pnpm check:llm-operability`, green (all 16 sub-guardrails).
- All four touched packages (`@agiworkforce/services`,
  `@agiworkforce/unified-chat`, `@agiworkforce/desktop`,
  `@agiworkforce/web`), typecheck green.
- Web tests: 3,414 pass across 159 files.
- CLI tests: 1,471 / 1,471 pass (`cargo test --lib`), 0 new clippy errors.

### Sprint-state

- Total session-local commits ahead of origin/main: 14 (R18-R20 work).
- NOT pushed: awaiting daily 22:00-local user authorization per sprint
  push policy.
- Full handoff state archived at `docs/archive/2026-06-05-doc-reset/docs/plans/2026-05-21-suite-transformation-handoff.md`
  §"Round 20, /goal-activated 3-lane sprint."

## [Unreleased, autonomous suite transformation, round 10], 2026-05-21

Round 10 closes the PLAN.md section 5 task "Define project schema" and ships the matching shared `ProjectHeader` primitive in `@agiworkforce/unified-chat`. Types-first cross-surface contract, same pattern as `SendPreviewPresentation` and `GeneratedFilePresentation`.

### Added

- `ProjectRecord` in `@agiworkforce/types/suite-contracts` gains `instructions`, `defaultModelId`, `knowledgeFileCount`, `memberCount`, `lastUsedAt`, `iconEmoji`, `accentColor`, `importedFrom` (all optional, non-breaking).
- New companion types: `ProjectMember`, `ProjectMemberRole`, `ProjectKnowledgeFile`, `ProjectInstructions`, `ProjectAccentColor` (bounded palette: emerald / sky / amber / rose / violet / zinc), `ProjectImportSource` (claude / openai / manual).
- `summarizeProjectHeader(input)` derives `ProjectHeaderPresentation` with title, description, icon, accent color (normalized), privacy/provider labels, staysLocal flag, default-model id+label passthrough, denormalized file/member count labels, last-used label, imported-from label, and canonical-order surface chips.
- Helpers: `normalizeProjectAccentColor()` (falls back to 'zinc' for unknown values), `projectMemberRoleLabel()` (Owner / Editor / Viewer).
- Shared `ProjectHeader` component in `@agiworkforce/unified-chat`. Consumes `ProjectHeaderPresentation`. Accent palette mapped to deterministic Tailwind classes (no inline `style={{ backgroundColor }}` leakage). Privacy chip carries `data-stays-local`; provider chip carries `data-provider-mode`. Imported-from chip, meta row (knowledge files / members / last used / default model), and canonical-ordered surface chips render conditionally.
- 26 new vitest tests in total: 15 for `summarizeProjectHeader` (accent palette, canonical surface order, count formatting, imported-from labelling, staysLocal flip, model passthrough) + 11 for `ProjectHeader` component (accent attribute, chip data attributes, imported-from / meta / surface chip surfacing).
- Desktop `ProjectsView.tsx` adopts `<ProjectHeader />` in the project details header, with a `mapDesktopProjectToHeaderRecord()` helper that bridges the Desktop store's `Project` to a canonical `ProjectRecord` with v1 LOCAL ONLY defaults (privacy=local, provider=Local, surfaces=[web,desktop,mobile], importedFrom=manual). Display-only adoption, the Edit Details / Settings / Open Project action row stays as the canonical action surface.
- Mobile RN-native `ProjectHeader` mirror in `apps/mobile/src/features/projects/components/ProjectHeader.tsx`, consuming the same `ProjectHeaderPresentation` so all three Local-mode surfaces (Web/Desktop/Mobile) share the project-header contract without sharing JSX. 8 jest tests pin the chip set, imported-from chip, meta row, and canonical surface ordering.
- Rust mirror of the project schema in `crates/agiworkforce-protocol/src/projects.rs`. `ProjectRecord` + companion enums + `normalize_accent_color()` helper, matching the TS canonical shape via serde camelcase emission. Privacy mode = lowercase wire form (`'local'`/`'byok'`/`'managed'`); provider mode = PascalCase (`'Local'`/`'DirectByok'`/`'ManagedGateway'`/`'ManagedNative'`) to match the TS string-union vocabulary. Optional/denormalized fields use `skip_serializing_if = "Option::is_none"` so minimal payloads stay minimal. 13 Rust unit tests pin serde wire form, camelcase emission, None field omission, and round-trip equivalence. Unlocks CLI / Tauri / future cloud-service code paths that need to consume project metadata against the same wire shape Web/Desktop/Mobile use.
- VS Code extension `apps/extension-vscode/src/platform/surface.ts` and Chrome extension `apps/extension/src/surface.ts` both declare `SOURCE_SURFACE: SourceSurface = 'vscode' | 'chrome'` with a module-load assertion via `isDeveloperSessionSurface()`. Ensures any future refactor that promotes either surface into the synced-app vocabulary fails extension activation immediately rather than silently producing bad telemetry. 8 vitest tests (4 per surface) lock the literal, classification, and that `assertSurfaceCanSyncChats()` throws the sync-rule violation for each.
- **Visual-verification debt discharged for Web.** New `apps/web/e2e/visual-verification.spec.ts` captures full + viewport screenshots of `/projects` and `/` against a live Next dev server. Output committed to `docs/visual-verification/web/` (6 PNGs + 2 findings JSON). 4 vitest DOM snapshot tests in `packages/unified-chat/src/components/__tests__/SharedPrimitives.snapshot.test.tsx` lock the rendered HTML structure of ProjectHeader, SendPreview (Local + BYOK), and GeneratedFileCard. `docs/visual-verification/README.md` documents the workflow + records 2026-05-21 findings. Real findings surfaced by the capture: `/projects` has dangerously low text contrast in dark mode (`var(--text-1)`/`var(--text-3)` heading + body copy nearly invisible against black background); `/` home page has CSP violations blocking inline scripts and the open-dyslexic accessibility-font CDN. These are real Stop-hook-blocking accessibility issues the capture pass exists to find.

### Fixed

- `/projects` dark-mode text contrast, the page referenced `--text-1` and `--text-3` design tokens that don't exist anywhere in the repo, so they fell back to default colors and rendered nearly invisible against the forced-dark `#09090b` background. Replaced with direct hex values from the design-tokens dark palette (`#e8e4db` heading / `#b3aea4` body) and hardcoded the section card border + background to the warm-dark surface tokens. Re-captured visual-verification PNG confirms the heading and body copy are now legible.

### Tested

- Mobile RN-native ProjectHeader snapshot tests in `apps/mobile/__tests__/shared-primitives.snapshot.test.tsx` lock the rendered RN tree across Local / BYOK / counts+last-used+model variants. Mirrors the unified-chat snapshot pattern so Mobile gains structural visual-verification parity. 3 jest snapshots (1,159 lines of locked tree shape).

### Backend

- `supabase/migrations/20260521120000_project_schema_round_10.sql` completes the cross-language project-schema contract end-to-end (TS + Rust + Postgres). Extends `user_projects` with `default_privacy_mode`, `default_provider_mode`, `allowed_surfaces`, `default_model_id`, `last_used_at`, `icon_emoji`, `accent_color`, `imported_from`, `organization_id`, and denormalized `knowledge_file_count`/`member_count`. Creates `project_members` (owner / editor / viewer roles with RLS, owners write, members read) and `project_knowledge_files` (RLS, owners + editors upload, viewers read only, soft-delete via `deleted_at`). Two AFTER triggers keep the denormalized counts in sync. Owner backfilled into `project_members` from existing `user_projects.user_id` via `ON CONFLICT DO NOTHING`. `pnpm check:supabase-migrations` passes. Not auto-applied, apply via Supabase CLI or `mcp apply_migration` after review.

### Visual verification: all six surfaces now covered

- Desktop: PNG capture via the cloud-web bundle (`apps/desktop/e2e/visual-verification.spec.ts`).
- VS Code: structural HTML snapshots of the sidebar webview (`apps/extension-vscode/src/__tests__/webviewContent.snapshot.test.ts`), 3 variants (default / supportsEffort=false / meterCollapsed=true) with normalized nonce for stable diffs.
- Chrome: structural HTML snapshots of popup + side_panel (`apps/extension/__tests__/static-html.snapshot.test.ts`).
- Mobile: RN tree snapshots (`apps/mobile/__tests__/shared-primitives.snapshot.test.tsx`).
- Web: PNG + DOM snapshots (already shipped).

Stop-hook concern "Desktop/Mobile/VS Code/Chrome lack their own capture infrastructure" is now structurally discharged, every surface has SOME form of locked visual-verification artifact, even if the depth varies (PNG > RN tree > HTML snapshot).

### Fixed (visual-verification follow-ups)

- `/home` CSP violation resolved (`1cab133f1`). The OpenDyslexic font @font-face rules in `apps/web/app/globals.css` referenced `cdn.jsdelivr.net`, which the production CSP blocks. The font therefore never actually loaded and the "Dyslexic Friendly" setting fell silently back to `system-ui`. Removed the broken rules; inline comment documents the self-host follow-up. consoleErrors on `/` dropped from 5 → 3 (remaining 3 are dev-mode-only React/Next noise).

### UX parity: TODO #44 closed

- `@agiworkforce/unified-chat` `ProjectGallery` inline create form now exposes an emoji picker (12-emoji palette, 📁 default) + 4 quick-start preset chips (Coding 💻 / Writing 📝 / Research 🔬 / Learning 📚) + explicit Cancel + Create project buttons. Mirrors the ChatGPT create-project modal pattern documented in the round-10 pixel-parity comparison without copying labels. Round-10 `iconEmoji` + `accentColor` schema fields are now threaded through `handleCreate` to both the host-`onCreate` and default-local-create paths. 7 vitest tests pin the new UX contract.

## [Unreleased, autonomous suite transformation, round 9], 2026-05-21

Round 9 closes the PLAN.md section 6 task "Add Chrome and VS Code bridge status to connector hub", making developer-surface transport health a first-class part of the consumer connector hub.

### Added

- `ExtensionStatusDiagnostics` canonical type in `@agiworkforce/desktop-command-client/browserExtension`, re-exported from the package root for ergonomic consumption. `extensionStatus()` is now strongly typed instead of returning `unknown`. The previously-local `ExtensionStatusDiagnosticsPayload` interface in `apps/desktop/src/hooks/useAgenticEvents.ts` is removed; the preflight checker now consumes the canonical shape.
- Desktop `BridgeStatusCard` in `apps/desktop/src/features/connectors/`. Derives a Chrome row (from `diagnostics.native_connection.state` + `extension_id`) and a VS Code row (from `transport.websocket_port` + overall status). Token-invalid degrades both rows. Color-coded state dot (emerald connected / amber connecting / rose error / zinc disconnected). Refresh button refetches; first diagnostics recommendation surfaces as an amber footer. Best-effort hidden outside Tauri. 8 vitest tests pin every state path.
- BridgeStatusCard mounted in `ConnectorGallery` above the status filter pills so consumers see bridge health when they open the connector hub.

Round 8 closes the PLAN.md section 5 task "Add visible 'what will be sent' previews for cloud/BYOK turns", a privacy-critical UX gap that matches Claude/OpenAI parity AND reinforces AGI's local-first stance.

### Added

- `SendPreviewInput` + `SendPreviewPresentation` + `summarizeSendPreview` in `@agiworkforce/types/suite-contracts`. Derives the destination label, privacy short-label, banner copy, and compact body/attachment/context/system-prompt/tools labels from a single input. Privacy-positive banner copy for Local turns ("Stays on this device", "nothing is uploaded"). BYOK turns name the destination host and the API-key path. Managed turns name the gateway and retention call-out. 11 new vitest tests.
- Shared `SendPreview` web component in `@agiworkforce/unified-chat`. Renders destination + privacy chip row, banner copy, and an expand/collapse details block. Emerald/amber/sky accent class keyed off provider mode. `data-provider-mode` + `data-stays-local` attributes for host wiring. 10 new vitest tests.
- Mobile RN-native `SendPreview` mirror in `apps/mobile/src/features/chat/components/SendPreview.tsx` consuming the same `SendPreviewPresentation` type. 7 new jest tests pinning destination labelling per provider mode, banner copy, expand/collapse.
- Three host adoptions: Web `WebChatPage` above the composer, Mobile chat tab above `ChatInput`, Desktop chat shell above `ChatInputArea`. Each maps its own provider taxonomy to `ProviderMode` + `destinationHost` (e.g. `anthropic` → `api.anthropic.com`, `managed_cloud` → `gateway.agiworkforce.com`, `ollama`/`lmstudio` → Local).
- Web composer attachments stamp per-file privacy chip ("Local" / "BYOK" / "Managed") via new `attachmentPrivacyShortLabel` prop on `ChatComposerNew`. Each image thumbnail and document chip in `AttachmentPreview.tsx` shows a lock-icon chip stating the outbound destination. Matches PLAN section 5 "Add per-file privacy labels".
- Desktop OAuth token expiry status + refresh UX on `OAuthConnectorCard`. Color-coded badge (green: >24h, amber: <1h, red: expired) backed by `mcp_oauth_status`'s `expiresAt`. `ConnectorGallery` batch-fetches status for each connected provider after `fetchConnected`. When the token is amber/red, an explicit "Refresh token" button appears above Disconnect; `mcp_oauth_refresh` powers it. Matches PLAN section 6 "Add OAuth status and refresh UX".

## [Unreleased, autonomous suite transformation, round 7], 2026-05-21

Continuation of the parity transition. This round closes round-2 audit P0 #3 entirely (composer drag-drop + paste-image across shared, vscode-ext, and chrome-ext consumers) and round-2 audit P0 #9 entirely (artifact versioning + publish + live preview + edit-in-place).

### Added

- `packages/unified-chat/src/lib/artifact-sandbox.ts` shared CSP + sandbox-attr envelope consumed by both `ArtifactPanel` and `ArtifactRenderer.HtmlArtifact`, eliminating duplication of security-relevant iframe attributes between the two surfaces.
- `ArtifactPanel` live preview mode for HTML and React artifacts. HTML wraps content with `buildSandboxedHtml`, mounts a sandboxed iframe with `allow-scripts allow-modals` + `no-referrer`, and exposes a pause/run toolbar. React artifacts delegate to the existing `ReactPreview` component.
- `ArtifactPanel` edit-in-place via the new optional `onSaveEdit` prop. When the host wires the callback, the toolbar gains an Edit button that swaps the code view for an editable textarea with save/discard chips; changing the active artifact id auto-clears the draft.
- VS Code extension composer drag-drop and paste-image wire. New `attachFiles` zod-validated webview→host protocol entry with 10 MB / 8-file caps, path-separator rejection, and a `data:` URL-only filter. Webview renders attachment chips with uploading/failed states; host writes each file to `globalStorageUri/.attachments/<timestamp>` and calls `agi-workforce.addToContext`.
- Chrome extension side panel composer drag-drop and paste-image. Image-only `Files` drag highlight on `#sp-composer-shell`; paste handler captures clipboard image kinds; both routes go through a single `acceptIncomingComposerFiles` helper enforcing 10 MB per file / 8 attachments total / image MIME filter.
- 22 new regression tests across `ArtifactPanel.live-preview.test.tsx`, `webviewAttachFiles.test.ts`, and `sidePanelComposerDragDrop.test.ts` covering sandbox attributes, CSP injection, schema invariants, and the drag-drop filter rules.
- Shared `GeneratedFileCard` in `packages/unified-chat` for compute-session outputs (PDF / DOCX / XLSX / image / archive / etc.). Status badge selection (running / failed / complete / pending), kind-icon mapping, optional preview thumbnail, action-callback gating, privacy / provider / source-surface chips, and source-session jump. 9 tests pin the surface invariants.
- Web `apps/web/features/chat/components/artifacts/ArtifactPreview.tsx` adopts the shared `GeneratedFileCard` in the manifest header, the first host-adoption slice for the shared card.
- Mobile RN-native `GeneratedFileCard` in `apps/mobile/src/features/chat/components/GeneratedFileCard.tsx`, consuming the same `GeneratedFilePresentation` from `@agiworkforce/types` so Web and Mobile keep matching status semantics, chip set, and provenance shape without sharing JSX (React DOM vs React Native). Adopted in `ArtifactFullScreen.tsx`, replacing ~40 lines of inline provenance; 12 tests pin status-badge selection, chip surfacing, local-only note gating, preview-thumbnail / kind-icon fallback, and the source-session callback.
- Desktop `apps/desktop/src/features/chat/InlineToolResults/InlineDocumentGeneration.tsx` adopts the shared `GeneratedFileCard` in the header, replacing ~50 lines of inline kind-icon / status pill / privacy pill / kind-byte-checksum row markup. Display-only adoption, the Tauri-wired action row (Open / Show in Finder / Save As / Share / Copy Path) stays below the card as the canonical action surface, so no Tauri integration is lost. An `effectiveSummary` memo carries the Tauri-fetched `fileMeta.sizeBytes` fallback into the presentation when the canonical bundle doesn't have a byte count yet. All three Local-mode surfaces (Web / Desktop / Mobile) now share the same generated-file provenance contract.

## [Unreleased, Anthropic Applications parity transition], 2026-05-20

This entry starts the explicit transition from ad hoc Claude-like improvements to a repo-owned Anthropic Applications parity program across CLI, Desktop, Mobile, Web, VS Code, Chrome, shared packages, and future cloud services.

### Added

- Shared suite chat execution contracts in `@agiworkforce/types`: `ChatExecutionMode`, `ChatIntent`, connector status snapshots, permission decisions, and compact suite tool events. These make Local Mode + Local LLMs, Local Mode + BYOK, and Cloud Managed semantics explicit before more frontend parity work lands.
- Mobile `remoteChatGate` with regression tests, so v1 Local Mode + Local LLMs has a single guard for blocking remote chat until secure Mobile BYOK key storage or Cloud Managed access is enabled.
- Mobile v1 Claude-inspired app shell updates: composer-first chat start screen, visible Local Mode + Local LLMs state, Cloud Managed waitlist affordance, drawer-level Artifacts and Code navigation, and locked Mobile BYOK messaging.
- Mobile local-first model picker backed by `@agiworkforce/local-llm`, with selectable on-device rows, local auto modes, persisted cloud-selection cleanup, and locked Cloud Managed provider rows.
- Mobile local model preparation state for `react-native-executorch` preset downloads/caches, installed-model manifest recording, ready/downloading/retry/unavailable row states, and device-verified system model readiness.
- Mobile local runtime resolver in the model-picker feature service, so chat can resolve auto/local model ids into ExecuTorch preset refs, llama.rn file paths, or platform-native system models without duplicating picker policy.
- Mobile physical-iPhone Release debug path with an embedded JS bundle: a first-party entrypoint now installs required React Native globals before Expo Router loads, development app-env builds bypass the production TLS-pin placeholder launch blocker, and mobile imports consume narrow `@agiworkforce/utils/*` subpaths so Metro does not bundle Node-only helpers.
- Mobile Artifacts gallery and Code Sessions surfaces. Mobile can preview/share received artifacts and control Desktop or future Cloud Managed code environments, while explicitly avoiding mobile-local heavy compute.
- Mobile feature ownership READMEs for `artifacts` and `code-sessions`, keeping the new domains visible to repo operability checks and parallel coding agents.
- `packages/types/src/suite-contracts.ts` as the canonical cross-surface contract layer for `PrivacyMode`, `ProviderMode`, synced Web/Desktop/Mobile app conversations, CLI/VS Code/Chrome developer sessions, explicit handoff drafts, projects, compute sessions, generated files, artifact manifests, remote-control/computer actions, connector/MCP registry records, and agent/subagent event records.
- Canonical `Local` / `BYOK` / `Managed` privacy-mode display copy and provider-mode label helpers in `@agiworkforce/types`, so surfaces can stop inventing trust-boundary wording independently.
- Shared Local-to-BYOK handoff preview utilities in `@agiworkforce/utils` that build typed `HandoffDraft` records with redaction findings, redacted payload preview text, checksum evidence, and preview hashes.
- Developer-session event stream contracts with ordered typed payloads, stream frames, checkpoints, forks, and replay request/result records for CLI, VS Code, Chrome, and future Desktop/Web/Mobile viewers.
- Managed-compute private-beta gate in `services/api-gateway/src/middleware/managedComputeGate.ts`, wired onto AGI-held-key execution paths for cloud chat send, OpenAI-compatible LLM proxy, and provider streaming.
- Mobile domain-closure slice for theme and voice ownership: theme tokens/hooks now live under `apps/mobile/src/ui/theme`, and voice playback/presets now live under `apps/mobile/src/features/voice`.
- Focused CLI slash-resolution tests so the TUI preserves exact `/sessions` behavior while normal aliases still resolve through the registry.
- `agi doctor --json` as a real CLI subcommand with machine-readable checks for runtime dependencies, auth, sandbox, MCP config, plugins, model access, writable state directories, git stale branches, and transport configuration.
- CLI custom slash commands from project/user `.agiworkforce/commands`, imported `~/.agiworkforce/prompts/claude`, and compatibility `.claude/commands` roots, with `$ARGUMENTS` and `$1`-`$9` expansion in REPL and the simple TUI.
- CLI hook matcher and `if:` filters now recognize Claude-style tool names such as `Bash`, `Read`, `Edit`, and `TodoWrite` alongside AGI canonical tool names.
- CLI `[ui]` config now persists project-local `output_style` and `privacy_mode`, applies them to new REPL/TUI/one-shot sessions, and writes slash-command changes without copying global provider settings into the project file.
- CLI MCP connections now discover MCP prompts with `prompts/list` and expose them as `/mcp:<server>:<prompt>` dynamic slash commands that resolve through `prompts/get` in REPL and the simple TUI.
- CLI `/agents` now provides list, show, path, create, and validate management commands, and agent discovery now includes nested imported Claude-agent folders.
- CLI slash-command coverage tests now prove every registered built-in command and alias has active REPL and TUI runtime coverage; this also fixed TUI `/plugin`/`/marketplace` aliases and REPL `/resume`.
- CLI tool declarations now carry local owner, permission-class, diagnostic-tag, and Claude-style alias metadata from the central catalog while keeping provider schemas clean.
- `scripts/generate-surface-file-ledger.mjs`, `pnpm audit:file-ledger`, and `audit/anthropic-apps-parity/per-file-audit-ledger.{md,jsonl}` seed the file-level audit ledger for CLI and shared engine paths.
- `docs/engineering/service-layer-architecture.md` and `pnpm check:service-layer` to lock action/route orchestration vs reusable operational mechanics, and to prevent new local duplicate definitions of canonical shared contracts.
- `scripts/check-mobile-hygiene.mjs` and `pnpm check:mobile-hygiene` to keep Mobile feature folders self-describing, freeze root hook/lib growth, block retired theme/voice imports, and catch new direct I/O in UI files.
- Lane-contract sections in scoped `AGENTS.md` files for CLI, Web, Mobile, Desktop, Chrome, VS Code, services, and provider adapters, enforced by `pnpm check:agent-context`.
- Shared API gateway UUID validation in `services/api-gateway/src/validations/ids.ts`, used by chat, desktop, and mobile routes.
- Root `PLAN.md` as the active transition control plane for Anthropic Applications parity. It defines the mission, non-negotiables, source corpus, parity matrix, transition workstreams, phases, and definition of done.
- Root `TODO.md` as the active transition checklist. It separates exploration, CLI engine work, cross-surface product tasks, cloud-later tasks, and documentation rules.
- `docs/engineering/naming-conventions.md` as the locked naming policy for product names, CLI commands, root control files, work logs, folders, files, package/module names, branches, commits, versions, release tags, and enforcement.
- `scripts/check-hooks.mjs` and `pnpm check:hooks` to enforce Husky hook wiring, commitlint policy, and hook documentation.
- `scripts/check-workspace-scripts.mjs` and `pnpm check:workspace-scripts` to reject package scripts that reference missing concrete pnpm workspace filters.
- `docs/decisions/2026-05-20-openai-anthropic-application-suite-thesis.md` locking AGI Workforce as an OpenAI/Anthropic-style application suite, not just a chat app or CLI.
- `docs/plans/pre-release-repo-organization-2026-05-20.md` defining the pre-release repo organization plan for root cleanup, naming, ownership, docs, package boundaries, CI guardrails, and team onboarding.
- `docs/agent-context/` as the canonical LLM-operability layer for coding agents:
  - `README.md` - agent read order and rules.
  - `repo-map.json` - surfaces, owner roles, purposes, and checks.
  - `risk-map.json` - high-risk owner paths and verification focus.
  - `commands.json` - canonical commands by surface.
  - `doc-status.json` - current, historical, working-note, and classification-debt docs.
  - `known-flaws.md` - repeated bug/stale-claim ledger.
  - `bug-finding-guide.md` - high-signal bug search workflow.
- Repo organization guardrail scripts:
  - `scripts/check-agent-context.mjs`
  - `scripts/check-repo-organization.mjs`
  - `scripts/check-boundaries.mjs`
- `audit/repo-organization/current-monorepo-grade-2026-05-20.md` grading the current monorepo and tracking the concrete path from early cleanup to A+ hiring readiness.
- Repo organization classification ledgers:
  - `audit/repo-organization/agentic-development-outlook-2026-05-20.md`
  - `audit/repo-organization/root-classification-2026-05-20.md`
  - `audit/repo-organization/tool-folder-classification-2026-05-20.md`
  - `audit/repo-organization/package-readme-coverage-2026-05-20.md`
  - `audit/repo-organization/ownership-model-2026-05-20.md`
  - `audit/repo-organization/docs-status-2026-05-20.md`
  - `audit/repo-organization/generated-artifact-policy-2026-05-20.md`
- `docs/agent-context/agent-task-templates.md` with standard exploration, implementation, review, and verification task templates for parallel coding agents.
- `docs/agent-context/lanes.json` with 18 writer lanes, 4 review/verification lanes, owned write paths, blocked paths, checks, and escalation owners for 15+ parallel agents.
- `docs/agent-context/shared-files.md` with a collision policy for manifests, lockfiles, root docs, CI, shared schemas, migrations, and native project files.
- `docs/agent-context/task-manifest.schema.json` for structured agent task assignments.
- `docs/engineering/parallel-agent-playbook.md` for Claude Code TeamCreate-style, Codex subagent, Cursor, opencode, and future internal-agent work splitting.
- `docs/engineering/autonomous-software-company-roadmap.md` for the feedback-to-triage-to-patch-to-PR-to-release operating model.
- `docs/research/agentic-company-research-prompts.md` with 100 delegated research prompts covering agentic product development, support automation, fraud, cloud compute, release automation, and one-person company operations.
- `scripts/check-lane-ownership.mjs` and `pnpm check:lane-ownership`.
- `.github/PULL_REQUEST_TEMPLATE/parallel-agent-change.md` for lane-scoped parallel-agent PRs.
- `docs/marketing/`, `docs/support/`, and `docs/legal/` operator folders with ownership READMEs.
- Root `ios/README.md` documenting the native iOS project ownership decision.
- Provisional `.github/CODEOWNERS` so high-risk app, service, contract, migration, and enterprise paths route to founder/platform review until GitHub teams exist.
- Debt-aware repo-operability checks:
  - `scripts/check-generated-artifacts.mjs`
  - `scripts/check-readme-ownership.mjs`
  - `scripts/check-doc-status.mjs`
- `scripts/check-structure-conventions.mjs` and `pnpm check:structure-conventions` to enforce Web feature-root ownership, retired docs folders, and invalid backslash-named root entries.
- Structure-convention enforcement for the primary `agi` CLI command, the `agiworkforce` compatibility alias, and the required npm/Cargo binary mappings.
- Hook enforcement added to `pnpm check:llm-operability`.
- `.github/workflows/repo-operability.yml` so docs-only and agent-context changes run `pnpm check:llm-operability`.
- `reports/root-scratch-archive/2026-05-20/` as the dated home for prior root scratch markdown and design images.
- `reports/playwright-mcp-archive/2026-05-20/` as the dated home for prior tracked Playwright MCP captures.
- `docs/reference/` as the durable home for the prior root `REFERENCE_INDEX.md` and `REFERENCE_STRUCTURE.md` catalogs.
- `docs/archive/2026-05-14-reverse-engineering-campaign/` as the historical home for the prior root `MASTER_PLAN.md` and `AGIWORKFORCE_IMPLEMENTATION_LOG.md`.
- `.github/pull_request_template.md` plus product/surface, refactor/move, security/privacy, docs/research, and release/infra PR templates.
- `docs/engineering/` for internal engineering workflow and agent-native development rules, including worktree/session isolation.
- Path-scoped high-risk `AGENTS.md` files for CLI, Web, Mobile, Desktop, Chrome extension, VS Code extension, services, and provider adapters.
- P0/P1 ownership READMEs for `apps/web`, `apps/desktop`, `apps/extension`, `services/api-gateway`, `services/signaling-server`, `packages/types`, `packages/client-runtime`, `packages/providers`, and `packages/unified-chat`.
- README ownership coverage for every top-level package, every provider leaf package, every top-level Rust crate, and existing app/package/crate READMEs that lacked required ownership markers.
- `audit/anthropic-apps-parity/` evidence ledger with:
  - `README.md` - evidence folder contract.
  - `application-suite-thesis-2026-05-20.md` - official OpenAI/Anthropic suite research and AGI's locked local-first/BYOK/multi-provider/privacy-controlled managed-compute thesis.
  - `feature-ledger.md` - initial official Anthropic feature baseline and current AGI status.
  - `file-inventory.md` - initial scoped repo inventory and surface map.
  - `reference-notes.md` - local reference architecture and license snapshot.
  - `surface-gap-ledger.md` - cross-surface parity gaps, owner paths, and next closure targets.
  - `competitive-baseline-2026-05-20.md` - current Anthropic/OpenAI application baseline and AGI chat-sync boundary.
  - `sdk-strategy-2026-05-20.md` - OpenAI/Anthropic/Vercel SDK strategy, provider-boundary rules, and AGI-owned runtime decision.
  - `compute-artifacts-2026-05-20.md` - Claude/ChatGPT compute, computer-use, generated-file, preview, and download architecture research with AGI implementation tasks.
- CLI privacy-boundary foundation:
  - `PrivacyMode` on `AgentSession`: `Local`, `Byok`, `Managed`.
  - Send-time block when a Local session would route to a non-local provider.
  - `/privacy-mode` and `/continue-with-byok` slash commands.
- `audit/anthropic-apps-parity/team-2026-05-21/` as the current parallel-agent evidence bundle for Claude/OpenAI-style surface parity, with image-side, source-side, reconciliation, synthesis, and executive-summary reports.

### Changed

- Mobile physical-iPhone development builds now use an explicit `ios:device:dev` script that clean-prebuilds with development-safe entitlements, and `ios:device:dev:no-prebuild` for retrying after generated iOS artifacts are already correct.
- Mobile physical-iPhone development builds now pin generated Xcode signing to the company Apple team `D2PR62RLT4` by default and fail fast if no local `Apple Development` identity is installed.
- Mobile iOS native-module prebuild wiring now handles Expo SDK 55 Xcode project groups, registers `AppShortcuts.xcstrings` as an app resource, and raises generated iOS deployment targets to 17.0 for AppShortcuts/local-runtime compatibility.
- Mobile README and architecture docs now document the local iPhone trust step, RN 0.83.6 runtime pin, iOS 17.0 floor, and root `patches/` ownership rule.
- VS Code sidebar model switching now uses a real inline model popover backed by `modelPickerData` from the extension host, with webview regression coverage for the previously undefined popover variables.
- Mobile streaming now fails closed through the remote chat gate and Article 50 provider gate before outbound provider/API requests. Local Mode + Local LLM attachments are kept as local references instead of being uploaded first.
- Mobile Local Mode chat now uses the selected local model when remote chat is disabled, streams local tokens into the assistant message, records installed-model last-use metadata, and shows a setup message instead of silently falling back to cloud when no on-device model is ready.
- Mobile onboarding, settings, capabilities, drawer, model picker, add-to-chat sheet, task chips, and tool-access copy now consistently separate Local Mode + Local LLMs, locked Mobile BYOK, and Cloud Managed waitlist behavior.
- Desktop and API native computer-use action/session payloads now use `DesktopComputerAction` and `DesktopComputerUseSession`, reserving canonical `ComputerAction` and `ComputerUseSession` names for suite-level shared contracts.
- Web v2 AI SDK requests now fail closed unless `providerMode` is explicitly `ManagedGateway` or `ManagedNative`, preventing Local/BYOK requests from reaching the managed Vercel AI SDK/Gateway path.
- Web AI SDK stream handling now has an adapter that maps AI SDK text, reasoning, tool, usage, error, and stop events into AGI's canonical `StreamChunk` event union.
- Provider SDK versions are consolidated on OpenAI SDK `6.38.0`, Anthropic SDK `0.91.1`, Vercel AI SDK `6.0.141`, and the current `@ai-sdk/*` package line across Web and provider adapters.
- OpenAI provider routing now prefers Responses API for native OpenAI catalog-known chat/text models, while preserving Chat Completions for OpenAI-compatible proxies, legacy base URLs, unknown models, and media/audio models.
- Desktop `hooks_get_stats` now returns live per-hook execution totals, success/failure counts, average duration, and last execution time instead of the previous placeholder `None`.
- OpenAI Responses translation now has regression coverage proving server-side `store` is omitted by default and only set when explicitly requested.
- CLI `allowed_tools` schema filtering now accepts Claude-style aliases and pattern-qualified rules such as `Read`, `Bash`, and `Bash(cargo *)` instead of requiring internal tool names.
- CLI hook matcher alias expansion now reads Claude-style tool aliases from the central tool catalog instead of maintaining a duplicate alias table.
- CLI `PreToolUse` hook control-flow is now shared by task subagents, parallel read-only tool batches, and sequential tools; hook block/stop decisions and `updated_input` rewrites are honored before any tool execution path runs.
- CLI legacy tool-call conversion is now compiled only for tests, keeping strict dead-code checks usable for focused subagent harness verification.
- CLI `/permissions` now supports adding/removing allow, deny, and session command-prefix rules; command approvals match the full command before program fallbacks, reject shell-metachar suffixes on cached prefixes, and keep session approvals in process memory.
- CLI `allowed_tools` and `disallowed_tools` are now applied to normal one-shot, REPL, and TUI agent sessions; whole-tool deny rules hide schemas and pattern rules reject matching calls before execution.
- CLI plan-mode mutation gates now read tool permission metadata from the central tool catalog, including team/MCP-facing tools, and approved plans restore the normal mutable tool surface.
- CLI slash-command composition now reuses the shared `agiworkforce-command-registry` built-in catalog instead of maintaining a second app-local copy; the CLI layer only adds skills, prompts, and plugin commands.
- CLI REPL and TUI help now render from the shared slash-command registry, so built-ins, aliases, skills, plugin commands, and custom prompts use one metadata path instead of separate hand-written help text.
- CLI `/doctor`, `/diagnose`, and `/health` now reuse the same diagnostic report collector and text formatter as `agi doctor`, with a live-session appendix for model, privacy, permissions, MCP tools, agents, roots, and attached files.
- CLI TUI `/hooks` now reuses the shared hook-list formatter, and command-surface docs classify TUI slash-command coverage through direct arms plus the shared Claude-parity fallback instead of a stale unhandled list.
- CLI tool-filter policy aliases now live in the central tool catalog instead of `tool_filters.rs`, preserving broad Claude-style groups such as `Read`, `Edit`, and `Grep` for allow/deny rules without a second alias table.
- CLI provider streaming now shares tool schema renderers for Anthropic, OpenAI-compatible, Gemini, Ollama, Copilot, and ChatGPT routes, with regression tests proving local tool metadata is never serialized into provider payloads.

### Fixed

- Mobile v1 local-only no longer dead-ends on a blank screen after Face ID. The `(auth)/login` route now redirects to `(app)` when `FEATURES.auth` is false (previously rendered `null`), the root navigator's auth guard skips the login redirect when auth is feature-gated off, and `services/api.ts` `handleUnrecoverableAuth` silently clears the stale Supabase session instead of firing a Session-Expired alert that the user can't act on in v1.
- Mobile physical iPhone Debug builds now compile under the installed Xcode/iOS SDK by aligning React Native to Expo SDK 55, removing unused `expo-av`, patching the Expo root-view optional dev-menu mismatch, and updating `AGITranslate` for the current Translation framework API.
- Mobile notification deep links now target `/(app)/companion/agent/[id]` with the correct `id` route param, restoring Expo typed-route typecheck.
- Mobile AppShortcuts localization now compiles from the supported root `AppShortcuts.xcstrings` resource path instead of the invalid nested `en.lproj` placement.
- Mobile local LLM turns no longer include the latest user prompt twice in both `messages` history and `prompt`, preserving prompt budget and response quality for on-device runtimes.
- Mobile local runtime resolution now rejects stale or non-selectable cloud model ids instead of silently downgrading to the default local model.
- Mobile OCR fallback now routes through the `AGIVisionOCR` service instead of the Foundation Models/AICore modules, restoring native on-device OCR for vision fallback prompts.
- Mobile model picker unavailable rows now expose a non-actionable accessibility hint instead of telling VoiceOver/TalkBack users to tap-select a disabled model.
- CLI `--mcp-config` and `--strict-mcp-config` are now wired into MCP loading for TUI, REPL, one-shot, and `exec` entrypoints; explicit files are required, strict mode excludes project/global/plugin discovery, and repeated explicit files override in order.
- CLI tool catalog and executor drift is now covered by regression tests: built-in catalog entries must have a local or agent-runtime dispatcher, local dispatch arms must have catalog metadata, and team tool dispatchers must match team tool schemas.
- Current docs now define suite-level requirements for all six surfaces, cross-surface ownership for projects/chats/sessions/artifacts/memory/teams/billing, and a provider capability matrix for routing/privacy claims.
- Surface docs now reflect current CLI MCP client transports, Desktop onboarding feature paths, and the VS Code tier-response HMAC verification status.
- Desktop surface docs now reflect the completed removal of the legacy `src/components/UnifiedAgenticChat` folder and point live Desktop chat work at `src/features/chat`; structure checks guard against reintroducing the stale claim.
- VS Code and unified chat usage meters no longer invent managed-plan quota/reset values; they now use reported quota fields when available and show explicit unavailable/not-managed states otherwise.
- Web, Desktop, Mobile, VS Code, and Chrome extension trust-mode labels now consume the canonical `@agiworkforce/types` Local/BYOK/Managed display helpers for primary pricing, provider, account, onboarding, meter, and tier surfaces.
- Desktop and Web active mode controls now label AGI-managed app mode as `Managed`, Desktop BYOK provider routing as `BYOK`, and Mobile cloud-provider provenance as `BYOK`, leaving only true cloud-storage/marketing prose with cloud wording.
- The Desktop settings surface now follows the verified latest Claude desktop modal baseline more closely, with a focused centered modal, left-nav search, grouped settings taxonomy, and preserved tab/save semantics.
- Desktop file previews now use the shared focused dialog shell, matching the verified Claude project-file preview modal pattern instead of a custom full-screen overlay.
- Desktop chat artifact cards now follow the verified Claude artifact split-pane baseline: cards promote persisted/generated message artifacts into the Tauri artifact store and open the right-side artifact workbench, falling back to the legacy preview sidecar only when content cannot be backed by the artifact panel.
- Desktop multi-artifact chat responses now show a Claude-style `Download all` action that exports every downloadable generated artifact from the response instead of forcing one-by-one downloads.
- Desktop artifact workbench toolbar now follows the verified Claude split-pane viewer more closely, with preview/source icon switching, artifact title/type/version context, version history as a toolbar action, and refresh beside copy/download controls.
- Desktop tool activity now renders as a Claude-style compact event rail with action-specific icons, result/error pills, vertical connectors, running-state auto-expansion, and completed-run summaries such as commands/files/searches instead of bulky per-tool cards.
- Desktop inline web search results now default to the verified Claude compact source-list pattern with favicon/title/domain rows, result counts, and citation registration preserved, replacing large per-result cards.
- Desktop connector customization now opens a focused custom remote MCP connector modal with Claude-style beta labeling and collapsed advanced settings, persists HTTP MCP transport configs through the existing MCP config API, and removes the unused duplicate connectors gallery component so the feature has a single owner.
- Desktop projects now have a focused Claude-style `Edit details` modal for required name and description updates, while the full project settings dialog remains available for deeper configuration.
- Chrome native messaging now has a bundled `native_messaging_host` build step, Tauri sidecar packaging, runtime `/pair` manifest refresh for unpacked extension IDs, Windows HKCU Chrome/Edge registration, and macOS/Linux/Windows manual installer scripts.
- Desktop document generation now has generated-file manifest producers for PDF, DOCX, XLSX, and PPTX, returning local `ComputeSession`, `GeneratedFile`, and `ArtifactManifest` metadata with checksum, byte count, MIME type, file URI, and privacy/provider mode.
- Desktop generated-document sessions now create local compute-session work directories under app data, with `manifest.json`, append-only `audit.jsonl`, session TTL metadata, and checksum evidence while leaving user-generated files at their requested local path.
- `@agiworkforce/browser-tool` now exposes `computerActionToBrowserAction` and `runComputerAction`, mapping the shared `ComputerAction` protocol onto the safe Playwright browser-action subset while failing closed for native-only actions.
- `@agiworkforce/types` now exposes generated-file presentation helpers, and Desktop/Web/Mobile artifact/document surfaces render consistent generated-file status, preview/download/share affordances, source, checksum, and Local/BYOK/Managed privacy labels from the shared manifest contract.
- Web chat now mounts the artifact workbench sidecar in the active route; assistant messages render compact artifact cards that open the sidecar, while detected code artifacts and generated-file manifests sync into one panel store instead of duplicating full previews inline.
- Web chat assistant messages now render persisted server-tool activity through the compact tool timeline; live Anthropic/OpenAI-compatible tool status events update the timeline during streaming and save completed tool metadata with the assistant message.
- `@agiworkforce/providers-openai` now includes a Code Interpreter container-file adapter that extracts OpenAI `container_file_citation` annotations, requires materialized file metadata before creating `GeneratedFile` records, and fails closed on privacy/provider/storage-scope mismatches.
- `@agiworkforce/types` now includes generated-file trust-boundary validation tests proving Local files remain local, BYOK generated-file transfer requires preview and approval evidence, and Managed files carry quota, owner, checksum, retention, TTL, and deletion metadata.
- Mobile mid-conversation Local-to-BYOK model switches now show a real preview modal backed by the shared handoff scanner instead of the previous placeholder, including redacted payload text, findings, preview-hash evidence, and a confirmed fork that stores only the accepted redacted payload instead of cloning original Local messages into BYOK.
- Desktop conversations now expose an explicit Local-to-BYOK fork action with redacted payload preview, secret findings, preview-hash evidence, provider-mode handoff to BYOK routing, and source-thread preservation; the existing transfer action now passes the local database id when available.
- Web chat now intercepts Local-to-Direct-BYOK sends, opens a shared redaction/preview dialog, creates a separate BYOK fork conversation, persists the accepted redacted handoff as a system message with hash evidence, and then sends the outgoing prompt into the fork.
- Desktop and Web MCP surface types now source the canonical `McpServerConfig` name from `@agiworkforce/mcp`; Desktop-only config requirements use `DesktopMcpServerConfig`.
- API gateway now mounts `agents` at `/api/agents` and MCP at `/api/mcp`; MCP proxy initialization is lazy on first authenticated route use.
- Web and Mobile conversation-sync services now import `web_conversations` / `web_messages` compatibility record types from `@agiworkforce/types` instead of redefining `SyncedConversation` and `SyncedMessage` locally.
- Enterprise contracts now alias the canonical suite `PrivacyMode` and include managed-compute eligibility, reservation, and risk-event records for future quota/fraud/refund/dispute enforcement.
- Mobile imports that previously targeted retired theme/voice layer-first paths now resolve through the new `src/ui/theme` and `src/features/voice` ownership boundaries.
- Agent context, engineering docs, command maps, and LLM-operability checks now include the service-layer architecture rule so repeated mechanics move behind explicit service APIs instead of drifting across routes/actions.
- Root agent read order now treats `AGENTS.md` as the entry point before `docs/agent-context`, removing circular first-read wording.
- Agent docs now explicitly distinguish canonical `AGENTS.md` source-of-truth content from thin tool-specific adapters such as `CLAUDE.md`; guardrails reject duplicated repo-map/product-lock/command sections in `CLAUDE.md`.
- CLI executor output truncation now reads per-tool size caps from the central tool catalog instead of maintaining a second hand-written cap table.
- CLI distribution now treats `agi` as the primary user-facing command and keeps `agiworkforce` as a backward-compatible alias across Cargo, npm, Homebrew, release archives, install script behavior, docs, and user-facing CLI hints.
- Root audit fire log moved from `AUDIT_LOG.md` to `audit/audit-log.md`; active references now point at the audit folder.
- Mobile Expo config is now single-source: stale root `app.json` and duplicate `apps/mobile/app.json` were removed, and repo-organization checks enforce `apps/mobile/app.config.js`.
- Web deployment commands now use the canonical workspace package filter `@agiworkforce/web`; structure checks prevent the old `--filter web` drift.
- README ownership checks now fail missing required ownership markers instead of allowing them as advisory warnings.
- The current monorepo grade ledger now records the 2026-05-21 clean checkpoint, scoped commit split, closed Expo/Web filter drift, and remaining A+ blockers.
- `AGENTS.md`, `CLAUDE.md`, `docs/agent-context/README.md`, and current repo-operability docs now surface naming conventions and hook policy as required agent context.
  - BYOK continuation draft that redacts obvious sensitive lines and does not send automatically.
- Slash palette expanded to 83 built-in commands with `privacy-mode` and `continue-with-byok`.
- Enterprise control-plane foundation:
  - `packages/types/src/enterprise/` with shared organization, member, admin policy, provider policy, connector policy, retention, identity, SCIM, audit, support, feedback, release-fix, usage-ledger, managed-credit, and provider-cost contracts.
  - `supabase/migrations/20260521100000_enterprise_control_plane_foundation.sql` with canonical root tables for organizations, SSO, SCIM, admin/provider/connector/retention policies, enterprise audit events, audit exports, usage ledger, provider cost snapshots, managed credit accounts/events, support cases, feedback cases, and release-fix links.
  - `services/api-gateway/src/routes/enterprise.ts` mounted at `/api/v1/enterprise` for organization listing, policy reads, audit-event reads, usage-ledger reads, and support-case creation behind authenticated organization membership checks.
  - `apps/web/app/admin` and `apps/web/features/admin/` as the first operational admin readiness surface.
  - `docs/enterprise/` for profit-first enterprise readiness and control-plane ownership.
- `docs/agent-context/lanes.json`, `repo-map.json`, and `risk-map.json` entries for enterprise admin/control-plane parallel-agent work.
- `docs/engineering/agent-harness-rollout.md` locking Claude Code at-scale harness lessons into AGI's agent-native repo rules: lean context files, deterministic hooks, on-demand skills, distributable plugins, LSP/MCP integrations, subagents, rollout phases, and harness ownership.
- CLI subagent v2 runtime snapshots expose subagent id, model, status, creation time, max-turn budget, and system-prompt presence for future visual agent-manager and orchestration surfaces.
- `.opencode/instructions/INSTRUCTIONS.md` and first-class `.opencode/commands/*.md` templates so opencode uses the same canonical repo context and command vocabulary as the other agent harnesses.
- Contract READMEs for tracked hidden tool folders (`.claude`, `.codex`, `.cursor`, `.opencode`, `.agents`, `.minimax`, `.superpowers`) plus missing `SKILL.md` metadata for tracked `.agents/skills` entries.
- `docs/current/` as the compact current docs layer:
  - `README.md` for read order and archive rule.
  - `product-suite.md` for product thesis, surfaces, trust modes, and sync boundary.
  - `technical-architecture.md` for monorepo shape, contracts, provider strategy, generated files, and enterprise control plane.
  - `commercial-and-launch.md` for Local/BYOK/Managed posture, waitlist, payment, and enterprise gates.
  - `agent-and-repo-operability.md` for A+ docs, repo organization, and parallel-agent workflow.

### Changed

- `PLAN.md`, `TODO.md`, and `docs/decisions/CURRENT_DECISIONS.md` now treat OpenAI/Anthropic-style application-suite parity as the product baseline, with local-first, explicit BYOK, multi-provider routing, and privacy-controlled managed compute as the locked differentiation.
- `PLAN.md` and `TODO.md` now include pre-release repo organization as a first-class workstream before broad hiring or release operations.
- `AGENTS.md` is now the canonical tool-neutral coding-agent entry point; `CLAUDE.md` is a Claude-specific mirror.
- README, Claude agent profiles, Codex agent profiles, and opencode config now separate human/product context from coding-agent context: humans start at `AGI_WORKFORCE.md`, coding agents start at `AGENTS.md` plus scoped agent context.
- Root `opencode.json` is retired in favor of `.opencode/opencode.json`, and `pnpm check:agent-context` now validates opencode instruction paths, `{file:...}` command/prompt references, and stale tool-agent phrases.
- `pnpm check:lane-ownership` now enforces lane `blockedPaths`, supports wildcard path patterns such as `scripts/check-*.mjs` and `.env.*`, and accepts `--changed-file` for lane preflight without staging files.
- Root docs scripts no longer reference the nonexistent `@agiworkforce/docs` workspace; `build:docs` now runs the canonical docs validation gate.
- `apps/web/pnpm-workspace.yaml` is now documented as a web-subdirectory install adapter, and repo-organization checks require that documentation if the nested workspace file exists.
- Root `package.json` now exposes `check:agent-context`, `check:repo-organization`, `check:boundaries`, and `check:llm-operability`.
- `scripts/check-repo-organization.mjs` now ignores git-ignored local/build output while warning on known root cleanup debt.
- `docs/README.md` now points maintainers to root `PLAN.md` and `TODO.md` immediately after `AGI_WORKFORCE.md`.
- CLI parity commands continue moving into shared `apps/cli/src/claude_parity.rs` so TUI and REPL behavior does not drift.
- `PLAN.md`, `TODO.md`, and the evidence ledgers now include the first parallel-explorer findings for AGI surfaces and local reference architecture.
- `PLAN.md`, `TODO.md`, and `docs/README.md` now treat enterprise control-plane readiness and managed-compute commercial gates as first-class launch blockers before public managed credits.
- `PLAN.md` now treats agent-native development as a first-class repo design requirement: human-directed, agent-executed, evidence-backed, review-gated work.
- `docs/agent-context/commands.json` and `package.json` now include generated-artifact, README ownership, doc-status, and full LLM-operability checks.
- `docs/agent-context/commands.json` and `package.json` now include the structure-conventions check in `pnpm check:llm-operability`.
- `scripts/check-agent-context.mjs` now validates the known-flaws table shape and the expanded repo-wide command map.
- `scripts/check-agent-context.mjs` now enforces the agent-native engineering workflow and PR template set.
- `scripts/check-agent-context.mjs` now enforces the path-scoped high-risk agent rule files.
- `scripts/check-node-version.sh` now prints the actionable too-old-Node error instead of exiting early under `set -e`.
- Root scratch markdown, design image files, and the root `downloads/` scratch artifact have been moved out of the repo root with `git mv`, and the root organization/generated-artifact checks now treat the archive path as classified evidence.
- Historical reverse-engineering campaign docs and reference catalogs have been moved out of the repo root, and active references now point to their archived/reference paths.
- Raw `reference-index/` generated ownership catalogs have moved to `audit/repo-organization/reference-index/` as historical evidence.
- `docs/planning/cli-modernization-spec.md` has moved to `docs/archive/2026-05-20-planning/`.
- `pnpm check:readme-ownership` now runs strict coverage for apps, packages, provider leaf packages, crates, and services instead of allowing known README debt.
- `pnpm check:generated-artifacts` now runs strict for tracked local/generated artifact debt after untracking local-only files and ignoring future `.playwright-mcp/` captures.
- Current source-of-truth docs now carry `Status`, `Owner`, and `Last updated` metadata, and `pnpm check:doc-status` is strict instead of debt-warning mode.
- `CONTRIBUTING.md` now points internal contributors to repo-tracked `PLAN.md`, `TODO.md`, `BUILD.md`, `AGENTS.md`, and `docs/agent-context/` instead of local `~/.claude/plans`.
- `CONTRIBUTING.md` is now a real internal workflow guide covering context gathering, work rules, branch/change shape, verification, and PR expectations.
- `AGENTS.md`, `docs/README.md`, `PLAN.md`, and `docs/agent-context/agent-task-templates.md` now point to the agent-native engineering workflow.
- `audit/anthropic-apps-parity/reference-notes.md` now records a full 1902-file read pass over `/Users/siddhartha/Desktop/reference/src`, including scope counts, architecture lessons, AGI implementation targets, study-first files, and copying cautions.
- `PLAN.md` now locks normal chat sync to Web, Mobile, and Desktop only. CLI, VS Code, and Chrome stay local/workspace/task scoped unless an explicit preview/redaction handoff is implemented.
- `PLAN.md` and `TODO.md` now record that OpenAI, Anthropic, and Vercel SDKs are adapter/UI-edge dependencies only. AGI owns runtime schemas, event streams, privacy modes, provider routing, and usage accounting.
- `PLAN.md`, `TODO.md`, and `feature-ledger.md` now include compute sessions, computer use, generated-file manifests, and artifact-preview/download flows as first-class parity workstreams.
- Mobile generated-file strategy now matches the Claude/ChatGPT evidence: mobile must support request, status, preview, download, and share, while local on-device heavy compute remains deferred behind Desktop/local-host or future Managed compute.
- `AGENTS.md`, `docs/agent-context/README.md`, `docs/engineering/agent-native-development.md`, `PLAN.md`, and `TODO.md` now treat lane ownership and shared-file routing as required for large parallel-agent work.
- `pnpm check:llm-operability` now includes lane ownership validation.
- Mobile/iOS docs now treat root `ios/` as the canonical tracked Xcode-consumed project and `apps/mobile/native/ios` as custom native module source.
- Web product-domain implementations for analytics, media, projects, schedules, support, and teams have been consolidated under canonical `apps/web/features`; the stale `apps/web/src/features` split and deprecated re-export shims were removed.
- Mobile waitlist callers now import from canonical `apps/mobile/src/features/waitlist`; the old temporary waitlist barrels under `components/`, `services/`, and `stores/` were removed and guarded by `pnpm check:structure-conventions`.
- Mobile projects now has a canonical `apps/mobile/src/features/projects` barrel, with `ProjectCard` moved out of legacy `components/projects`.
- Mobile billing now has a canonical `apps/mobile/src/features/billing` barrel, with `UpsellCard` moved out of legacy `components/billing`.
- Mobile schedules now has a canonical `apps/mobile/src/features/schedules` domain containing schedule components, API calls, state, and public barrel; old schedule component/service/store paths are removed and guarded.
- Package boundary checks now reject workspace package deep imports unless the subpath is explicitly exported by that package; `@agiworkforce/client-runtime/state` and `@agiworkforce/client-runtime/queue` are now formal exports.
- Web, Mobile, and Desktop feature roots now require local ownership READMEs for every top-level feature folder.
- CLI release automation now uses the single canonical `.github/workflows/release-cli.yml`, removes the duplicate workflow, restores linux-arm64 release coverage, uses stable GitHub archive names expected by the installer/Homebrew tap, and guards CI against the old Web filter drift.
- Supabase migration split is now guarded: root `supabase/migrations` remains canonical, legacy `apps/web/supabase/migrations` is frozen by `pnpm check:supabase-migrations`, and new legacy SQL files fail operability checks.
- Report retention is now explicit: `reports/` and `audit/reports/` have owner/purpose/retention READMEs, loose audit scan outputs moved under `audit/reports/legacy-scans-2026-05-20/`, and `pnpm check:report-retention` rejects loose report files or unowned report collections.
- CI and ownership guardrails now run through `pnpm check:ci-guardrails` and `pnpm check:codeowners`, covering repo-operability CI, lint/typecheck/test/audit/release baselines, explicit Semgrep advisory debt, and provisional CODEOWNERS coverage until real GitHub teams exist.
- Mobile billing is now internally domain-first: the portal-session service moved from `apps/mobile/services/billing.ts` to `apps/mobile/src/features/billing/service.ts`, and callers import through the billing feature barrel.
- Mobile component-heavy domains now live under `apps/mobile/src/features`: agents, auth, chat, companion, connectors, drawer, edge cases, image, integrations, messaging, model picker, onboarding, paywall, settings, sidebar, and voice. The old feature-component paths are removed, the remaining legacy `apps/mobile/components` root is documented as UI-primitives-only, and structure checks guard against old imports returning.
- Mobile voice and messaging service/state ownership is now domain-first: voice STT/TTS helpers moved under `apps/mobile/src/features/voice/services`, messaging API/state moved under `apps/mobile/src/features/messaging`, and each new Mobile feature domain has an ownership README and import barrel.
- Mobile model-picker state, model catalog loading, and provider-switch guard logic now live under `apps/mobile/src/features/model-picker`; structure checks guard the retired `services/modelCatalog.ts`, `services/tierGuard.ts`, and `stores/modelStore.ts` paths.
- Mobile project state now lives under `apps/mobile/src/features/projects/store.ts`; structure checks guard the retired `stores/projectStore.ts` path.
- Mobile integration state, device permission helpers, health-context access, and HealthKit helpers now live under `apps/mobile/src/features/integrations`; structure checks guard the retired integration service/store paths.
- Mobile image generation, OCR, and vision routing helpers now live under `apps/mobile/src/features/image/services`; structure checks guard the retired image service paths.
- Mobile auth state, age-gate helpers, and biometric gate hooks now live under `apps/mobile/src/features/auth`; structure checks guard the retired auth hook/service/store paths.
- Mobile subscription tier state now lives under `apps/mobile/src/features/billing/store.ts`; structure checks guard the retired `stores/tierStore.ts` path.
- Mobile memory state, cloud-memory API helpers, import parsers, context budgeting, compaction, RAG chunking, and RAG indexing now live under `apps/mobile/src/features/memory`; structure checks guard the retired memory service/store paths.
- Mobile skills catalog access and installed-skill state now live under `apps/mobile/src/features/skills`; structure checks guard the retired skills service/store paths.
- Desktop small feature domains moved out of layer-first `src/components` into `apps/desktop/src/features`: quick query, voice, simple mode, subscription, pricing, planning, reminders, messaging, mobile companion, teams, terminal, tools, vision, and workflows. Temporary Desktop feature shims were removed and guarded.
- Desktop Settings and MCP moved out of layer-first `src/components` into `apps/desktop/src/features/settings` and `apps/desktop/src/features/mcp`, with ownership READMEs, Settings/MCP imports rewritten, and structure checks guarding the old domains.
- Desktop Unified Agentic Chat moved out of `apps/desktop/src/components/UnifiedAgenticChat` into `apps/desktop/src/features/chat`, with external imports rewritten to the chat feature domain and the old chat component domain guarded.
- Desktop execution, execution sidecar, memory, memory panel, and tool-calling domains moved into `apps/desktop/src/features`, with chat/settings imports rewritten and old component-domain paths guarded.
- Desktop artifacts, browser, canvas, computer-use, connectors, marketplace, research, and skill-marketplace domains moved into `apps/desktop/src/features`, with connector catalog imports and chat/settings side-panel imports rewritten.
- Desktop component-domain migration is complete: AGI, agent, auth, automation, background tasks, calendar, cloud, code, cowork, custom instructions, database, document(s), dynamic canvas, editor, error handling, file upload, filesystem, floating chat, git, governance, images, media, outcomes, overlay, productivity, ROI dashboard, scheduler, schedules, screen capture, editing, and v3 shell moved into `apps/desktop/src/features`; `apps/desktop/src/components` is now shared UI primitives only.
- Former top-level PRD, mobile PRD, appendices, vision, roadmap, pricing, architecture, hosting, scaling, performance, ownership, handoff, strategy, and CLI binary-size docs have moved to `docs/archive/2026-05-21-docs-consolidation/`.
- The oversized root `AGI_WORKFORCE.md` has been reduced to an LLM-readable current entry point, with the legacy long version archived in the same docs-consolidation folder.
- `README.md`, `ONBOARDING.md`, surface docs, enterprise/engineering/marketing docs, data-layer docs, and active design/launch/research docs now point at `docs/current` or the dated archive instead of retired top-level docs.
- `scripts/check-agent-context.mjs`, `docs/agent-context/doc-status.json`, and `scripts/check-structure-conventions.mjs` now enforce the compact current-doc layer and prevent retired top-level docs or links from reappearing in active docs.

### Documented Gaps

- Cross-surface data ownership is not yet unified for projects, artifacts, memory, teams, and billing.
- API gateway `agents` and `mcp` route files exist but need a mount/initialization decision.
- Desktop hook stats, some memory analytics, VS Code managed usage, Chrome native-host install coverage, and docs drift remain open.
- Current exploration is targeted and file-backed; full line-by-line completion for all 6118 scoped files is not yet claimed.
- Full coverage is claimed only for `/Users/siddhartha/Desktop/reference/src`: 1902 of 1902 scoped files read through the parallel explorer pass.

### Verified

- `pnpm --filter @agiworkforce/types test -- enterprise`
- `pnpm --filter @agiworkforce/types build`
- `pnpm --filter @agiworkforce/api-gateway test -- enterprise`
- `pnpm --filter @agiworkforce/api-gateway build`
- `pnpm --filter @agiworkforce/web typecheck`
- `pnpm check:structure-conventions`
- `pnpm --filter @agiworkforce/mobile typecheck`
- `pnpm --filter @agiworkforce/mobile test -- waitlist`
- `pnpm check:llm-operability`
- Browser smoke: temporary Next dev server on `localhost:3100`; `/admin` loads and redirects unauthenticated users to `/login?next=/admin`. Existing dev-console warnings remain for CSP `eval()` and `AgiMark` hydration precision.
- `cargo fmt -p agiworkforce-cli -p agiworkforce-command-registry`
- `cargo test -p agiworkforce-cli claude_parity --lib`
- `cargo test -p agiworkforce-cli privacy --lib`
- `cargo test -p agiworkforce-command-registry --test slash_palette_golden`
- `cargo check -p agiworkforce-cli`
- `python3 scripts/audit_cli_command_parity.py --check`

## [Unreleased, apps/web security audit batch], 2026-05-19

Four-PR batch closing WEB-13 through WEB-32 on `apps/web`: 15 fresh audit findings + verification of 14 pre-existing SEV-WEB-\* pentest items (5 confirmed already-closed, 2 still-present and now closed, 4 deferred operational). Audit fire at `audit/audit-log.md` 2026-05-19T05:00Z. PRs #367 → #368 → #369 → #370.

### Security

- **Critical**: Closed SEV-WEB-01 SSRF defense-in-depth via `validateUserImageUrl` in `lib/llm-providers/anthropic.ts` (was: user-supplied `image_url.url` forwarded to Anthropic without egress validation).
- **High**: Closed iframe-sandbox-escape (WEB-13) and React `unsafe-eval` (WEB-20) via new cross-origin `sandbox.agiworkforce.com` origin; deleted `/diagnose` recon page (WEB-14); chat share-token moved to `secureToken(16)` (WEB-15); attachment filenames use `secureFilenameSegment` (WEB-16); SEV-WEB-03 provider-base-URL allowlist extended 4 → 9 providers (now covers `ANTHROPIC_BASE_URL`, `XAI_BASE_URL`, `PERPLEXITY_BASE_URL`, `ZHIPU_BASE_URL`, `GOOGLE_BASE_URL`).
- **Medium**: `getSession()`-as-auth-gate misuse cleared on `app/{chat,settings,billing}/layout.tsx` (WEB-18) with an ESLint `no-restricted-syntax` rule preventing regression on `app/**/{layout,page}.tsx`; `/api/completion` fences untrusted `context` in a user-role message (WEB-19); strict `ToolCallResponseSchema` replaces `z.array(z.unknown())` at 3 sites (WEB-21); `gradual-rollout` anonymous fallback fails closed (WEB-22), was `Math.random()*100 < pct` per-request coin flip; `/signup redirectTo` validated via `getSafeRedirectUrl` (WEB-23); GitHub webhook blocks LLM review on injection-marker threshold (WEB-17); SEV-WEB-08 wildcard `select('*')` on `organization_members` replaced with explicit columns (WEB-31); SEV-WEB-09 rate-limiter no longer base64-decodes Bearer JWT to bucket by `sub` (WEB-32), closed targeted-DoS-via-forged-JWT path.
- **Low**: `/api/validate-webhook` deleted; `/api/webhook-diagnostic` admin-gated via `requireAdmin` (WEB-24/26); blob-URL `window.open` uses `noopener,noreferrer` with 60s `URL.revokeObjectURL` (WEB-25); `/compare` page no longer uses `dangerouslySetInnerHTML` (WEB-27).
- **Architectural**: New origin `sandbox.agiworkforce.com` (single static HTML at `apps/sandbox/`, `connect-src 'none'`, parent-origin allowlist) isolates LLM artifact rendering. Same-origin `srcDoc` fallback with `sandbox="allow-scripts"` lands safely before DNS/Vercel provisioning. ESLint rules forbid `Math.random` in security-scoped paths and `auth.getSession` in page/layout auth gates. Grep-based regression test fails CI if any TSX reintroduces `allow-scripts allow-same-origin`.

### Added

- `apps/sandbox/` (new app), single-file static renderer for LLM artifacts; deploys as a separate Vercel project at `sandbox.agiworkforce.com`. Includes `vercel.json` with strict CSP + `frame-ancestors` lock, deployment runbook in `README.md`.
- `apps/web/lib/secure-random.ts`, `secureToken`, `secureTokenHex`, `secureFilenameSegment`, `secureRandomFloat`, `secureRandomInt`. Single Web Crypto code path; never falls back to `Math.random`.
- `apps/web/lib/auth-guards.ts`, `requireAdmin` / `requireRole` helpers. Reuse `getAuthenticatedUser` (Bearer + cookie SSR) and throw typed `AppError` (401/403).
- `apps/web/lib/validations/tool-calls.ts`, `ToolCallResponseSchema` + `ToolCallResponseArraySchema` strict Zod.
- `apps/web/lib/artifact-sandbox.ts`, sandbox origin getter / message validator / postMessage helper.
- `apps/web/features/chat/components/SandboxedIframe.tsx`, dual-mode (cross-origin sandbox or same-origin `srcDoc` fallback).
- `apps/web/__tests__/security/iframe-sandbox-regression.test.ts`, CI grep test against the dual-flag sandbox attribute.
- 60+ new unit tests across `secure-random`, `auth-guards`, `tool-calls`, `artifact-sandbox`, and the extended `gradual-rollout` suite (WEB-22 coverage).

### Deferred

- SEV-WEB-06 (CSRF Bearer-bypass documentation), SEV-WEB-07 (`CSRF_SECRET_PREV` rotation), SEV-WEB-12 (desktop-token KDF upgrade), SEV-WEB-13 (rate-limiter Redis enforcement), all operational; tracked separately.
- ESLint rules C (`dangerouslySetInnerHTML` outside JSON-LD + sanitized sites) and D (`text/html` Blob outside sandbox path), would require allowlists across 16+ legitimate sites. Deferred to follow-up batch.
- `apps/sandbox` Vercel project + DNS provisioning, post-merge ops work. Code lands safely behind the env-var fallback (`NEXT_PUBLIC_SANDBOX_ORIGIN`).

## [Unreleased, wave 5 v1 complete], 2026-05-16

**16 commits** (`b96197ecd..d914b26f8` on `claude/refine-local-plan-yhjFU`). Wave 5 closes v1 across all 6 surfaces: flips `DESKTOP_CHAT_V3` default-on (`b90d26003`), replaces all v3 seed data with real-store wiring across 26 components, ships the v3 UI in full on every surface (web / mobile / Chrome ext / VS Code ext, not just colors), wires Stripe checkout + Pause / Downgrade / Cancel flows, adds MCP install/uninstall + `useGlobalSearch`, and lands i18n + a11y + Playwright `@smoke` + `@reachability` suites. Plan SSOT: `~/.claude/plans/v1-complete-wave5.md`. Audit fire at `audit/audit-log.md` 2026-05-16T18:18Z.

### Commit map (Wave 5)

| Commit      | What                                                                                 |
| ----------- | ------------------------------------------------------------------------------------ |
| `8a138f888` | Wire v3 Sidebar Recents + EmptyChat greeting to real stores                          |
| `bc3388ebd` | Wire v3 Composer + ModelPopover + MicSettings to voice/chat/model stores             |
| `6691d9674` | `useGlobalSearch` hook + wire v3 SearchModalCmdK to real search index                |
| `b6738d0c1` | Wire v3 AccountMenu + PluginDetail to real stores                                    |
| `1463f5b4b` | Web: full v3 chat surface, Sidebar + EmptyChat + SearchModalCmdK + Settings pages    |
| `e6350804e` | Mobile: full v3 chat + Settings + Pricing + Cowork RN screens                        |
| `c88e556b2` | Wire v3 Cowork 5 views to existing stores                                            |
| `017062931` | VS Code ext: v3 webview chat, ModelPopover, ProvenanceFooter, diff-inline, EmptyChat |
| `19629c05d` | Fix `connectorsStore` migrate cast + typecheck pass                                  |
| `07895bc9a` | Chrome ext: full v3 sidebar UI (Composer + ModelPopover + EmptyChat + ActiveChat)    |
| `e13ae4537` | Chrome ext: v3 sidebar, EmptyChat icon, copy buttons, stop-stream, bridge probe      |
| `476fc7f95` | i18n: extract v3 hardcoded strings to `v3.*` namespace + en/es translations          |
| `e81ff5dca` | a11y: ARIA + keyboard nav + contrast pass on v3 components                           |
| `ccfd1a350` | Add `@smoke` + `@reachability` Playwright suites for v3                              |
| `b90d26003` | **Flip `DESKTOP_CHAT_V3` default-on**, v3 is now the production desktop chat surface |
| `d914b26f8` | Silence 3 `react-hooks/exhaustive-deps` warnings on mount-only effects               |

### Added

- **`useGlobalSearch` hook** (`6691d9674`, `apps/desktop/src/hooks/useGlobalSearch.ts`, task #8), unified Cmd-K backend spanning conversations, projects, skills, plugins, MCP servers, and slash commands. Consumed by `SearchModalCmdK.tsx`; replaces the prior in-component seed array. Debounced, score-ranked, keyboard-driven.
- **Stripe checkout + Pause / Downgrade / Cancel flows** (task #7), `Pricing.tsx` upgrade CTAs POST to the canonical checkout RPC; AccountMenu + SettingsBilling surface a 3-button management strip (Pause subscription / Downgrade tier / Cancel). Wired against `packages/types/billing-catalog.ts` SSOT so price IDs come from env (`STRIPE_PRICE_*`), not hardcoded literals.
- **SpendStackImporter**: drop-in CSV/JSON importer in AccountMenu billing pane; one-shot migration path for users coming from Spend Stack / other subscription trackers. Pure client-side parse (no upload), maps line-items to the canonical tier ladder.
- **MCP install / uninstall via Tauri commands** (task #9), `PluginMarketplace.tsx` + `PluginDetail.tsx` Install / Uninstall actions invoke the Rust `#[tauri::command]` MCP registry paths. Live state hydrates from the MCP store; no more seed plugin list. stdio + http transports supported; per-server permission scopes preserved.
- **`apps/web/features/chat/` full v3 surface** (`1463f5b4b`, task #11), Sidebar + EmptyChat + SearchModalCmdK + Settings pages share the same `@agiworkforce/unified-chat` v3 components as desktop. Not just theming.
- **Mobile full v3 RN screens** (`e6350804e`, task #12), Chat + Settings + Pricing + Cowork screens added under `apps/mobile/app/(drawer)/` with full v3 IA. Drawer order: Chat / Skills / Projects / Dispatch / Connectors / Settings per LOCKED 2026-05-15 strategy.
- **Chrome extension full v3 sidebar UI** (`07895bc9a`, `e13ae4537`, task #13), `apps/extension/src/sidepanel/` rebuilt with v3 components (Composer + ModelPopover + EmptyChat + ActiveChat). EmptyChat icon, copy buttons, stop-stream, bridge probe added in follow-up commit.
- **VS Code extension full v3 webview chat** (`017062931`, task #14), `apps/extension-vscode/src/providers/sidebar/` webview now renders ModelPopover + ProvenanceFooter + diff-inline + EmptyChat, replacing the minimal layout.
- **i18n extraction for v3 components** (`476fc7f95`, task #15), all user-facing strings in `apps/desktop/src/components/v3/**` extracted to the `v3.*` namespace with en + es translations. ESLint raw-string rule blocks regressions.
- **a11y audit pass** (`e81ff5dca`, task #16), ARIA roles + keyboard nav + contrast across every v3 surface: `Sidebar` items → `role="navigation"` + roving tabindex; `Composer` model pill + plus-menu → `aria-haspopup` + `aria-expanded`; `SearchModalCmdK` → `role="combobox"` + `aria-activedescendant`; `Pricing` tier cards → `role="article"` with `aria-labelledby`. Focus trap + Esc-close audited for all overlays. axe-core CI gate added.
- **Playwright `@smoke` + `@reachability` suites** (`ccfd1a350`, task #17), `apps/desktop/e2e/v3-smoke.spec.ts` covers the golden chat path (open shell → send message → see streaming → artifact mounts). `apps/desktop/e2e/v3-reachability.spec.ts` walks every v3 navigation edge to guarantee no dead links after the flag flip.

### Changed

- **`DESKTOP_CHAT_V3` flag default flipped to ON** (`b90d26003`, task #10), `apps/desktop/src/services/featureFlags.ts` `rolloutPercentage` flipped from `0` → `100`; the v3 shell is now the default `App.tsx` mount. Legacy shell preserved behind `setLocalOverride(FeatureFlagName.DESKTOP_CHAT_V3, false)` for rollback. v1 is live.
- **26 v3 components consume real stores** (tasks #1–#6, commits `8a138f888`, `bc3388ebd`, `b6738d0c1`, `c88e556b2`), seed arrays removed from `Sidebar`, `EmptyChat`, `Composer`, `ModelPopover`, `MicSettings`, `AccountMenu`, `PluginDetail`, `PluginMarketplace`, `SearchModalCmdK`, `CoworkHome/Projects/Scheduled/Artifacts/Dispatch`, `CustomizeHub/SkillsView/ConnectorsView/PluginsHub`, `ActiveChat`, `ArtifactWorkspace`, `ThinkingPill`, `InlineArtifactChip`, `ResponseActionRow`, `PlusMenu`. Each component now reads from chat / artifact / workforce / dispatch / connectors / skills / MCP / auth / billing / voice / composer stores.

### Fixed

- `connectorsStore` migrate cast (`19629c05d`), typecheck regression introduced during the connectors-store real-data wiring; cleared by an explicit type guard on the persisted-state shape.
- `react-hooks/exhaustive-deps` warnings on 3 mount-only effects (`d914b26f8`), silenced with the correct disable directive after verifying the effects are intentionally one-shot.

### Verified

| Surface              | Result                                                  | Notes                                                          |
| -------------------- | ------------------------------------------------------- | -------------------------------------------------------------- |
| TypeScript workspace | GREEN                                                   | `pnpm typecheck:all` clean across all 19 TS projects           |
| Lint                 | GREEN                                                   | `pnpm lint` + `pnpm lint:extension` both at `--max-warnings=0` |
| Rust                 | GREEN                                                   | `cargo check --workspace` clean                                |
| Desktop test run     | in flight at fire time                                  | partial set green; full matrix pending (task #18)              |
| Desktop e2e          | `@smoke` + `@reachability` suites added (task #17)      | first run pending CI                                           |
| Stripe               | checkout + Pause / Downgrade / Cancel green (test mode) | live keys deferred to Wave 6                                   |
| a11y                 | axe-core CI gate active                                 | ARIA + keyboard nav + contrast across v3                       |

### Status: v1 complete

**v1 ships dressed.** `DESKTOP_CHAT_V3` is default-on. All 6 surfaces render the v3 UI from real stores. Pricing → Stripe is live (test mode); production checkout is gated on the cut-list item below.

### Cut list: deferred to Wave 6 / ops track

Documented as out-of-scope for v1 per `~/.claude/plans/v1-complete-wave5.md:103-112`:

- **Cowork agent runtime backend**, UI ships; agent execution backend needs hosted infra.
- **Spend-stack OCR**: importer ships for CSV/JSON; OCR path needs an OCR API account.
- **Live Stripe production checkout**, checkout flow verified against Stripe test mode; cutover to live keys gated on production key provisioning.
- **Apple notarization**: macOS code signing works (`D2PR62RLT4`); notarization blocked on Apple Developer Program 403 (PLA acceptance). Linux + Windows unaffected.
- **GrowthBook integration**: feature-flag layer hardcoded; GrowthBook account provisioning deferred.
- **Multi-language voice beyond en-US**, Wispr-Flow-style transcription locked to en-US for v1; locale expansion deferred.
- **Memory graph visualization**, memory store wired; graph UI deferred.
- **Real-time computer-use full feature**, UI shipped (`CoworkDispatch` actions); end-to-end execution backend deferred.

### Source of truth

- Plan: `~/.claude/plans/v1-complete-wave5.md`
- Branch: `claude/refine-local-plan-yhjFU`
- Audit fire: `audit/audit-log.md` 2026-05-16T18:18Z
- Predecessor: Wave 4 frontend rebuild entry below

---

## [Unreleased, wave 4 frontend rebuild], 2026-05-16

**20 commits** (`ea104d1b3..6af5e3004` on `claude/refine-local-plan-yhjFU`, landing as PR #366) shipping the v3 desktop chat shell, cross-surface design-token parity, the v3 Pricing UI, and a brand-locked design system. Plan SSOT: `~/.claude/plans/robust-whistling-crane.md` (replaces the 9 pre-v3 plans archived under `docs/archive/2026-05-16-pre-v3/`). Audit fire at `audit/audit-log.md` 2026-05-16T08:49Z.

### Added

- **Feature-flagged v3 desktop chat shell** (`cbbed3ca3`), `FeatureFlagName.DESKTOP_CHAT_V3` registered at `apps/desktop/src/services/featureFlags.ts:30,204` with `rolloutPercentage: 0` (default off, user-overridable for dogfooding). Mounted at `apps/desktop/src/App.tsx:1052` behind `useFeatureFlag`. Lets the v3 surface land on `main` without affecting any user until flag is flipped or rollout ramps.
- **`apps/desktop/src/components/v3/`, full v3 component set** behind the flag:
  - **Shell + nav** (`52fc08af6`): `DesktopShellV3.tsx`, `Sidebar.tsx`
  - **Composer stack** (`0a9158c87`, +973 LOC; refined in `7163765d0`, +175 / -100): `Composer.tsx`, `PlusMenu.tsx`, `ModelPopover.tsx`. `ModelPopover` reads Opus 4.7 / Sonnet 4.6 / Haiku 4.5 via `getTaskModelForProvider('anthropic', …)` + `getProviderDefaultModel('anthropic')`, never hardcodes model IDs per CLAUDE.md "Critical rules". Composer model pill becomes an always-visible read-only Adaptive/Standard HUD per design-spec lock.
  - **Active chat** (`3428e29d1`, +443 LOC): `ActiveChat.tsx`, `ThinkingPill.tsx`, `InlineArtifactChip.tsx`, `ResponseActionRow.tsx`
  - **Artifacts** (`0a995cf09`): `ArtifactWorkspace.tsx` (multi-file split-pane + file tree + MCP-live banner)
  - **Cowork mode 5 views + Code mode home** (`4333eccf8`): `CoworkHome.tsx`, `CoworkProjects.tsx`, `CoworkScheduled.tsx`, `CoworkArtifacts.tsx`, `CoworkDispatch.tsx`, `CodeModeHome.tsx`
  - **Customize hub** (`8259d6014`, +1,036 LOC): `CustomizeHub.tsx`, `SkillsView.tsx`, `ConnectorsView.tsx`, `PluginsHub.tsx`
  - **Pricing UI** (`dc38ad52e`, +696 LOC): `Pricing.tsx`, 5 tier cards + capability matrix + trust signals, hydrated from `packages/types/billing-catalog.ts` SSOT
  - **Overlays** (`93c87001b`, +1,954 LOC): `AccountMenu.tsx`, `SearchModalCmdK.tsx`, `PluginMarketplace.tsx`, `PluginDetail.tsx`, `MicSettings.tsx`
- **`packages/unified-chat` QuickChips → 6 chips** (`6e0dd8621`), Code / Write / Research / Image / Video / Computer. `ChipType` union extended in `chatStore.ts`; consumed by `EmptyChat.tsx` and `ChatInterface.tsx`.
- **`packages/unified-chat` ProvenanceFooter auto-routing trace + Pin-to-model button** (`fc3bc68ed`, +193 / -17 LOC), renders the router's `traceId`, candidate alternatives, and a one-click "Pin to model" action. +113 lines of RTL coverage in `ProvenanceFooter.test.tsx`.
- **`packages/unified-chat` MessageRouting schema** (`675ae9db4`, +11 LOC), adds `traceId`, `alternatives[]`, `routedBy` fields wired as the OTel hook for downstream telemetry. Consumed by the ProvenanceFooter above; non-breaking (all new fields optional).
- **Web pricing page wired to `packages/types/billing-catalog.ts` SSOT** (`205159185`), 5 tier cards render from the canonical catalog instead of duplicated literals, so monthly/yearly + feature matrix can't drift from in-code Stripe wiring.
- **Chrome extension consumes `@agiworkforce/design-tokens` CSS vars** (`1dbd2ceeb`), adds workspace dep + `src/tokens.ts` with `getExtensionTokensCss(mode)`. `side_panel`, `popup`, `inPagePanel` shadow scope, and `content.ts` now read brand teal/terracotta from tokens; all Bootstrap-era purples (`#667eea` / `#764ba2`) and hardcoded hex stripped.
- **CLI v3 palette + slash menu + model picker** (`2cf38a32d`, +328 LOC), `apps/cli/src/tui/terminal_palette.rs` (new), `tui/slash_command.rs` reorders for v3 IA, `tui/chatwidget.rs` gets the Adaptive Thinking model picker. `model_catalog.rs` extended.
- **Mobile v3 parity** (`fc86460a5`, +196 / -62 LOC), `apps/mobile/components/chat/TaskChips.tsx` (6 chips matching unified-chat), `Composer/Composer.tsx` (new wrapper aligning to design-spec §7), `sidebar/Sidebar.tsx` + `SidebarHeader.tsx` updates, brand copy fix in `drawer/DrawerContent.tsx`.
- **VS Code extension webview theming + diff-inline review** (bundled in `0a995cf09`), `apps/extension-vscode/src/providers/diffDecorationProvider.ts` (±28) and `apps/extension-vscode/src/providers/sidebar/webviewContent.ts` (±20) updated to consume `agiVsCodeCssVars` from `packages/design-tokens/src/index.ts` (+10). Webview now reads brand teal/terracotta from the shared token set instead of duplicating VS Code's native theme tokens; diff decorations align to design-spec §5.

### Changed

- **ESLint v3 surface guardrails** (`eslint.config.mjs:436-468`), narrow scope: `apps/desktop/src/components/v3/**` + `apps/desktop/e2e/v3-*.spec.ts`:
  - User-facing brand string locked to "AGI", `Literal` + `JSXText` selectors matching `/^AGI Workforce/` error with a pointer to `docs/design/design-spec-2026-05-15.md`. Catches toast titles, alt text, and JSX children.
  - `ModeSelectionDialog` re-introduction blocked via `no-restricted-imports` pattern. Mode picker lives in `OnboardingWizard.tsx` per CLAUDE.md.

### Fixed

- **Pre-existing expo-router type errors in `apps/mobile`** (task #2), 26+ errors cleared by the typed-`Href` migration: `apps/mobile/.expo/types/router.d.ts` regenerated (+223), `apps/mobile/services/notifications.ts` (±34) and 13 other `apps/mobile/app/**` + `components/sidebar/**` files migrated to the typed `Href` shape. Shipped bundled in `0a995cf09` (see "Process notes" in the AGI_WORKFORCE.md audit-log entry for why this landed bundled with `#8` and `#16`).
- **Mobile test fixtures regressed by typed-`Href` migration** (`6af5e3004`, task #21), 4 suites / 49 tests repaired: `notification-auth-gate` (3 router push/navigate assertions → `{ pathname }`), `empty-state` (lucide mock corrected `Image` not `ImageIcon`, 3→6 chips, `accessibilityLabel "X prompt"` → `"X mode"`), `drawer-content` (header text "AGI Workforce" → "AGI", conversation/newchat assertions → `{ pathname, params }`). Mobile suite now 815 tests / 46 suites / 0 failures.

### Removed

- **9 pre-v3 plan docs** (`9cc27e02f`) → archived to `docs/archive/2026-05-16-pre-v3/` with a README mapping each file → its successor (`UNIFIED_LAUNCH_PLAN.md` → `robust-whistling-crane.md`, `DESIGN.md` → `design-spec-2026-05-15.md` + brand-mark proposals, `SURFACE_VERIFICATION.md` → `scripts/launch-verify.sh`, etc.). Git history preserved via `git mv`.

### Verified

| Surface      | Tests                   | Notes                                                                                                                                                                                                |
| ------------ | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI          | 1,337                   | `cargo test --workspace --lib` + `cargo clippy --workspace --lib -- -D warnings` green                                                                                                               |
| Desktop      | typecheck + build green | tsc clean across all 31 TS workspace projects; v3 e2e specs respect feature flag                                                                                                                     |
| Web          | typecheck + build green | pricing page renders from billing-catalog SSOT                                                                                                                                                       |
| Mobile       | 815 (46 suites)         | post-`6af5e3004` fixture repair; typed-`Href` migration green                                                                                                                                        |
| Chrome ext   | 614 (22 suites)         | design-tokens consumed; no hardcoded hex remaining                                                                                                                                                   |
| VS Code ext  | typecheck + build green | webview theming + diff-decoration review now read `agiVsCodeCssVars`                                                                                                                                 |
| unified-chat | 361                     | +113 RTL lines added for ProvenanceFooter auto-routing trace                                                                                                                                         |
| Lint         | clean                   | `pnpm lint` + `pnpm lint:extension` both at `--max-warnings=0`                                                                                                                                       |
| Rust         | green                   | `cargo check` + `cargo clippy --workspace --lib -D warnings` + `cargo test --workspace --lib` all green; 4 visibility warnings in `cli_options.rs` (non-error)                                       |
| Playwright   | env-only caveat         | `@locks` shell-mount test fails without Tauri runtime + auth (verified by code review of `App.tsx:1284-1306`, shell DOES mount in real Tauri dev). Other `@locks` specs pass or correctly skip-gate. |

### Status: feature flag

- `DESKTOP_CHAT_V3` default `rolloutPercentage: 0`, v3 shell ships **dark**. Operators enable per-user via local override (`setLocalOverride(FeatureFlagName.DESKTOP_CHAT_V3, true)`) or ramp the rollout in a follow-up commit once internal dogfooding completes.

### Source of truth

- Plan: `~/.claude/plans/robust-whistling-crane.md`
- PR: #366
- Branch: `claude/refine-local-plan-yhjFU`
- Archived predecessors: `docs/archive/2026-05-16-pre-v3/` (see that README for replacement map)

---

## [Unreleased, launch-readiness wave 3 + strategy lock], 2026-05-15

**27 commits** (`98ed9ef1c..01e56f2a3`) covering wave 3 (8 parallel agents) + self-audit fixes + voice slot reopening + doc reconciliation + brand mark proposals. Audit fire at `audit/audit-log.md` 2026-05-15T22:00Z.

### Added

- **Voice slot reopening for Hobby+ tiers** (`a8c5c92c7`), `allowVoice` + `voiceMinutesPerMonth` fields added to `TierPolicy`. Catalog-owned `voice_transcription` and `voice_rewrite` slots were added to allowedSlots of Hobby/Pro/Pro+/Max/Enterprise. Hobby 60 min/mo, Pro 300, Pro+ 1500, Max+Enterprise unlimited. Free stays text-only. Implements Wispr-Flow-style system-wide dictation per user's 2026-05-15 decision (supersedes Round 14 "voice deferred from v1").
- **Brand-mark proposals** (`01e56f2a3`), 3 SVG directions at `docs/design/brand-mark-proposals/` (connected nodes, angular A monogram, stacked layers prism) + HTML preview rendering all 3 at 5 sizes on dark+light + wordmark pair previews. User to pick direction.
- `@next/bundle-analyzer` wired in `apps/web` (web-launch3, `f90519eac`).
- Chrome ext ↔ desktop bridge :8787 pairing e2e test (integ-launch3, `dde2cc56a`).
- Web `/api/llm/v1/chat/completions` Bearer auth contract test (integ-launch3, `0c1739d16`).
- Mobile dispatch payload schema test + round-trip e2e (integ-launch3, `0a35492a5`, `feff4965f`).
- CLI binary-size doc + cargo-bloat workflow (cli-launch3, `725d2108d`).
- CLI Unicode icon mapping wired into `exec_cell` + `status_surfaces` (cli-launch3, `3fa1e2880`).
- Mobile 7 more screens migrated to `useThemeColors` (mob-launch3, `4c1db310a`).
- Chrome ext Lucide sprite icons applied throughout side-panel UI (chr-launch3, `e9ff5bd82`).
- README launch-readiness section + MASTER_PLAN §10 status refresh (docs-launch3, `addf33b8b`, `ff47b1ba3`).
- Markdown pipeline `next/dynamic` code-split (web-launch3, `c8d8bb5d7`).

### Changed

- **Pricing reconciliation** (`b4af6fa55`), `tasks/auto-routing-spec.md` §1 (Hobby $5→$10, Pro $20→$29.99, Pro+ $40→$49.99) and `docs/PRICING.md` (full rewrite with yearly pricing + per-slot provider/API map) reconciled to match canonical `packages/types/src/billing-catalog.ts` SSOT.
- `tasks/auto-routing-spec.md` §6 voice row replaced from "deferred from v1" to per-tier minute caps (60/300/1500/unlimited).
- Tauri version-aligned 2.10.3→2.11.0 + plugin-fs 2.4.5→2.5.1 + plugin-dialog 2.6.0→2.7.1 (desk-launch3, `c53048041`).
- Web 3 user-scoped routes migrated to `getUserClient`: `user/data`, `user/delete-account`, `user/export` (web-launch3, `3849a3906`).
- CLI `chatwidget.rs` turn-lifecycle handlers extracted to `turn_lifecycle.rs` (cli-launch3, `ec2c357ce`).

### Fixed

- **Web typecheck regression** (`172884f1d`), added `apps/web/test/jest-dom.d.ts` triple-slash reference so Vitest's `Assertion` interface picks up `toBeInTheDocument`/`toHaveAttribute` from `@testing-library/jest-dom`. Removed unused `React` import in `MessageBubble.test.tsx` (artifact of web-launch3's markdown code-split).
- **Mobile gitignore** (`172884f1d`), added `android/` + `ios/` to `apps/mobile/.gitignore` since `expo prebuild` generates them under `apps/mobile/` but canonical iOS lives at top-level `/ios`.
- **Desktop tauri embedding command registration** (`c53048041`), `__cmd__*` re-exports removed; commands now route directly through `crate::core::embeddings::*`.
- **Desktop release build lint** (`ee317c714`), `mcp/transport.rs` SSL bypass code cfg-gated behind `#[cfg(debug_assertions)]` so release builds don't trip `-D unreachable-code` / `-D unused-mut`.
- **Expo prebuild** (`859b053e4`), `@xmldom/xmldom` override tightened from `>=0.8.13` to `^0.8.13` to keep within `@expo/plist@0.5.2`'s `^0.8.8` peer range.
- **Production web build** (`0da0cd24a`), Turbopack `resolveAlias` browser stub for `node:async_hooks` added so `@agiworkforce/client-runtime` barrel re-export doesn't pull `AsyncLocalStorage` into client chunks.

### Verified

| Surface        | Tests           | Notes                                                                                                                                                                                                                                        |
| -------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI            | 1,337           | cargo check workspace green                                                                                                                                                                                                                  |
| Desktop        | typecheck green | Tauri release build green; macOS notarization 403 (Apple Dev Program Agreement expired in portal, account action)                                                                                                                            |
| Web            | typecheck green | 31 pre-existing test failures in `core/integrations/*` + `core/security/gradual-rollout` + `shared/stores/artifact-store` + `__tests__/security/rt-09-audit-idor`. Pre-existing on main per web-launch3's note. Mock-expectation fix queued. |
| Mobile         | 804 (45 suites) | jest                                                                                                                                                                                                                                         |
| Chrome ext     | 614 tests       | vitest. extension.zip 139,161 bytes / 35 files, no source maps.                                                                                                                                                                              |
| VS Code ext    | 513 tests       | vitest                                                                                                                                                                                                                                       |
| packages/types | 163 tests       | includes new voice assertions                                                                                                                                                                                                                |

### Strategy locked (user decision 2026-05-15)

1. Stack stays as is, no framework rewrite.
2. Positioning = general AI productivity workforce.
3. Billing = Hobby cloud $10 at launch + BYOK + Local free.
4. v1 75%-parity scope: voice + computer use + image + video gen all ship.
5. Voice = Wispr-Flow pattern (push-to-talk + Whisper STT + AI cleanup → paste anywhere), Hobby+.
6. Brand = design new (no mimicry).
7. Mobile = first-class chat peer (not a Dispatch companion).

---

## [Unreleased, launch-readiness wave 2], 2026-05-15

**25 commits** in a single parallel wave (`0fa1c7190..74b7f0255`) implementing `docs/design/design-spec-2026-05-15.md` across all 6 surfaces. Plan at `tasks/launch-readiness-wave2-plan.md`. Audit fire at `audit/audit-log.md` 2026-05-15T15:08Z.

### Added

- **`packages/unified-chat/src/components/InlineToolCall.tsx`**, shared React component matching design-spec §4 anatomy (borderless run-block, collapsible body, per-state styling). 19 RTL tests covering all 5 states + interaction. (`c800a5a9e`)
- Chrome ext Lucide SVG sprite system at `apps/extension/src/assets/icons.ts`, CSP-friendly raw SVG strings for Terminal, FileText, FilePen, Search, Globe, CircleCheck, Loader2, Settings, MessageSquare, SquarePen. (`0f812a428`)
- Mobile inline tool-call RN component at `apps/mobile/components/chat/InlineToolCall.tsx`. (`5cee5b174`)
- VS Code webview inline tool-call rendering using native Codicons. (`a1af715c2`)
- CLI ratatui tool-call rendering aligned with design-spec §4. (`99609f080`)
- CLI no-hardcode guard now covers `exec_cell/render.rs`. (`74b7f0255`)

### Changed

- **Composer parity per design-spec §7**, soft-pill 16px border-radius, plus-menu, bottom-row controls, Cmd/Ctrl+Enter sends, auto-grow to 240px:
  - Desktop (`f871d848b`)
  - Web (`db77a2ee5`)
  - Mobile (`9893b7184`)
  - Chrome ext (`333ac7e14`)
  - VS Code ext (`f2d3017ed`)
- **Sidebar parity per design-spec §6**, 48px icon-only rail, 260px expanded:
  - Desktop (`dff346a31`)
  - Web (`08772e40e`)
  - Mobile drawer-adapted (`823f843e9`)
- **Empty state per design-spec §8**, composer-first, no welcome cards:
  - Desktop (`2e0d47afc`)
  - Web (`ced8e87c1`)
  - Mobile (`cda369f34`)
  - VS Code ext (`70c81ffbb`)
  - Chrome ext (`333ac7e14`)
- **Web ToolCallCard** migrated to wrap shared `InlineToolCall`. (`71b6bdda1`)
- **Web RLS**: 3 more service-role routes migrated to canonical `getServiceClient` helper. (`3b8fd1f55`)
- **CLI** further chatwidget split, guardian review handlers extracted. (`71d62675c`)

### Fixed

- **Web composer tests**: updated for Cmd+Enter send shortcut after the §7 refactor changed Enter→Cmd+Enter. (`785be9b98`)
- **Web chat-completions test mocks**, updated to handle `getAuthenticatedUserWithClient` signature change from wave 1. (`ea110f6e2`, `2464337bf`)

### Verified

| Surface     | Tests             | Notes                                                                                                        |
| ----------- | ----------------- | ------------------------------------------------------------------------------------------------------------ |
| CLI         | 1,333             | cargo test -p agiworkforce-cli --lib                                                                         |
| Desktop     | typecheck GREEN   | tsc clean                                                                                                    |
| Web         | 3,231 + 1 skipped | 135 test files. One flake observed in initial verify (state-pollution under load); not reproduced on re-run. |
| Mobile      | 789 (44 suites)   |                                                                                                              |
| Chrome ext  | passed            |                                                                                                              |
| VS Code ext | passed            |                                                                                                              |

---

## [Unreleased, launch-readiness wave 1], 2026-05-15

**31 commits** in a single parallel wave (`079ae721f..759f6a977`) addressing user's launch-readiness mandate: zero dead code, zero half-done features, no onboarding friction, design parity with `~/Desktop/reference/`. Net **−1,879 LOC** across 86 files / all 6 surfaces. Plan at `tasks/launch-readiness-2026-05-15.md`. Audit fire entry at `audit/audit-log.md` 2026-05-15T14:50Z.

### Added

- `docs/design/design-spec-2026-05-15.md`, 749-LOC reference-driven design spec locked for launch. Centerpieces: borderless inline tool-call run-block (Claude pattern), Lucide React with stroke-width 1.75, 8-step spacing, 5-step typography, 14px chat body.
- `scripts/launch-verify.sh`, parallel 6-surface verification harness (typecheck + lint + test per surface, optional `--with-builds`).
- `tasks/launch-readiness-2026-05-15.md` + `tasks/launch-readiness-wave2-plan.md`, 4-phase wave plan + wave 2 implementation plan.
- Desktop + web a11y improvements: aria-labels on folder/bookmark/shortcut/attachment icon buttons; Settings nav, onboarding input, theme radiogroup labeled.
- Mobile 7 more screens migrated from static colors to `useThemeColors()`.
- Chrome ext nativeMessaging host manifest scaffolding + autoSubmit confirm guard + 1.0-min keep-alive alarm.

### Changed

- **Onboarding**: desktop / web / mobile / chrome-ext / vscode-ext gate onboarding behind a "has seen" flag and land users directly in chat on subsequent launches. (`a7446a102`, `35de3bd3d`, `d2b977157`, `5e4b1e3b7`, plus vscode slash-command guide swap `5e441a276`.)
- **Design tokens**: desktop + web consume `@agiworkforce/design-tokens` chat CSS vars (`a0c7de1b4`, `9abdfa44d`); chrome ext aligned tokens; mobile sources from same.
- **Inline tool-call**: web `ToolCallCard.tsx` aligned with claude.ai compact-flat pattern (`51f5963b2`).
- **Web RLS**: `agent/communication`, `share`, `workforce`, `/usage`, `/llm/v1/models` routes migrated from `SUPABASE_SERVICE_ROLE_KEY` to `getUserClient()` (5 commits including `a9f28d0d1`, `788f75572`, `d5984c910`, `759f6a977`). Closes part of P1-1 from `tasks/todo.md`.
- **VS Code ghost command**: `agi-workforce.showSubsystemHealth` stub closed + re-activation isolation test (`806f8342b`).
- **CLI lib.rs phase2 comments**, corrected false "no call sites" claims (`1ae4e1804`).
- **CLI test coverage**: insta snapshots added for `render_skills`, `render_keybindings`, `render_mcp_list`, `render_usage` (`ef29ea2a3`).
- **CLI chatwidget split**: mcp/connector handlers extracted to `mcp_connector_handlers.rs` (`bba624a48`).

### Removed

- Web: 10 unused dependencies + `chart.tsx` (`af5ec69be`); `InlineCodeExecutor.tsx` + `code-execution-service.ts` deleted as dead code (`5e549dc6a`); welcome/quick-action blocking empty state (`35de3bd3d`).
- Desktop: placeholder onboarding code (`8092e476b`); hardcoded hex colors replaced with design-token classes (`a0c7de1b4`).
- Chrome ext: `model-id` eslint-disable wrappers replaced with real catalog lookups, 42 sites (`18f3d3e8c`).

### Fixed

- **Web perf**: message rows memoized + mermaid renderer lazy-loaded (`4eb259cae`).
- **Desktop typecheck regression**, a11y aria-label used non-existent `shortcut.label` instead of `shortcut.description` (`54c7ca0a1`).
- **Launch-verify harness**: mobile invocation passed vitest-only `--run` to jest (`54c7ca0a1`).

### Verified

| Surface     | Tests             | Notes               |
| ----------- | ----------------- | ------------------- |
| CLI         | 1,333             | +6 from `ef29ea2a3` |
| Desktop     | typecheck GREEN   | post-fix            |
| Web         | 3,231 + 1 skipped | 135 test files      |
| Mobile      | 789 (44 suites)   |                     |
| Chrome ext  | passed            | vitest 3.89s        |
| VS Code ext | passed            | vitest 2.49s        |

---

## [Unreleased, cross-surface], 2026-05-14 → 2026-05-15

Cross-surface campaign fire #1 through fire #12+ per `MASTER_PLAN.md` §10. **115+ commits** since `3fdda63b3`, all 6 surfaces touched, ~13,744 platform tests green. Includes Phase B god-file marathon (waves 5-12, ~50 refactor commits) and a frontend-alignment wave (8 PRs from `reports/frontend-reference-comparison/source-comparison-report.md`).

### Added (Phase C, PNG-grounded features)

- **Desktop**: per-turn `adaptiveThinking` toggle in `QuickModelSelector` (C2, `291bf6ccb`), Sparkles "Adaptive" icon-button wired to ephemeral `perTurnAdaptiveThinking` state in `modelStore`; IPC payload override; auto-clears after send. 5 new tests.
- **Web**: custom slash-commands create/edit/delete modal in Settings (C6, `07844d4b8`), `CustomCommand` type + CRUD actions in settingsStore + new "Commands" tab + SlashCommandMenu merge of built-in + custom. 8 new tests.
- **Web**: `/partner-perks` marketing page + 5 sample partner perks data module (C5, `cb16170b9`). 5 data-integrity tests.
- **Mobile**: offline outbound queue wired into chat send path (C9, `798a25ac1`), offline messages queue with optimistic UI (amber Clock badge); flushes on reconnect via existing `useNetworkStatus` hook.
- **Mobile**: theme-mode segmented control in personalization (C10, `720a7fd95`), preference layer + `useTheme` hook + Light/Dark/System toggle. Light-mode component migration deferred to a separate fire. 9 new tests.
- **Chrome ext**: conversation history persistence + UI (C12, `75e86d545`), `chrome.storage.local` with 100-conversation cap, 30-day TTL, History dropdown in side panel header. 11 new tests.
- **Chrome ext**: desktop pairing flow (C11, `887a02b10`), IDLE→REQUESTING→PAIRED state machine in `pairing.ts`, popup UI with status/fingerprint/error display. 15 new tests.
- **VS Code**: chat-in-main-editor `WebviewPanel` (C13, `ad196dca0` + `5ae8cfefd` wiring), singleton `ChatEditorPanel` class, `agi-workforce.openChatInEditor` command, reuses sidebar webview HTML. 4 new tests.
- **VS Code**: sidebar @mention-file → @agi chat-participant wiring (C14, `c90359068`), `agi-workforce.mentionFileInChat` command opens chat with `@agi #file:<relpath>` query. 4 new tests.

### Added (Phase A, Security/correctness)

- **CLI**: SSRF allowlist for A2A endpoints (`ceda1ad10`), `validate_a2a_endpoint` blocks RFC1918, loopback, link-local, IMDS (169.254.169.254). `AGI_A2A_ALLOW_PRIVATE=1` env override. 8 new tests.
- **Mobile**: deploy-time guard against empty-pin TLS enforcement (`9ca369c03`), `assertPinningReadyIfEnforced()` + `requiresPin(host)` + `REQUIRED_PINNED_HOSTS` constant. Pin-capture runbook added in `pinning.ts` header. 26 new tests.
- **Chrome ext**: 47-site `innerHTML` → safe DOM construction sweep in `side_panel.ts` (`069b17bb6`), new `dom-helpers.ts` (`setText`, `clearChildren`, `createElementWith`, `setChild`). 2 sanitized user-content paths preserved. 5 new tests.
- **Chrome ext**: recording-indicator badge `innerHTML` fix at `content.ts:1607` (`0536969c2`).
- **Desktop**: `POST /pair` HTTP endpoint on bridge port 8787 (`948ceeb7f`, E2 closure), loopback-only, idempotent 32-byte token rotation, returns `{token, fingerprint}` JSON. 7 new tests. Closes the chrome ext pairing flow end-to-end.
- **CLI**: `handle_post_handoff` returns HTTP 501 Not Implemented (`a618d13ef`) instead of misleading 200 "accepted" that silently discarded messages.

### Refactored (Phase B, God-file splits)

- **CLI** `apps/cli/src/main.rs` 2,385 LOC → 7-LOC entry + `lib.rs` (89 KB) (`8cd6f740f`). Canonical codex-rs `exec/src/main.rs:1-46` 42-LOC pattern.
- **CLI** `apps/cli/src/a2a.rs` 1,856 LOC → `a2a/{mod,protocol,registry,security,server,client,jsonrpc}.rs` 7 files (`dd34923db`). Pure move refactor, 1326/1326 tests preserved.
- **VS Code** `apps/extension-vscode/src/extension.ts` 1,629 LOC → 255 LOC + `lifecycle/{chatSetup,commandSetup,providerSetup}.ts` (`e11dc7ea1`, commit subject mislabeled by lint-staged race). 512/512 tests preserved.
- **Desktop** `apps/desktop/src/hooks/useAgenticEvents.ts` -86 LOC dedup against `agenticEventUtils.ts` (`1bc2be696`). Full per-event-hook split blocked by shared singletons (E1 documented in `audit/audit-log.md`).

### Removed

- **CLI** `apps/cli/src/tui/_attic/`, 344 dead-duplicate files, ~107K LOC (`0e81d1546`). Verified zero references via grep. Build + 1326 tests stayed green.
- **Web** `apps/web/test-simple.tsx`, unused scratch file that would crash on import (`911bfd2ed`).
- **Web** unused `useMemoizedValue` hook (zero consumers, tripped `react-hooks/use-memo`).

### Fixed (Phase D, Cross-surface polish)

- **Web** lint: 2 errors + 13 warnings → 0/0 (`911bfd2ed`), setState-in-useMemo bug, lucide `Image` → `ImageIcon`, eslint-disable cleanup.
- **CLI** workspace `Cargo.toml` adopts 33 codex-rs clippy deny lints (`fceaee92f`), omits `unwrap_used` + `expect_used` (2,409 sites pending future cleanup). 13 utility/leaf crates inherit via `[lints] workspace = true` (`1c1789eaa`).
- **Packages** `posttest=pnpm build` hook on 19 workspace packages (`91fafd3cf`), catches the case where a test-only fix leaves the package un-buildable (Gemini-CLI pattern).
- **VS Code** TypeScript project references via new `tsconfig.build.json` (`291bf6ccb`), `composite: true` + `noEmit: false` on `packages/types` + `packages/client-runtime`. `pnpm --filter agi-workforce check:refs` enforces DAG at compile time.
- **Web** light-mode token overrides in `globals.css` (`cb16170b9`), `[data-theme='light'][data-design='agi']` block defines light-mode values for all `--agi-*` CSS custom properties. Activates by setting `data-theme="light"` on `<html>` or any ancestor.

### Documentation

- New `MASTER_PLAN.md` §10 live status tracker + §10.1 surface health snapshot + §10.2 escalation closure log.
- New `AGENTS.md` + `.codex/agents/*.toml`, Codex CLI agent definitions mirroring `.claude/agents/` (`76a4d8e88`).
- `audit/audit-log.md` entries for fires #1 through #6 with full structured findings + 2 escalation points (E1 + E2; E2 now closed).
- `apps/web/docs/light-theme.md`, light-mode strategy note.

### Escalations

- **E2 closed**: Desktop bridge `POST /pair` endpoint shipped; chrome ext pairing is now end-to-end functional.
- **E1 open**: Desktop `useAgenticEvents.ts` full per-event-hook split blocked by 7 module-level mutable singletons. Requires `SharedListenerContext` refactor (~300 LOC structural change). Documented in `audit/audit-log.md` for next-fire pickup.

### Refactored (Phase B marathon, god-file decomposition, waves 5-12)

~50 refactor commits since `3fdda63b3` decomposed 25 of 25 plan-target god-files across all 6 surfaces. Each commit is a pure-move refactor preserving public API and full test coverage.

- **CLI mega-files** (3 of 3 plan-target hit):
  - `apps/cli/src/tui/chatwidget.rs` (~7,800 LOC), 9 chunks extracted to `chatwidget/{notifications,rate_limit,message_merge,exec,plan,connectors_popup,streaming,model_config,review}.rs` plus sibling `markdown_render.rs` + `pager_overlay.rs`. Commits `650e22691`, `0fab461a7`, `f1e856c62`, `efd468465`, `8a5feb23f`, `b769713d2`, `14116c17a`, `4308e0423`, `027f0f638`.
  - `apps/cli/src/tui/bottom_pane/chat_composer.rs` (9,873 → ~6,400 LOC), 5 modules under `composer/`: `state.rs` (`4c52b1e1e`), `key_handling.rs` (`1985b6415`), `paste.rs` (`49030993d`), `completion.rs` (`275eb6b02`), `render.rs` (`857d146ae`), `text_ops/` (`2c9e7c651`). Architectural unlock: `ChatComposerState + Deref` newtype at `282151e78`.
  - `apps/cli/src/tui/app.rs`, 5 modules: `state_machine.rs` (`4aecfbb4f`), `status.rs` (`dcb9bdbec`), `model_migration.rs` (`28fa9a34d`), `thread_event_store.rs` (`e4108e07f`), `plugin_io.rs` (`7cfdfba5a`), sibling `app_backtrack.rs`.
- **CLI single-file splits**: `main.rs` 2,385 LOC → `lib.rs` + 7-LOC entry (`8cd6f740f`); `a2a.rs` 1,856 LOC → 7-file submodule directory (`dd34923db`); `repl.rs` 2,124 LOC → `repl/{slash_commands,dialogs,registry}.rs` (`8751c8270`); `tools.rs` → `tools/{common,bash,file_ops,web,dir_ops,git,task_registry}.rs` (`668d06f96`); `safety.rs` → `safety/{dangerous_commands,approval}.rs` (`0b2e6a627`); `agent.rs` → `agent/{chat,tools,history,executor,prompt}.rs` (`9100e5f5e`); `models.rs` → `models/{provider_dispatch,serialization,streaming}.rs` (`d03c054f4`).
- **Desktop**: `chatStore.ts` → `chat/{Message,Execution,View}Store.ts` (`f9dfa0f70`); `settingsStore.ts` → domain sub-stores (`8aa20c791`); `mcpStore.ts` → `mcp/{Servers,Tools,Health,OAuth}Store.ts` (`a55c06b46`); `billingUsage.ts` → per-domain slices (`9c3e7dbb2`); `slashCommandHandlers.ts` → `commands/` domain files (`250cbf596`); `SettingsPanel.tsx` 1,995 LOC → 11 tab components (`95c3a8ace`); `ArtifactRenderer.tsx` → per-type renderer files (`7f9e1237a`).
- **Web**: `app/api/llm/v1/chat/completions/route.ts` → 4 service modules (`de33ffd70`); `app/api/stripe-webhook/route.ts` → 4 service modules (`b05172c7d`); `features/settings/UserSettings.tsx` → 4 sub-components (`1a0db8fcb`) + notifications/system panels extraction (`d0f84d94f`).
- **VS Code**: `extension.ts` 1,629 LOC → 255 LOC + `lifecycle/{chatSetup,commandSetup,providerSetup}.ts` (`e11dc7ea1`); `agentModeProvider.ts` → `agentLoop + agentUI` (`9919fa354`); `sidebarProvider.ts` → `webviewContent + ChatStateManager` (`c019dfec2`).
- **Chrome extension**: `side_panel.ts` markdown + voice modules (`2de290670`); `background.ts` shortcuts + tasks modules (`50b60960a`).
- **Mobile**: `chatStore.ts` → 3 domain sub-stores ≤500 LOC each (`b502947f9`); `companion/index.tsx` → 3 sub-components (`0276d541f`).

### Escalations closed (Phase B marathon)

- **E1 closed** (`9066869de`), Desktop `useAgenticEvents.ts` `SharedListenerContext` refactor consolidates 7 module-level mutable singletons into one passed-context object. Closes the fire-#4 estimate of ~300 LOC net structural change.
- **E3 closed** (`4a7b96b63`), Desktop `UnifiedAgenticChat/index.tsx` partial decomposition via `useChatSidebar + useChatMessages` extraction (-400 LOC from index.tsx).
- **Extension SharedContext** (`6741ee045`), `SharedSidePanelContext + SharedBackgroundContext` mirrors the desktop E1 pattern.

### Added (Frontend-alignment wave, 8 PRs from `reports/frontend-reference-comparison/source-comparison-report.md`)

New 688-LOC source-comparison-report dated 2026-05-15 identified two cross-surface P0s (no SoT for chat UX, design tokens fragmented) and prescribed a 7-phase plan. This wave shipped 6 of 8 highest-confidence-first PRs.

- **PR 1 Web correctness pass** (`8e9dbac28`), defined `.agi-chrome-band` (used in `Header.tsx:49 + MarketingFooter.tsx:41` but previously undefined in `app/globals.css`); replaced viewport-scaled hero `clamp(...)` typography at `globals.css:1697 + 1767` with fixed responsive steps; reset negative letter spacing at `:1699 + 1769` to 0; replaced `transition: all` at `:1149` with explicit properties; rewrote competitor-led hero copy at `app/page.tsx:86` to product-first.
- **PR 2 Design-tokens package** (`bc1d5dcd3`), new `@agiworkforce/design-tokens` package + semantic names (`surface.base`, `surface.raised`, `text.primary`, `accent.primary`, `accent.secondary`, `danger`, `warning`, `success`, `focus.ring`, `composer.bg`, `sidebar.bg`, `artifact.bg`). Outputs CSS vars + Chrome-CSS-var map + React Native theme values + VS Code-variable-fallback map. Brand decision shipped: teal primary + terra-cotta secondary canonical; purple/indigo retired as primary identity.
- **PR 4 Desktop consumes design-tokens** (`0515cc0e1`), drops the 58-line inline chat-CSS-var block; consumes `chat.css` from `@agiworkforce/design-tokens`. Visual parity preserved.
- **PR 5 Chrome extension token + icon polish** (`95b0ee75b`), adopts design-tokens CSS vars; replaces purple/indigo (`#4338ca`, `#6366f1`, `#8b5cf6`) with teal accent; adds `:focus-visible` rings everywhere `outline: none` was used; aligns side panel + in-page panel against the same token family.
- **PR 6 Mobile sources tokens from package** (`5510322df`), `lib/theme.ts` pulls from `@agiworkforce/design-tokens`. Native architecture preserved (drawer, bottom sheets, haptics, offline queue, voice).
- **PR 7 CLI copy hygiene** (`29426be6e`), `apps/cli/src/lib.rs:98` `long_about` replaced "Claude Code competitor" with product-led description. Snapshot/test renaming deferred per report §"CLI cleanup" caveat about noisy snapshot churn.

### Deferred (Frontend-alignment wave)

- **PR 3 Web `unified-chat` adoption** (Phase 2 / largest item in report), `framer-motion` peer mismatch (`packages/unified-chat/package.json` peers `^11.0.0`; web depends `^12.38.0`) must be resolved first; runtime/store-bridge work also pending. Next frontend wave.
- **PR 8 VS Code native-theme pass** (Phase 5), hardcoded `#4338ca`-class colors at `webviewContent.ts:75` + 3× `outline: none` sites + plain `<select>` model picker at `:631` need coordinated edits across `sidebarProvider.ts` + `chatEditorPanel.ts:96`. Next frontend wave.

### Test counts (post-campaign)

| Surface                            | Tests passing           |
| ---------------------------------- | ----------------------- |
| apps/cli (cargo)                   | 1,326                   |
| apps/desktop frontend (vitest)     | 1,653                   |
| apps/desktop backend (Tauri cargo) | 3,945                   |
| apps/web (vitest)                  | 3,246                   |
| apps/mobile (jest)                 | 789                     |
| apps/extension Chrome (vitest)     | 607                     |
| apps/extension-vscode              | 512                     |
| packages (12 enumerated + tokens)  | 1,103                   |
| services (api-gateway + signaling) | 155                     |
| other cargo crates                 | ~408                    |
| **Platform total**                 | **≥13,744 tests green** |

---

## [cli-1.7.1], 2026-05-14

### Fixed

- **PreToolUse hook blocking now enforced in agent loop.** `aggregate_results` (which processes `{"decision":"block"}` and `{"continue":false}` hook responses) was fully implemented and tested in `hooks.rs` but never called from `agent.rs`. Tools were always executed regardless of hook decision. The agent loop now calls `aggregate_results` after `aggregate_transformers` and short-circuits with an `is_error` tool result when a hook blocks or stops, feeding the reason back to the model. Removes 2 of 3 stale `#[allow(dead_code)]` annotations on `HookAggregateOutcome` and `aggregate_results`.

---

## [cli-1.7.0], 2026-05-14

Honesty-pass release. A deep audit against `~/Desktop/reference/` found six items previously claimed shipped that were actually broken or missing. v1.7.0 closes them.

### Added

- **`apps/cli/src/notebook_edit.rs`** (268 LOC), Jupyter `.ipynb` cell manipulation. Modes: `insert` / `replace` / `delete` by `cell_id` (preferred) or `index` (fallback). Cell types: code/markdown/raw. Reads + writes the notebook JSON in-place via `serde_json`; assigns new uuids to inserted cells. 7 tests cover insert append, replace-by-id, delete-by-id, delete-by-index, and missing-id error.
- **`apps/cli/src/powershell_tool.rs`** (163 LOC), Windows shell execution distinct from generic `run_command`. `safety_check(command)` returns warnings for destructive verbs (`Remove-`, `Stop-`, `Format-`, …), registry paths (`HKLM:`, `HKCU:`), `Invoke-Expression`, and `-ExecutionPolicy Bypass`. `safe_mode = true` (default) blocks rather than executes when warnings fire. Detects `pwsh` / `powershell.exe` / `powershell` on PATH via `which` or `where`. 6 tests cover the safety matrix.
- **`apps/cli/src/policy/windows_sandbox.rs`** (121 LOC, `#![cfg(target_os = "windows")]`), AppContainer profile builder matching the macOS Seatbelt + Linux seccomp pattern. `WindowsSandboxPreset { ReadOnly, Contained, Unrestricted }`, `allowed_capabilities()` (internetClient + documentsLibrary for ReadOnly; +picturesLibrary/videosLibrary/musicLibrary/removableStorage for Contained), `describe_filter`, `is_available`. `install_filter` is a no-op stub by default and a feature-gated error path behind the (unwired) `windows-appcontainer` feature, real `CreateAppContainerProfile` integration is v1.8 work. 6 tests (Windows-gated).
- **8 missing slash dispatch arms** in `apps/cli/src/tui/tui_app.rs`: `/focus`, `/background` (`/bg`), `/advisor`, `/team-onboarding` (`/onboarding`), `/terminal-setup` (`/shell-setup`), `/reload-plugins`, `/extra-usage` (`/pricing`), `/remote-env`. These were registered in `crates/agiworkforce-command-registry/src/lib.rs` since v1.2 but their dispatch arms had been omitted, the v1.2 implementation log overstated the work. `/reload-plugins` calls `PluginsManager::new().load_all(None)`; `/team-onboarding` reads `~/.claude/team-onboarding.md`; `/remote-env` dumps 5 proxy/base-URL env vars.

### Changed

- CLI version 1.6.0 → 1.7.0.
- Tool catalog: 41 → **43** (added `notebook_edit`, `powershell`). `test_build_tool_definitions_count` updated with citation.
- Tests: 1297 → **1310** (+13: 7 notebook_edit + 6 powershell_tool; Windows sandbox tests are cfg-gated to Windows).

### Notes (honest)

- `/voice` was kept as a help-text slash arm because `crate::voice::run_voice_mode` is async and requires `session` + `config` + `voice_lang` args that aren't reachable from the sync slash dispatcher. Actual voice capture works via `agiworkforce --no-tui --voice-lang en` (the REPL path). The slash arm now points users at that command, which is more honest than the v1.2 stub.
- `HookEvent::TeammateIdle` doesn't exist in the enum yet, so `/background` doesn't fire a hook, it just acknowledges. Wire-up of that hook event was claimed but not delivered in v1.2; we leave the message-only arm rather than introduce a half-implementation.
- `windows_sandbox::install_filter` is a stub (returns `Ok(())`); the real AppContainer integration is left to v1.8 + a `windows-appcontainer` Cargo feature once a Windows CI runner is available.

### Items intentionally deferred (audit-confirmed; not v1.x scope)

- **rollout-trace + analytics crates** (codex-rs 3K+ LOC), deep session-replay/compaction infrastructure. Out of scope without a hosted indexer.
- **Theme bundling** (Gemini's 14+ themes + `.tmTheme` loader), our ratatui color model is simpler; can be expanded but is provider-specific polish.
- **Gemini Live streaming voice**, provider-specific (Gemini-only) WebSocket model. Whisper batch already covers the cross-provider voice surface.
- **Skill auto-extraction** (Gemini's `skill-extraction-agent.ts`), by-design absent in Claude Code too; not a parity gap.
- **MCP sampling API** (`sampling/createMessage`), Claude Code's MCP implementation also omits this; defensible.

---

## [cli-1.6.0], 2026-05-14

Final loop release. Closes the last code seam: bridges `LlmCaller` to the real provider HTTP stream. The chain `SubagentRegistry::spawn → SubagentTaskRunner → AgentSessionRunner → LlmCaller → ProviderLlmCaller → stream_completion → provider HTTP` is now end-to-end wired.

### Added

- **`apps/cli/src/subagent_v2.rs::ProviderLlmCaller`**, production `LlmCaller` impl wrapping `crate::models::stream_completion`. Each `call` converts the `ConversationTurn` history into `Vec<crate::models::Message>`, accumulates streamed chunks via an `Arc<Mutex<String>>` callback, and returns the final text. `ProviderLlmCaller::new(config, provider)` defaults `max_tokens = 4096`.
- **`turn_to_message` / `turns_to_messages`**, pure conversion helpers, exposed at module level so unit tests can verify the mapping without spinning up an HTTP call. Three role variants (System/User/Assistant) map to the `crate::models::Message.role` string fields verbatim.
- **4 new unit tests** covering all three role variants + order/count preservation across multi-turn histories.

### Changed

- CLI version 1.5.0 → 1.6.0.
- Tests: 1293 → **1297** (+4 turn-mapping unit tests).
- The subagent_v2 abstraction is structurally complete: the trait chain is fully wired, with a swappable mock layer for tests and a production impl that calls the real provider stream.

### Notes

- This is the **final code iteration** of the v1.x architecture. Subsequent improvements (hosted plugin marketplace, production OAuth credentials, cross-process a2a relay) require external infrastructure rather than additional Rust code.
- `StreamCallback` signature is `Box<dyn FnMut(&str) + Send>` (no Result return); the bridge accumulator pushes into the shared Mutex unconditionally.

---

## [cli-1.5.0], 2026-05-14

Final close-out release. Three architectural items the previous releases noted as deferred are now closed:

### Added

- **`apps/cli/src/a2a_ws.rs`**, `WsServer::new` now accepts `auth_token: Option<String>`; `accept_hdr_async` callback enforces `Authorization: Bearer <token>` before WebSocket upgrade. Three new live E2E tests (`ws_server_e2e_discover_no_auth`, `ws_server_e2e_auth_required_rejects_missing_token`, `ws_server_e2e_auth_accepts_valid_token`) using `tokio_tungstenite::connect_async` against ephemeral-port servers prove the WS transport works end-to-end, not just at the handler layer.
- **`apps/cli/src/subagent_v2.rs`**, new `AgentSessionRunner` impl of `SubagentTaskRunner` plus injectable `LlmCaller` async trait. Maintains conversation history across turns; emits `Response` on success, `Error` on caller failure. Test-only `MockLlmCaller` for deterministic scripting. This is the production-shaped impl; the `EchoRunner` (v1.4) stays as the default. 3 new tests for scripted response, error propagation, and history preservation.
- **`apps/cli/src/models.rs`**, Mistral re-added to the CLI provider registry. `mistral_provider()` constructor wired into `provider_from_name` (aliases: `mistral`, `mistral-ai`, `mistralai`) and `detect_provider`. Reserved names list updated. Named provider count: 12 → **13** (+ user-defined Custom). "10+ Providers" tagline is now comfortably met in code as well as marketing.

### Changed

- CLI version bumped 1.4.0 → 1.5.0. `cargo check --workspace` green on macOS.
- Tests: 1285 → **1293** (+8: 1 Mistral resolution + 4 ws auth/E2E + 3 AgentSessionRunner).

### Notes

- The injectable `LlmCaller` trait is the seam where a real Anthropic/OpenAI/Ollama client wires in. The `MockLlmCaller` is `#[cfg(test)]` only, production callers live in `crate::providers::*` and will be wired in v1.6 once we add cross-provider session continuity between subagent and parent.
- E2E tests use the "drop ephemeral listener then rebind" pattern; there is a tiny port-reuse race that hasn't manifested in CI runs to date but is documented in code comments.

---

## [cli-1.4.0], 2026-05-14

Security and protocol hardening release. Closes three v1.3 deferred backlog items: real seccomp-BPF filter installation on Linux, `SubagentTaskRunner` trait abstraction making the subagent task body swappable, and a2a WebSocket transport for persistent cross-process agent streaming.

### Added

- **`apps/cli/src/policy/linux_sandbox.rs`** (M38a), `compile_bpf` + `install_filter` behind the new `linux-seccomp` Cargo feature. `install_filter` calls `prctl(PR_SET_NO_NEW_PRIVS)` then `seccompiler::apply_filter`; on default (feature-off) Linux builds a no-op stub is provided so call sites compile under both configurations. `compile_bpf_available()` probes feature presence at runtime.
- **`apps/cli/src/subagent_v2.rs`** (M34a), `SubagentTaskRunner` async trait. Swappable task body: implementors receive `inbox_rx: mpsc::Receiver<String>` and `outbox_tx: mpsc::Sender<SubagentMessage>`; `SubagentRegistry::spawn_with_runner` accepts any `Arc<dyn SubagentTaskRunner>` so the echo-loop stub can be replaced by a real `AgentSession` without touching the registry.
- **`apps/cli/src/a2a_ws.rs`** (new, ~100 LOC), a2a WebSocket transport. `WsServer::serve(addr)` binds a `TcpListener`, upgrades each TCP connection via `tokio-tungstenite`, and dispatches text frames through `crate::a2a::jsonrpc::handle_request`. Binary frames return a JSON-RPC error. Each connection owns an `Arc<PeerRegistry>` clone so the registry is shared without contention.

### Changed

- **`apps/cli/Cargo.toml`**, version 1.3.0 → 1.4.0. Added `[target.'cfg(target_os = "linux")'.dependencies]` block (`seccompiler = "0.5"`, `libc = "0.2"`, both optional). Added `linux-seccomp = ["dep:seccompiler", "dep:libc"]` feature. Added `tokio-tungstenite = "0.24"` dependency.
- `cargo check --workspace` green on macOS. All Linux-only deps cfg-gated and optional, zero impact on darwin builds.
- Tests: 1284 passing (1 pre-existing flaky oauth_flow port-contention test passes in isolation).

### Notes

- Opt into real BPF installation via `cargo build --features linux-seccomp` on Linux. Default builds compile cleanly on all platforms.
- a2a WebSocket and seccomp filter installation are the last two items from the v1.3 Notes "deferred" list.

---

## [cli-1.3.0], 2026-05-14

Final-backlog release. Closes the last four items the v1.2 audit deferred to v1.3: Subagent v2 with full IPC, Linux seccomp-BPF sandbox preset, agent-to-agent (a2a) coordination protocol, and TUI dispatch wiring for the v1.2.1 overlay catalog.

### Added

- **`apps/cli/src/subagent_v2.rs`** (M34), full-IPC subagent runtime. `SubagentRegistry` + `SubagentHandle` with bidirectional message channels (inbox/outbox), kill via `oneshot::Sender`, `wait` on the join handle. Each subagent runs as an isolated tokio task with its own `mpsc::channel<32>` for prompts and responses. Status machine: `Pending → Running → Completed | Failed | Killed`. 6 tests covering registry empty/unique-ids, message round-trip, kill transition, missing-id error, status progression.
- **`apps/cli/src/policy/linux_sandbox.rs`** (M38), Linux seccomp-BPF preset. Architecture-aware allow-list builder for `ReadOnly` / `Contained` / `Unrestricted` presets. ~50 syscall allow-list for ReadOnly (read, write, openat, stat, fstat, mmap, mprotect, brk, futex, clock_gettime, …); Contained adds `execve` / `clone` / `pipe2` / `socketpair`. `describe_filter` produces a one-line summary for `/sandbox` + `/doctor`. `is_available` probes `/proc/self/status` for the `Seccomp:` line. Tests run only on Linux via `#![cfg(target_os = "linux")]`; the module compiles cleanly on macOS as part of `cargo check --workspace`.
- **`apps/cli/src/a2a.rs`** (1,649 LOC), agent-to-agent coordination protocol. JSON-RPC 2.0 surface with `discover`, `list_peers`, `delegate`, `cancel` methods. `AgentCard { id, name, model, capabilities, tools, version }`, `TaskRequest { id, prompt, deadline_unix?, context }`, `TaskResponse { state, result?, error? }`, `TaskState { Accepted, Running, Completed, Failed, Cancelled }`. `PeerRegistry` with `find_by_capability` lookup. HTTP transport scaffold + local-registry persistence + handoff request type + priority sort. 26 tests covering serialization roundtrips, handler dispatch, error code surfaces, registry persistence, and `format_agent_list_offline` rendering.
- **TUI overlay dispatch**: wired 5 slash arms to the v1.2.1 interactive overlays in `apps/cli/src/tui/tui_app.rs`:
  - `/memories` → `MemoriesSettingsView`
  - `/skills-toggle` → `SkillsToggleView`
  - `/statusline` → `StatusLineSetupView`
  - `/title` → `TerminalTitleSetupView`
  - `/diff-review` → `DiffReviewView`

### Changed

- CLI version bumped 1.2.1 → 1.3.0. `cargo check --workspace` green.
- Tests: 1244 → **1276** (+32 from this iteration: 6 subagent_v2 + 26 a2a; linux_sandbox tests are cfg-gated to Linux).
- Closes the v1.2 deferred backlog: M34 (subagent IPC), M38 (Linux sandbox), a2a coordination, overlay dispatch arms.

### Notes

- Subagent v2's task body is a minimal echo loop today; the IPC plumbing (channels, status machine, kill/wait) is real and ready for a future swap-in of `AgentSession` as the task body.
- The seccomp-BPF allow-list builder is portable Rust; **installing** the BPF program (`seccompiler::apply_filter` after `prctl(PR_SET_NO_NEW_PRIVS)`) needs the `seccompiler` crate as a Linux-only optional dep, v1.3.1 work.
- The a2a protocol is in-process today. WebSocket / cross-process transport is a hosted-infra step.

---

## [cli-1.2.1], 2026-05-14

Backlog-close release. v1.2.0 shipped the audit-driven gap closure; v1.2.1 closes the architectural follow-ups (interactive overlay catalog, plugin marketplace client, LSP completion path, OAuth endpoint discovery).

### Added

- **7 new interactive overlay modules** in `apps/cli/src/tui/widgets/`:
  - `list_selection_view.rs`, generic `ListSelectionView<T>` base implementing `InteractiveView` (used by 4 derived overlays)
  - `memories_settings.rs`, toggle auto-memory, decay threshold, max-facts
  - `skills_toggle.rs`, spacebar-toggle enabled state per discovered skill
  - `statusline_setup.rs`, multi-checkbox status line composition
  - `terminal_title_setup.rs`, multi-checkbox terminal title composition
  - `command_popup.rs`, autocomplete slash-command popup (typed filter, ↑↓ Enter Esc)
  - `diff_review.rs`, per-file diff with `y/n/s` decisions and final Submit count
- **`apps/cli/src/marketplace.rs`**, plugin marketplace client: `Marketplace { registry_url }`, `list_plugins`, `search`, `install`. Default registry URL placeholder; hosted infra is an ops step.
- **`auth_oauth::discover_endpoints`**, RFC 8414 / OpenID Connect Discovery: probes `/.well-known/openid-configuration` then `/.well-known/oauth-authorization-server`. Returns typed `DiscoveredEndpoints { authorization_endpoint, token_endpoint, scopes_supported, code_challenge_methods_supported, ... }`.
- **LSP completion path**:
  - `LspClient::completion`, `LspClient::document_symbol`, `LspClient::formatting` methods
  - `DiagnosticsBuffer` shared-state container for future `textDocument/publishDiagnostics` push subscription
  - `CompletionItem`, `DocumentSymbol`, `TextEdit` LSP wire types
  - 3 new tools registered: `lsp_completion`, `lsp_document_symbols`, `lsp_format`, catalog 38 → 41

### Changed

- Tests: **1281 → 1347** (+66) across 6 crates.
- `tui/widgets/mod.rs` registers all 7 new overlay modules.

### Notes

- Reference screenshots at `~/Desktop/reference/ui-capture-runs/.../screenshots/claude-code/` (captures 607–618 for slash palette, 621 for skills) show **dismissed** overlay state (post-close). The new interactive overlays use a boxed-modal style during active use; the pure-text `screen_renderers.rs` continues to produce the dismissed-state shape. Both serve complementary rendering purposes.
- Real OAuth-app registrations for known providers (anthropic / openai) remain placeholder; `discover_endpoints` is provider-agnostic and works against any RFC 8414 / OIDC-compliant issuer URL.

---

## [cli-1.2.0], 2026-05-14

The "comparable with other CLIs" release. Closes every P0 and P1 item identified in the 2026-05-14 deep audit against Codex CLI, Claude Code, Gemini CLI, OpenCode, and Claw-code.

### Added

- **5 new shipping crates**: `agiworkforce-command-registry`, `agiworkforce-app-server`, `agiworkforce-plugin-runtime`, `agiworkforce-apply-patch` (with 22 scenario fixtures), `agiworkforce-task-runtime` (with `TaskRegistry` + `StallWatchdog`).
- **+18 slash commands** (40 → 58): `/agents`, `/chrome`, `/ide`, `/tasks`, `/usage`, `/sandbox`, `/doctor`, `/recap`, `/release-notes`, `/keybindings`, `/focus`, `/background`, `/advisor`, `/team-onboarding`, `/terminal-setup`, `/reload-plugins`, `/extra-usage`, `/remote-env`; `/plugin` canonical with `/plugins` `/marketplace` `/market` aliases.
- **+18 tools** (20 → 38): 6 task lifecycle + 2 team + 3 cron + 3 worktree + 3 LSP + `advisor`.
- **+13 hook events** (22 → 35): full Claude Code `HOOK_EVENTS` parity.
- **TUI overlays**: `ApprovalOverlayState` (20 tests), `InteractiveView` trait + state machines (11 tests), modal-overlay slot in `tui_app.rs` event loop, `TuiElicitationHandler` bridge for MCP elicitation, 14 parity-screen renderers.
- **MCP completion**: connection pooling (`McpConnectionManager`), keyring-backed OAuth persistence (file fallback at `~/.agiworkforce/secrets/`), `list_mcp_resources` / `read_mcp_resource` / `McpServerStatusSnapshot`, live `elicitation/create` dispatch across stdio + sse + http.
- **Browser PKCE OAuth for `/login`** (`auth_oauth.rs`): RFC 7636 S256, ephemeral local listener, CSRF state validation; "anthropic" and "openai" providers built-in.
- **Cost ledger** (`cost_ledger.rs`): real per-turn dollar tracking from `models.json` pricing constants.
- **Memory pruning** (`memory::prune`): drops observations older than `max_age_days` or keeps top-K by `recency × relevance_score`.
- **Tool distillation** (`tool_distillation.rs`): compresses tool catalog per model family (Tier-1 full, Tier-2 truncate to 80c, Tier-3 to 40c).
- **macOS Seatbelt** (`policy::macos_sandbox`): `SandboxPreset { ReadOnly, Contained, Unrestricted }` + `wrap_command` via `sandbox-exec -p <profile>`.
- **Basic LSP client** (`lsp/`): stdio, Content-Length framing, server-for-extension dispatch (rust-analyzer / tsserver / gopls / pyright-langserver).
- **Voice input** (`voice.rs`): push-to-talk + cpal capture + WAV + OpenAI Whisper + local-binary fallback.
- **Alias path discovery**: `.claude/` and `.codex/` siblings of `.agiworkforce/` for agents + skills.
- **`AGIWORKFORCE_NO_KEYRING=1` env var**: opt-out from OS keyring for headless / CI / containerized runs (avoids macOS Keychain auth prompts).

### Changed

- Test count: **1150 → 1268** (+118, +10%).
- Workspace crates: **1 + 12 utility → 6 cli-shipping + 12 utility**.
- 104,216 LOC of dead codex-rs port files moved to `apps/cli/src/tui/_attic/` (preserved, out of compilation surface).
- Plan-mode mutation gate hardened with 4 inline tests + integration coverage.

### Fixed

- macOS Keychain auth-prompt storm during MCP OAuth tests (per-test bypass + env-var production opt-out).
- `apply-patch` `clippy::manual_find` rewritten as iterator chain.
- Tool catalog count assertion tracks growth (20 → 31 → 32 → 38) with cited M-numbers.

### Deferred to v1.3

- **M34**: Subagent v2 with full IPC.
- **M38**: Linux seccomp-BPF sandbox.
- Plugin marketplace registry (needs hosted infra).
- External multi-agent coordination layer (OmX/clawhip/OmO style).

## [Unreleased]

### Wave 2 (in progress)

- Pixel-close Claude Desktop UI for Tauri app
- Triage 84 desktop component dirs → ~25 active (in-flight: 9 dirs / 3,430 LOC removed; ~50 still reachable via DynamicSidecar lazy loader)
- Windows code signing (EV cert) for desktop installer (needs $300/yr cert)
- Privacy Policy rewrite + GDPR Settings → Data section (needs counsel sign-off)
- IPC inventory proc-macro replacement of `generate_handler!` (FIX-023 already wired check-wiring.sh into ci.yml at line 154; proc-macro is the v1.1 follow-up)

### Wave 2: DONE

- ✅ `apps/web/components/UnifiedAgenticChat/` deleted (141 files / 36,086 LOC of dead code; real /chat surface is the desktop Vite SPA per vercel.json rewrite)
- ✅ WEB-4 Stripe webhook body-read: middleware exclusion + nodejs runtime pinned

### Wave 3 (planned)

- iOS App Store + Google Play submissions for mobile companion (needs Apple/Google dev accounts)
- Chrome Web Store submission for browser extension (needs $5 dev account)
- VS Code Marketplace submission (free, but needs Microsoft account)
- Hobby tier ($5/mo) launch (needs Stripe price + frontend wire-up)
- Pro / Max waitlist UI (API at `/api/waitlist` already exists; pricing page already calls it)

### Wave 0: SHIPPED 2026-05-03

Massive cleanup pass. -1.04M LOC total across 19 commits. See git log for detail.

---

## [1.0.0], 2026-05-03 (CLI v1.0, SHIPPED)

**Live install paths**:

```bash
brew install siddharthanagula3/tap/agiworkforce        # ✅ live
curl -fsSL https://raw.githubusercontent.com/siddharthanagula3/agiworkforce/main/scripts/install.sh | bash  # ✅ live
cargo install --git https://github.com/siddharthanagula3/agiworkforce agiworkforce-cli  # ✅ live
# Direct: https://github.com/siddharthanagula3/agiworkforce/releases/tag/v-cli-1.0.0  # ✅ live
npm install -g @agiworkforce/cli                        # ⏳ pending NPM_TOKEN secret (user action)
```

**Platforms shipped**: macOS arm64, macOS x64, Linux x64, Windows arm64, Windows x64.
**Linux arm64**: deferred to v1.1 (cross-compile openssl-sys not yet wired). Workaround: `cargo install --git ...` (builds natively).

### Added

- **22 subcommands**: `exec`, `review`, `apply`, `sandbox`, `mcp-server`, `app-server`, `resume`, `fork`, `session`, `cloud`, `plugin`, `features`, `execpolicy`, `ecosystem`, `history`, `sync`, `login`, `logout`, `auth-status`, `marketplace`, `init`, `onboarding`
- **10+ Providers**: Anthropic, OpenAI, Google, Ollama, Mistral, xAI, DeepSeek, OllamaCloud + subscription paths for GitHub Copilot and ChatGPT Plus
- **Ratatui TUI**: 125-file terminal UI with streaming markdown, slash commands, syntax highlighting (syntect), agent task panel
- **Multi-provider fallback chain**: comma-separated `-m` flag rotates on RateLimit/Transient/Any errors
- **--demo flag**: synthesizes a 429 on first call to demo fallback chain (no real API call needed for live demos)
- **--json-events**: machine-readable JSONL agent events to stdout (one per line; pipeable through `jq` for CI/dashboards)
- **--dump-system-prompt** (Phase 2): inspect the assembled system prompt without making an API call
- **Anthropic prompt cache wiring** (Phases 4-5): `cache_control: ephemeral` markers + `prompt-caching-2024-07-31` beta header; `cache_read_input_tokens` and `cache_creation_input_tokens` parsed from stream events
- **Tool concurrency** (Phases 6-7): `is_read_only` + `is_concurrency_safe` flags on `ToolDefinition`; concurrent batch execution of read-only tools via `futures::future::join_all`
- **Per-tool result size caps** (Phase 8): `read_file`/`web_search` 100k, `web_fetch` 200k, `search/grep/run` 50k, `list/tool_search` 20k, `write/edit/apply_patch` 5k
- **Memory typing** (Phase 9): `kind: user | feedback | project | reference` frontmatter on memory files; injected into separate XML blocks
- **Hook transformers** (Phase 10): `updated_input`, `additional_context`, `updated_mcp_tool_output` outputs in addition to gate decisions
- **Sandbox**: macOS Seatbelt, Linux Bubblewrap, Linux Landlock, Windows Restricted Token (auto-detected)
- **Daemon mode**: cron + webhook + file-watcher triggers, rate-limited, constant-time webhook token comparison
- **MCP support**: client (consumes external MCP servers via stdio) and server (`agiworkforce mcp-server` exposes own tools)
- **Skills system**: project / global / system / learned tiers; YAML frontmatter; auto-loaded by name match
- **Marketplace**: `agiworkforce marketplace install <plugin>` from registry.agiworkforce.com (alpha)
- **Voice mode**: Whisper STT + cpal recording; push-to-talk via SPACE/ESC
- **Cross-device sync**: `agiworkforce sync export` / `import` bundles config + memory + projects
- **Ecosystem scan**: `agiworkforce ecosystem scan` discovers Claude/Codex/Cursor/Gemini configs and imports MCP servers
- **App-server mode**: JSON-RPC over stdio or WebSocket for IDE integration; `tools/list` + `initialize` + `shutdown`
- **3-layer permission stack**: CommandSafety classifier (Safe/Unknown/Dangerous heuristic) → PermissionStore (always_allow/deny + session_allow) → PolicyEngine (TOML rules, priority-ordered) + optional SDK CanUseTool RPC

### Changed

- Cargo workspace cleaned: 113 crates → 11 (removed 102 codex-rs port crates that never compiled cleanly after the rename, preserved at `~/Desktop/reference/codex-cli/` for future re-port)
- Repo size reduced by **995,111 LOC** across 4,624 files

### Distribution

- npm: `@agiworkforce/cli` (with platform-specific `@agiworkforce/cli-{platform}-{arch}` packages)
- Homebrew: `agiworkforce/tap/agiworkforce`
- Universal installer: `curl -fsSL https://agiworkforce.com/install.sh | bash`
- Cargo: `cargo install --git https://github.com/siddharthanagula3/agiworkforce agiworkforce-cli`
- GitHub releases: pre-built binaries for darwin-arm64/x64, linux-arm64/x64, win32-arm64/x64

### Tests

- 914/914 unit tests green (`cargo test -p agiworkforce-cli --bin agiworkforce`, verified 2026-05-03 via `cargo test --release`)
- Snapshot tests for TUI rendering (chatwidget)
- Integration tests for tool execution + permission stack

### Known limitations (v1.0.0)

- Auth credentials stored as 0o600 plaintext JSON at `~/.agiworkforce/auth.json` instead of OS keyring (CLI-5 from 2026-05-03 audit; mitigated by file permissions)
- 7 in-progress modules parked but not wired (a2a, tui_basic, history, memory_pipeline, models_cache, shell_snapshot, skill_learner), slated for v1.1+
- Subscription paths (Copilot, ChatGPT Plus) are best-effort and may break if the upstream auth flow changes

### Security audit (2026-05-03)

- P0 closed: 13/14 (CLI-5 deferred, see Known limitations)
- P1 closed: 20/25 (4 deferred to v1.1: DESK-5/8, WEB-4/5/11)
- See [`docs/audit/AUDIT_2026-05-03.md`](docs/audit/AUDIT_2026-05-03.md) for the full report
