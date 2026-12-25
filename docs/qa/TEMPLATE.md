# How to write a flow

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-25

One file for each module of [INDEX.md](INDEX.md), at most 400 lines. `check:qa-coverage` reads this form, so keep
the headings, the table columns and their order. [chat/composer-new-chat.md](chat/composer-new-chat.md) is a finished one.

A flow is one thing a person wants, from an entry they can find to a result they can see. Name every control the
listed parts show at least once, with its exact words; a control nobody can reach on the test stack is named in a
step that is BLOCKED, with the reason. One row is one action. Write what the tester sees, never what the code does.

```markdown
# Title of the module

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-25

One or two sentences: what this covers, and what it does not.

## Covers

- `panel:web/example`
- `shortcut:web/example`

## Flow AREA-NAME-01: What the person does

Covers: `panel:web/example`, `shortcut:web/example`

First run: to confirm

### Preconditions and visual anchors

- Start: the address, signed in as which account, which window size.
- State: what must exist or be off before the first step.
- Anchors: three to six things to find on screen first, each with its words or icon and its place.

### Steps

| Step | Do                                         | See                                                     | Wait |
| ---- | ------------------------------------------ | ------------------------------------------------------- | ---- |
| 1    | Click "New project", top right of the page | A dialog titled "New project" with the cursor in "Name" | 2 s  |

### Edge cases

| Step | Case           | Do                   | See                                                                      | Wait |
| ---- | -------------- | -------------------- | ------------------------------------------------------------------------ | ---- |
| 2    | Loading        | Set up GATE-SLOW     | The gate's page says "Network gate: Slow"                                | 2 s  |
| 3    | Loading        | Reload               | Grey shapes where the list will be, never an empty page or "No projects" | 5 s  |
| 4    | Repeated press | Rapid-click "Create" | One project is added, and the gate counts one request                    | 10 s |

### Pass

What must be true for the whole flow, in one or two sentences.

### Fail

Take a screenshot of the whole window, and write the step number, what you saw word for word, the account, the window
size and how long you waited. Then what else to note for this flow.

### Reset

1. What to delete, turn back or close, so that the next run starts from the same place.
```

## The edge cases

All nine, in every flow, as steps on that flow's own screen. Several rows may share a case. When one cannot happen, its
"Do" cell says `Not applicable: ` and a sentence that explains why, and its other cells hold `-`.

| Case                    | The rows must show                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------- |
| Loading                 | What stands there while it loads, that nothing jumps when it arrives, and what is shown when it takes too long |
| Repeated press          | A double, triple or rapid press of the button that changes something, and proof that it happened once          |
| Session ends while idle | The session ends while nobody acts, what the next action shows, sign in, and the return to the same place      |
| Session ends mid-action | The session ends with half-typed or unsaved work, where that work is after signing in again                    |
| Input limits            | Nothing, one character, the longest allowed, one more, and characters such as emoji, `<b>` and Arabic          |
| Empty                   | The screen with no data yet, and that its button leads somewhere                                               |
| Error                   | The server fails: the words shown, that the work is kept, and that trying again works                          |
| Offline                 | No connection before and during the action, and that it goes on when the connection returns                    |
| Refresh                 | Reload during and after the action, and what is still there                                                    |

Steps are numbered 1, 2, 3 through both tables, so `AREA-NAME-01.4` is one step everywhere. "Do" starts with a word from
the README's action table. "Wait" is a number of seconds, such as `5 s`. Shared steps are named with "Set up", and the row
still says what this screen shows. Flow names are unique in all of `docs/qa`.
