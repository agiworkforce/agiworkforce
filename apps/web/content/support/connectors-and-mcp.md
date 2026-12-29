---
id: connectors-and-mcp
title: Connectors and MCP
path: /connectors
category: connectors
tags: connector, connectors, mcp, integration, github, tools, revoke, disconnect, permissions, always allow
updated: 2026-12-29
description: What connectors do, how to add and remove one and how tool permissions work.
scope: public
---

## What connectors do

{{AVAILABILITY.connectors}}

Connectors let AGI call an external system on your behalf, reading a repository,
querying a service, or running a tool exposed over MCP (Model Context Protocol).
Every connector is scoped to your own account.

## Adding a connector

Adding a connector requires connectors to be open. On the connectors page,
choose the connector and complete its authorization flow. A custom MCP endpoint
is added there too, with its own URL.

## Tool permissions

AGI asks for approval before a connector's tool sends, posts or changes anything,
and before any connector tool it does not know. A tool it knows only reads runs
without asking, unless your account is set to ask before every action. Choosing
"Always allow" saves that verdict so the same tool can run without prompting again.

## Removing a connector

Removing a connector deactivates it and clears the saved "Always allow" tool
permissions at the same time, so a later reconnect starts from a clean approval
state. AGI asks the provider to revoke every account you connected through it,
not only the one AGI treated as the default, and deletes the credentials it held
for them.

Disconnecting a Google connector also removes what it sent to your chats and
routine runs, and this cannot be undone. It starts when you disconnect and a
daily check removes anything left. Your messages and the answers stay, even
where they quote a mail or a file, and so do Drive files you added to a project;
delete the chat or the file to remove those. Uninstalling a plugin disconnects
the connectors it added, with the same effect.

## Custom MCP connections and plans

The number of custom MCP connections available depends on your plan.

{{#purchase}}

The pricing page lists that limit once connectors are open.

{{/purchase}}

## Where connectors are managed

Connectors are added and authorized in AGI Chat on the web. In the CLI,
`agi connectors` lists your account's connectors, and
`agi connectors disconnect <connector>` asks before it disconnects one. A
connector you disconnect there is gone from every app until you connect it
again. The Chrome extension does not list or authorize connectors.
