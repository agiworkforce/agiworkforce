---
id: "PLAN-chrome-058"
type: "test-plan"
title: "Chrome · 58. MCP and interactive extension products"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "58"
---
# Chrome · 58. MCP and interactive extension products

2 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S58.24 Site-provided tools such as WebMCP as a distinct category.

- **Expected:** Tools a website provides (e.g. WebMCP) appear to the assistant as their own category, distinct from connectors.
- **Code:** done. Evidence moved: apps/extension/src/background.ts:4325 (quoted code not found in the file now); apps/extension/src/features/computer-use/agentLoop.ts:527 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. Site tools reach the assistant as two model tools, discover_site_tools and call_site_tool (apps/extension/src/features/computer-use/browserToolDefinitions.ts), and are shown in the activity log only; there is no separate category label in the UI, and connectors are labelled "Coming soon" in the side panel. The cited lines (background.ts:4325, agentLoop.ts:527) no longer hold the quoted code; the current site-tool handling is agentLoop.ts around lines 383-400 and background.ts WEBMCP handlers around lines 5735-5825.
- **Needs:** A Free or paid account, and a site that declares WebMCP tools (for example through navigator.modelContext). The repo has no test site for this.

## S58.25 Tool availability changing with site state.

- **Expected:** When the page state changes, the set of site-provided tools available to the assistant updates.
- **Code:** done. Evidence moved: apps/extension/src/features/computer-use/agentLoop.ts:636 (quoted code not found in the file now); apps/extension/src/background.ts:4326 (quoted code not found in the file now)
- **Where to find it:** no screen of its own. Tool updates come from content.ts (WEBMCP_TOOLS_CHANGED, startToolChangeReporting) and background.ts clears the per-tab list on navigation (invalidateWebMCPToolsForNavigation). The assistant only sees the change when it calls discover_site_tools again, so the tester cannot force the update from a visible control. The cited lines (agentLoop.ts:636, background.ts:4326) no longer hold the quoted code; the current handling is in webmcp.ts (watchForToolChanges) and background.ts around lines 2279-2314.
- **Needs:** A Free or paid account, and a site whose WebMCP tool set changes with page state. The repo has no such test site.
