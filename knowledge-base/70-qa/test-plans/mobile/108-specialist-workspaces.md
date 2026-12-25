---
id: "PLAN-mobile-108"
type: "test-plan"
title: "Mobile · 108. Specialist workspaces"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "mobile"
area: "108"
---
# Mobile · 108. Specialist workspaces

9 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/mobile/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S108.09 Financial research workspace.

- **Expected:** A research workspace for financial questions (markets, instruments, filings) with sourced, cited output.
- **Code:** done. Evidence present: apps/web/lib/connectors/directory/sources/vendor-directory.json:2803; apps/web/lib/connectors/directory/sources/vendor-directory.json:2808; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:2; apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:1307; apps/mobile/src/features/chat/components/AddToChatSheet.tsx:235
- **Where to find it:** Chat > Message input > Add to chat (+) > Deep research; results appear in Reports (drawer) (labels found in the code)
- **Needs:** a Cloud account on a plan that grants Deep research

## S108.10 Company research.

- **Expected:** The user researches a company and gets a sourced profile (business, financials, news, competitors).
- **Code:** done. Evidence present: apps/web/lib/connectors/directory/sources/vendor-directory.json:2803; apps/web/lib/connectors/directory/sources/vendor-directory.json:2808; apps/web/app/api/llm/v1/chat/completions/route.ts:847; apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:2; apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:1307; apps/mobile/src/features/chat/components/AddToChatSheet.tsx:235
- **Where to find it:** Chat > Message input > Add to chat (+) > Deep research; results appear in Reports (drawer) (labels found in the code)
- **Needs:** a Cloud account on a plan that grants Deep research

## S108.17 Legal research workspace.

- **Expected:** A legal-research workspace searches case law and statutes and returns cited authorities.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:2; apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:1307; apps/mobile/src/features/chat/components/AddToChatSheet.tsx:235; apps/web/lib/connectors/directory/sources/vendor-directory.json:1748; apps/web/lib/connectors/directory/sources/vendor-directory.json:4748; apps/web/lib/connectors/directory/sources/vendor-directory.json:2108; apps/web/app/api/llm/v1/chat/completions/route.ts:847
- **Where to find it:** Chat > Message input > Add to chat (+) > Connectors (for CourtListener, Descrybe, Midpage) or Deep research (labels found in the code)
- **Needs:** a Cloud account; a legal connector may need its own sign-in

## S108.19 Contract review.

- **Expected:** A contract-review flow extracts clauses, flags risks and suggests redlines against a playbook.
- **Code:** done. Evidence present: .agents/skills/review-contract/SKILL.md:3; .agents/skills/triage-nda/SKILL.md:3; skills-lock.json:19; skills-lock.json:19; apps/web/lib/services/skill-catalog-service.ts:192; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1082; THIRD_PARTY_LICENSES.md:251
- **Where to find it:** Settings > Customize > Skills > find review-contract > Install > Use in chat (labels found in the code)
- **Needs:** a Cloud account, and a contract file to upload

## S108.20 Scientific research workspace.

- **Expected:** A scientific-research workspace searches literature/papers and produces cited syntheses.
- **Code:** done. Evidence present: apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts:2; apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx:1307; apps/mobile/src/features/chat/components/AddToChatSheet.tsx:235; apps/web/lib/connectors/directory/sources/vendor-directory.json:1588; apps/web/lib/connectors/directory/sources/vendor-directory.json:388; apps/web/app/api/llm/v1/chat/completions/route.ts:847
- **Where to find it:** Chat > Message input > Add to chat (+) > Connectors (Consensus, alphaXiv) or Deep research (labels found in the code)
- **Needs:** a Cloud account

## S108.26 Sales and CRM workflows.

- **Expected:** The user runs sales/CRM workflows (look up and update contacts, deals, pipelines) from the product.
- **Code:** done. Evidence present: .agents/skills/pipeline-review/SKILL.md:3; .agents/skills/deal-review/SKILL.md:3; skills-lock.json:19; skills-lock.json:19; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1073; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1082
- **Where to find it:** Settings > Customize > Skills > find pipeline-review or deal-review > Install > Use in chat (labels found in the code)
- **Needs:** a Cloud account; a CRM connector turned on for live data

## S108.27 Customer-support workflows.

- **Expected:** The user runs customer-support workflows (triage, reply, update tickets) from the product.
- **Code:** done. Evidence present: .agents/skills/ticket-triage/SKILL.md:3; .agents/skills/draft-response/SKILL.md:3; .agents/skills/customer-escalation/SKILL.md:3; skills-lock.json:19; skills-lock.json:19; skills-lock.json:19; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1082
- **Where to find it:** Settings > Customize > Skills > find ticket-triage, draft-response or customer-escalation > Install > Use in chat (labels found in the code)
- **Needs:** a Cloud account; a sample support ticket text

## S108.28 HR and recruiting workflows.

- **Expected:** The user runs HR/recruiting workflows (job posts, candidate pipeline, interviews) from the product.
- **Code:** done. Evidence present: .agents/skills/recruiting-pipeline/SKILL.md:3; .agents/skills/interview-prep/SKILL.md:3; skills-lock.json:19; skills-lock.json:19; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:1082
- **Where to find it:** Settings > Customize > Skills > find recruiting-pipeline or interview-prep > Install > Use in chat (labels found in the code)
- **Needs:** a Cloud account

## S108.33 Travel planning and reservations.

- **Expected:** The user plans a trip (itinerary, places, routes) and can make reservations from the product.
- **Code:** done. Evidence moved: apps/mobile/src/features/chat/utils/clarifyCard.ts:10 (quoted code not found in the file now); apps/mobile/src/features/chat/components/InteractiveCardBlock.tsx:1116
- **Where to find it:** Chat > Message input: ask for a trip plan; the itinerary card appears in the reply, with Walking directions in Google Maps as a route link (labels found in the code)
- **Needs:** a Cloud account; the card appears only when the assistant returns one
