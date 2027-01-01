import { COMPANY_SITE_NAME } from '@agiworkforce/types';

import type { BlogArticle } from '../articles';

export const TRUST_BOUNDARIES: BlogArticle = {
  slug: 'three-trust-boundaries',
  category: 'engineering',
  status: 'draft',
  published: null,
  updated: '2027-01-01',
  title: 'Local, your own key, Cloud: three trust boundaries',
  description: `How ${COMPANY_SITE_NAME} keeps Local, Bring your own key and Managed Cloud apart, and why a chat never moves to a looser mode without a person saying yes.`,
  summary:
    'Every chat runs in one of three modes, each with its own promise about where data goes. The code treats them as separate boundaries and refuses to cross one on its own.',
  body: `When you send a message in ${COMPANY_SITE_NAME}, it runs in one of three modes. Each mode makes a different promise about where your words go.

- **Local.** The model runs on your device, or on a model server on the same machine. Nothing leaves the device.
- **Bring your own key.** The app sends the request straight to your provider, with your API key. Our servers never see it.
- **Managed Cloud.** The app sends the request to our servers, which call a model provider for you. This is the only mode that syncs across devices and counts against a plan.

Each mode is a trust boundary. A chat started under one promise must not end up served under a weaker one because a route failed or a setting changed. This post explains how the code holds that line.

## Not every app offers every mode

The modes are a product decision as well as a technical one. The phone app offers Local and Cloud. The web app, the desktop chat and the Chrome extension are Cloud only. The command line tool and the VS Code extension support all three for coding work. A session on a local model or your own key stays on your machine. A Cloud session is also saved to your account's chat history.

The rules below apply wherever a mode exists.

## Each mode is a contract

In early versions, each app answered for itself what a mode meant. Where does Local keep its data? Does a key-based call bill the user's key or ours? What happens when a route is down? Two apps gave different answers.

Now one typed object writes the answers down, and our server code reads it. For each mode it records:

- where conversation content comes to rest: the device, the user's provider, or our cloud;
- whose credential pays for and is named on the provider call;
- what may serve a turn when the chosen route cannot;
- whether our cloud may be reached at all;
- whether content syncs to other devices;
- whether reaching the cloud needs a person to approve it first.

The failover rule shows the difference best. Local refuses: if the local model cannot answer, the turn fails with a clear reason. Bring your own key may fail over only to another route on the user's own key. Managed Cloud may use any eligible route. A refusal is the only answer that cannot leak, so the stricter modes choose it.

## Looser needs a yes

The three modes are ordered from strictest to loosest: Local, then your own key, then Cloud. The rule is written once, as a small function with its own tests, and each app enforces it in its own code. Moving to a stricter mode never needs approval. Moving to a looser one always does, because the data the user already produced was produced under the stricter promise. Without an approval the answer is no.

An unreadable mode is read as Local. If the code cannot tell which promise applies, it assumes the strictest one. Blocking a request is safe. Leaking one is not.

## The server checks the crossing

On our servers, some provider calls pass through an egress check built on that contract. It is written to refuse a call in four cases:

- The payload contains something that looks like a credential, such as an API key in a pasted file. This rule holds in every mode, Cloud included. A key that reaches a provider has been disclosed to it, whoever owns the route.
- A call that should run on the user's own key would run on ours.
- A Local turn would fall back to another route without approval.
- A fallback for a key-based turn would leave the user's key.

Each refusal returns a clear error to the app and writes an audit event.

The calls that use the check today run in Cloud on our own key, so the credential rule is the one that acts. Ordinary chat has its own rule for a key in a message. A personal account is warned by default. A workspace has the key removed by default, and can choose to block the message.

The model router honors the same boundary. A workspace can limit which modes its members may use, and the router refuses a request in any other mode before it looks at a model. A model is only eligible if it has a route in the request's mode. Being in the catalog never authorizes a call across modes.

## On the device: a guard around fetch

The strongest promise is Local: nothing leaves the device. On the phone, the app's requests to our servers go through a wrapper around \`fetch\`. The wrapper reads the current mode before any network I/O. In Local, it throws on any request to our cloud.

The list of our cloud hosts lives in one shared package. This came from a real bug. The desktop and phone apps each used to keep their own list, and the lists drifted. Each app blocked a host the other missed. The fix was to merge them into one list that both apps import. Adding a host to it can only block more.

Hosts of model providers are left off that list on purpose. In the apps that offer Bring your own key, a request goes from the device to the provider with the user's own key, and it must never be blocked by a rule meant for our servers.

A few requests to our servers are allowed in Local, and each one has a reason. Sign-in has to work in either mode. Account data rights, such as deleting your account or exporting your data, must not depend on sharing anything with model providers. Accepting our terms and confirming your age have to work before Cloud can open. Turning off Cloud must be able to stop work you scheduled earlier. And if you choose to report a piece of content, that one report goes out when you press Send. Each of these is limited to exact requests, and nothing else gets through.

## Local means this machine

A Local label is a claim about where the bytes go. A user could point a "local" model setting at a server elsewhere on the network, and the chat would leave the machine while still showing the Local badge.

So a local model address must be a loopback address. Anything else is refused, because a chat sent there would leave the machine.

## Into Cloud on the phone

On the phone, Local is the default. Entering Cloud asks one question first: may we share your messages with these AI providers? The prompt names the providers the app can route to.

The answer is stored for the signed-in account and for that list of providers. If another account signs in, the answer does not carry over. If a new provider joins the list, the app asks again. Saying no leaves the app in Local. Turning sharing off later returns the app to Local and pauses scheduled tasks and running work, so nothing keeps sending data in the background.

## A conversation keeps its mode

Switching the app's mode does not move existing chats. A Local chat on the phone refuses Cloud models, and a Cloud chat refuses local models. The app explains that you need a separate chat for the other mode.

The other apps follow the same rule in their own way:

- In the command line tool, continuing Local work in the cloud creates a new session that inherits no messages from the old one. Context you did not choose is never written to the new session, not even briefly.
- In the Chrome extension, a chat joins your account history only if every turn ran in Cloud. One Local, key-based or unknown turn keeps it in the browser for good.
- Some server features ask a model a small helper question about a turn, such as whether a memory is worth saving. These refuse Local and key-based sessions twice: once when the server decides what may run, and again inside the evaluator, in case the first check is ever bypassed.

## Proving it in CI

Rules like these break quietly. A new code path forgets to check the mode, and nothing fails until data is already in the wrong place.

So the boundary has its own CI check. It runs contract tests across the apps and fails the build if any of those test files is missing. The tests pin behavior such as: a local model ID is never treated as a cloud model, a local server address must be on this machine, a chat holding a local answer is recognized before a cloud turn is built, and a credential in a payload blocks the hand-off and never appears in what is stored.

## What we learned

Name the promise each mode makes and write it down as data, so no app can answer differently. Order the modes and make loosening a decision a person makes. Treat anything unreadable as the strictest case. Keep one list of hosts, not one per app. And prove the boundary with tests that fail when it breaks.`,
};
