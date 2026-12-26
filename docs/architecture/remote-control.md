# Remote control

Status: Current
Owner: Desktop and mobile surface maintainers
Last updated: 2026-12-26

How a phone drives a coding session on the desktop, or in a VS Code window, the user is
signed in on.
This is the map of the path and its trust boundaries. The rules that govern
changing any of it are in `AGENTS.md`; the surrounding architecture is in
`docs/architecture/overview.md`.

## Release state

Remote Control ships as Coming soon (`docs/decisions/2026-12-02-engineering-decisions.md`, E31)
because the signaling relay is always-on paid infrastructure. The one owner of the state is
`packages/contracts/types/src/remote-control-release.ts`, which defaults to `coming_soon`.
While it is not released, pricing says Coming soon, every entry point (web settings, `/pair`, Your
computer, the desktop panel, the VS Code command, the mobile screens) says so and starts nothing,
and the server refuses `/api/pair/initiate`, `/api/pair/claim` and the relay's
`/api/pair/standing` recheck with 403 and `remote_control_coming_soon`, so a live pairing ends.
Listing, renaming, unlinking and stopping remote work on a device keep working.

Work a person asks for in AGI Desktop's own window, such as reading a file in a chat, is not remote
work: `remote_enabled` on the device registration does not apply to it, and stopping remote work does
not stop it; cancelling the run or unlinking the device does. The server tells the two apart by two
things, never by the header that names the device:

- The sign-in of the request has to be the one the named device is registered with
  (`requestComesFromDevice` in `apps/web/lib/device-steps/requesting-device.ts`). The heartbeat does
  not hand a desktop's registration to another sign-in while the recorded one is live; unlinking the
  device is the way out when that sign-in was lost without being signed out.
- The request must not say it was asked for elsewhere. A task sent from a phone runs in the desktop's
  own window under the desktop's own sign-in, so the dispatch runner sends `asked_remotely` with it.
  The mark can only narrow access, and it is saved in the checkpoint, so an approval, an answer or a
  device step that resumes the turn keeps it.

Changing `REMOTE_CONTROL_RELEASE_STATE` to released requires seeing a dispatched task refused on a
computer whose remote work is switched off.

A device the run has to leave out is named in the chat only when a step for it was asked for. A
workspace administrator can turn these steps off with Local files and commands, Computer use and
Browser, whatever the state of Remote Control.

## What it is, and what it is not

Remote control attaches a **companion** (the mobile app) to a **host** (the
Electron desktop shell, the VS Code extension, or the CLI's `agi remote-control`) so the companion can watch and steer a local coding
session that is already running on the host. It is not screen sharing, and it is
not a second place a session can start: every session runs on the host, under the
host's own capability grants, and the companion only sends control actions to it.

The relay never holds a session. It forwards opaque payloads between two paired
peers and enforces size and action limits on what passes.

## The pieces

| Piece                                        | Lives in                                                             |
| -------------------------------------------- | -------------------------------------------------------------------- |
| The command and state contract               | `packages/contracts/local-runtime/src/remote-control.ts`             |
| Host: pairing, relay socket, session fan-out | `packages/platform/utils/src/remoteControl/remoteControlHost.ts`     |
| Host: coding session control                 | `packages/platform/utils/src/remoteControl/codeRemoteController.ts`  |
| Host: envelope signing and verification      | `packages/platform/utils/src/remoteControl/dispatchEnvelope.ts`      |
| Desktop wiring of the host                   | `apps/desktop/electron/remote/remoteControlService.ts`               |
| VS Code wiring of the host                   | `apps/extension-vscode/src/features/remote-control/`                 |
| Companion: session list, attach, steer       | `apps/mobile/src/features/companion/remote-code`                     |
| Pairing issuance                             | `apps/web/app/api/pair/initiate/route.ts`                            |
| Relay                                        | `services/signaling-server`                                          |
| Web control panel                            | `apps/web/features/desktop-host/components/RemoteControlSection.tsx` |

## The pairing handshake

1. The user asks to pair. `apps/web/app/api/pair/initiate/route.ts` authenticates
   the request, applies CSRF, rate limiting, the standing refusal check
   (workspace `remote_control` policy, plan capability and the `screen_share` kill
   switch), and asks the relay for a pairing code. The route records a
   workspace audit event, so a pairing attempt is visible after the fact whether
   or not it completed.
2. The relay answers with a code, an expiry, a websocket address, and one pair
   token per side. The default lifetime is five minutes and the route will not
   issue one longer than fifteen.
3. The host takes `remote_control_start` with that code, address, token and
   expiry. `remoteControlHost.ts` refuses a code that does not match its pattern,
   a relay address that is not a websocket URL, and an oversized token, before it
   opens anything.
4. Both sides derive a per-pairing dispatch key from the shared pairing secret.
   From then on every control message is a signed envelope.

## The envelope

`dispatchEnvelope.ts` is the integrity boundary, not a confidentiality one: the
payload travels signed, not encrypted. Each message carries a version, a
timestamp, a nonce and an HMAC over the canonicalised payload, and
`verifyDispatchEnvelope` names exactly why it refused one: `malformed`,
`unsigned`, `update_required`, `timestamp_expired`, `nonce_replay` or
`hmac_mismatch`. A peer on a different `DISPATCH_ENVELOPE_VERSION` is refused
rather than downgraded, and the MAC comparison is constant-time.

The relay can read a payload and cannot forge one: it never holds the dispatch
key, which both peers derive from the pairing code, a session salt and the
pairing secret.

## What the relay allows through

`services/signaling-server/src/control-payload.ts` holds the closed list.
`ALLOWED_CONTROL_ACTIONS` covers pairing, approvals and their snapshots, the
agent list, sync, dispatch, heartbeat, cancellation, emergency stop and control
receipts. `DISPATCH_TASK_CONTROL_ACTIONS` covers dispatch task create, cancel, reply and
status. `CODE_SESSION_CONTROL_ACTIONS` covers the
coding session verbs: list, start, attach, detach, steer, interrupt, read
history, respond to an approval, answer a question, and the snapshot and event
streams back. An action outside these lists
is rejected at the relay, and payload size is capped separately for code session
traffic and for everything else.

Adding a verb is therefore a three-place change: the relay's list, the host's
controller, and the companion. A verb the relay does not know is dropped, which
is the intended direction of failure.

## Where authority actually lives

The companion holds none. Every privileged action a steered session performs is
dispatched by `apps/desktop/electron/runtime/dispatcher.ts` on the host, gated by
`apps/desktop/electron/runtime/permissionManager.ts` and contained by
`apps/desktop/electron/runtime/pathGuard.ts`, exactly as it would be for someone
sitting at the machine. A grant the host does not hold is not obtainable by
asking from the phone.

Approvals travel the other way for the same reason: the host raises an approval
request, the companion can answer it, and the answer is only ever a response to a
prompt the host decided to raise.

Every control action leaves a receipt through
`packages/platform/utils/src/remoteControl/controlReceipts.ts`, so what a paired phone did is
answerable afterwards.

## Failure and revocation

`RemoteControlState` is the one state a surface renders: `idle`, `waiting`,
`connected` or `error`, with the pairing code, its expiry, the peer's name and
the number of attached sessions. `remote_control_stop` returns the host to
`IDLE_REMOTE_CONTROL_STATE` and drops the socket. An expired pairing code cannot
be reused; the user starts a new pairing.

The relay is a dependency, not a trust anchor. When it is unreachable the host
reports `error` and local work continues unaffected, because nothing on the host
routes through it.
