---
title: Local, your own key and Cloud
description: The three places a model can run, which apps support each one, and what data goes where in each case.
updated: 2026-12-25
---

Every request to a model takes one of three routes. The route decides who serves the model, who pays for it, and where your words go. The apps label the route you are on and never change it without asking you.

| Route        | Who serves the model                          | Who pays                      | Apps                 |
| ------------ | --------------------------------------------- | ----------------------------- | -------------------- |
| Local        | A model running on your own device            | Nobody                        | CLI, VS Code, Mobile |
| Your own key | The provider whose key you saved              | You, on your provider account | {{BYOK.surfaces}}    |
| Cloud        | A provider {{NAME.company}} routes to for you | Your {{NAME.company}} plan    | Every app            |

## Local

A Local request never leaves your device for the model. In the CLI and VS Code, the model runs in Ollama or LM Studio on your machine. On Mobile, it runs on the phone.

Local sessions are stored on the device. The CLI keeps them under `~/.agiworkforce/`, and they do not join the chat history in your account.

Two things can still use the network in a Local session, so check them separately: tools and connectors you allow, which reach the services they are built for, and a signed-in CLI, which may refresh the model catalog when it starts.

## Your own key

You save a key from a provider, such as Anthropic or OpenAI, and requests go from your machine to that provider with your key. They do not pass through the {{NAME.company}} gateway, and they are not billed to your plan. The provider's prices, limits and data terms apply, so read them before you use a key.

Keys you save with `agi login <provider>` are kept in your operating system's credential store. On Linux, or when `AGIWORKFORCE_NO_KEYRING` is set, they are kept in files in the CLI's configuration folder instead. [Bring your own provider keys](/help/byok-provider-keys) covers supported providers and custom endpoints. If you run your own deployment, [Provider-key configuration](/docs/byok-env) shows the server-side settings.

{{BYOK.availability}}

## Cloud

Cloud is what the web app, Desktop and Chrome always use, and what the other apps use when you sign in and choose it.

- **Your messages** go to {{NAME.company}} servers, which send each request to a provider that serves the chosen model. Auto only picks routes that meet the privacy rules for the request and your workspace.
- **Your chats, projects, files and memory** are stored in your account so they sync between apps. The database is on a server {{NAME.company}} runs itself in the United States. Files are stored with Cloudflare.
- **Training.** {{NAME.company}} does not use your conversations to train its own models.
- **Usage** counts against your plan's allowance. When it runs out, Cloud requests stop until it resets. Local and your own key are not affected.

The [sub-processors list](/subprocessors) names the companies that handle Cloud data, and the [Trust centre](/trust) shows the controls we have and the ones we do not have yet.

## Moving between routes

Nothing moves silently from one route to another.

- Continuing a Local chat with your own key is a separate step. You choose what context to carry, see exactly what will be sent and to which provider, and confirm. The result is a new session labelled with that provider.
- CLI and VS Code sessions stay on your machine. They do not appear in your Cloud chat history unless you hand one over yourself.
- A workspace administrator can allow or block model developers, providers and models for everyone in the workspace.

## Temporary chats

A temporary chat on Cloud stays out of your history, memory and Library. It is still held for up to 30 days so an unfinished reply can resume, then removed. [Temporary chats](/help/temporary-chats) has the full rules.
