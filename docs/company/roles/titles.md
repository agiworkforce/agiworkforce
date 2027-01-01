# Title map

Status: Current
Owner: Founder + platform lead
Last updated: 2026-12-31

Which role holds the work of each job title. It answers only that: what a role is, and which agent
does its work, is in [README.md](README.md).

Every title from the founder's three lists, mapped to the role that holds its work. Each title
appears once in its list's table; one role may hold several titles.

An agent team has one lead, the main session: teammates have no Agent or Workflow tool and
cannot spawn, assign or manage other teammates. So an executive or people-management title maps
to the Team Lead (main session) plus the department's lead agent, which holds that department's
working judgement. A title named "manager" whose work an agent holds (programs, releases, beta,
support operations) maps to that agent. This product trains no models, so model-training titles
map to the closest real owner with a note.

## List 1: the founder's first roster (52 titles)

| Title                             | Role                                | Note                                                                                           |
| --------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| founder-chief-of-staff            | founder-chief-of-staff              |                                                                                                |
| product-manager                   | product-manager                     |                                                                                                |
| product-strategist                | product-strategist                  |                                                                                                |
| market-competitor-researcher      | market-competitor-researcher        |                                                                                                |
| customer-feedback-analyst         | customer-feedback-analyst           |                                                                                                |
| product-prioritization-specialist | product-prioritization-specialist   |                                                                                                |
| system-architect                  | principal-software-architect        |                                                                                                |
| backend-engineer                  | backend-engineer                    |                                                                                                |
| frontend-engineer                 | web-frontend-engineer               | web app only; each other surface has its own engineer                                          |
| mobile-engineer                   | mobile-engineer                     | native iOS and Android code to ios-engineer and android-engineer                               |
| desktop-engineer                  | desktop-engineer                    |                                                                                                |
| cli-engineer                      | cli-engineer                        |                                                                                                |
| chrome-extension-engineer         | chrome-extension-engineer           |                                                                                                |
| vscode-extension-engineer         | vscode-extension-engineer           |                                                                                                |
| ai-platform-engineer              | ai-platform-engineer                | tool loop to agent-systems-engineer, retrieval to memory-rag-engineer, prompts to llm-engineer |
| database-engineer                 | database-engineer                   |                                                                                                |
| integrations-mcp-engineer         | api-integration-engineer            |                                                                                                |
| devops-infrastructure-engineer    | devops-engineer                     | CI, guards and agent config; hosting to infrastructure-engineer                                |
| security-privacy-engineer         | application-security-engineer       | privacy controls to privacy-engineer, auth to identity-access-security-engineer                |
| ui-designer                       | product-design-engineer             |                                                                                                |
| ux-researcher                     | ux-researcher                       |                                                                                                |
| design-system-guardian            | design-system-engineer              |                                                                                                |
| cross-platform-experience-auditor | cross-platform-integration-engineer | checks the surface map; device checks by the surface test engineers                            |
| accessibility-specialist          | accessibility-specialist            |                                                                                                |
| qa-strategist                     | qa-lead                             |                                                                                                |
| api-testing-engineer              | api-test-engineer                   |                                                                                                |
| end-to-end-testing-engineer       | cross-platform-e2e-engineer         |                                                                                                |
| cross-platform-testing-engineer   | cross-platform-e2e-engineer         | device suites to mobile-test-engineer and desktop-test-engineer                                |
| performance-benchmark-engineer    | performance-test-engineer           |                                                                                                |
| test-evidence-analyst             | test-evidence-analyst               |                                                                                                |
| release-readiness-auditor         | release-readiness-auditor           |                                                                                                |
| product-marketing-strategist      | product-marketing-strategist        |                                                                                                |
| brand-strategist                  | brand-strategist                    |                                                                                                |
| content-creator                   | content-creator                     |                                                                                                |
| social-media-manager              | social-media-manager                |                                                                                                |
| seo-aeo-geo-specialist            | seo-aeo-geo-specialist              |                                                                                                |
| reddit-community-manager          | reddit-community-manager            |                                                                                                |
| product-hunt-launch-specialist    | product-hunt-launch-specialist      |                                                                                                |
| app-store-optimization-specialist | app-store-optimization-specialist   |                                                                                                |
| growth-experiment-specialist      | growth-experiment-specialist        |                                                                                                |
| demo-video-producer               | demo-video-producer                 |                                                                                                |
| customer-support-specialist       | customer-support-specialist         |                                                                                                |
| user-onboarding-specialist        | user-onboarding-engineer            |                                                                                                |
| support-analytics-reporter        | support-analytics-reporter          |                                                                                                |
| documentation-specialist          | documentation-specialist            |                                                                                                |
| project-manager                   | technical-program-manager           |                                                                                                |
| sprint-planner                    | sprint-planner                      |                                                                                                |
| experiment-tracker                | experiment-tracker                  |                                                                                                |
| product-analytics-reporter        | product-analytics-reporter          |                                                                                                |
| finance-cost-analyst              | finance-cost-analyst                |                                                                                                |
| legal-compliance-reviewer         | legal-compliance-reviewer           |                                                                                                |
| business-operations-analyst       | business-operations-analyst         |                                                                                                |

## List 2: the current role set (80 titles)

Each of the 80 roles maps to the agent file of the same name. The ten roles added on 2026-12-04
(list 3) and the generic profiles (`orch-*`, `Explore`) are not in this list.

| Department              | Agents                                                                                                                                                                                                                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| leadership              | engineering-process-manager, founder-chief-of-staff, principal-software-architect, technical-program-manager                                                                                                                                                                      |
| product                 | customer-feedback-analyst, market-competitor-researcher, product-analyst, product-manager, product-prioritization-specialist, product-strategist                                                                                                                                  |
| platform                | agent-systems-engineer, ai-evaluation-engineer, ai-platform-engineer, api-integration-engineer, backend-engineer, billing-subscription-engineer, database-engineer, memory-rag-engineer                                                                                           |
| apps                    | chrome-extension-engineer, cli-engineer, cross-platform-integration-engineer, desktop-engineer, mobile-engineer, vscode-extension-engineer, web-frontend-engineer                                                                                                                 |
| design                  | accessibility-specialist, design-system-engineer, localization-specialist, product-design-engineer, ux-researcher                                                                                                                                                                 |
| quality                 | api-test-engineer, cross-platform-e2e-engineer, desktop-test-engineer, frontend-test-engineer, independent-quality-auditor, integration-test-engineer, mobile-test-engineer, performance-test-engineer, qa-lead, regression-test-engineer, test-evidence-analyst                  |
| security-infrastructure | application-security-engineer, backup-disaster-recovery-engineer, devops-engineer, identity-access-security-engineer, infrastructure-engineer, performance-optimization-engineer, site-reliability-engineer, trust-safety-specialist                                              |
| knowledge               | developer-experience-engineer, engineering-standards-auditor, project-knowledge-manager, technical-decision-recorder, technical-documentation-engineer                                                                                                                            |
| release                 | app-store-release-specialist, beta-testing-coordinator, launch-operations-manager, release-manager, release-readiness-auditor, user-onboarding-engineer                                                                                                                           |
| marketing               | app-store-optimization-specialist, brand-strategist, content-creator, demo-video-producer, developer-advocate, growth-experiment-specialist, product-hunt-launch-specialist, product-marketing-strategist, reddit-community-manager, seo-aeo-geo-specialist, social-media-manager |
| support                 | customer-support-specialist, documentation-specialist, support-analytics-reporter                                                                                                                                                                                                 |
| business                | business-operations-analyst, experiment-tracker, finance-cost-analyst, legal-compliance-reviewer, product-analytics-reporter, sprint-planner                                                                                                                                      |

## List 3: job titles (81 titles)

| Title                                    | Role                                                     | Note                                                                                                     |
| ---------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Chief Technology Officer                 | Team Lead (main session) + principal-software-architect  | lead agent for engineering, technical direction                                                          |
| Vice President of Engineering            | Team Lead (main session) + technical-program-manager     | lead agent for engineering, delivery                                                                     |
| Director of Engineering                  | Team Lead (main session) + technical-program-manager     | lead agent for engineering, delivery                                                                     |
| Engineering Manager                      | Team Lead (main session) + engineering-process-manager   | lead agent for engineering, process                                                                      |
| Principal Software Architect             | principal-software-architect                             |                                                                                                          |
| Technical Program Manager                | technical-program-manager                                |                                                                                                          |
| Chief Product Officer                    | Team Lead (main session) + product-strategist            | lead agent for product, strategy                                                                         |
| Director of Product Management           | Team Lead (main session) + product-manager               | lead agent for product                                                                                   |
| Senior Product Manager                   | product-manager                                          |                                                                                                          |
| Technical Product Manager                | product-manager                                          | technical placement from principal-software-architect                                                    |
| Product Analyst                          | product-analyst                                          | metrics readouts to product-analytics-reporter                                                           |
| Product Operations Manager               | business-operations-analyst                              | operating procedures and vendor inventory; feedback routing to customer-feedback-analyst                 |
| Principal Software Engineer              | principal-software-engineer                              |                                                                                                          |
| Staff Software Engineer                  | principal-software-engineer                              | single-owner work goes to that owner                                                                     |
| Senior Backend Software Engineer         | backend-engineer                                         |                                                                                                          |
| Senior Frontend Software Engineer        | web-frontend-engineer                                    |                                                                                                          |
| Full-Stack Software Engineer             | backend-engineer                                         | with web-frontend-engineer in one plan; principal-software-engineer only when the change cannot be split |
| Mobile Application Engineer              | mobile-engineer                                          |                                                                                                          |
| iOS Engineer                             | ios-engineer                                             |                                                                                                          |
| Android Engineer                         | android-engineer                                         |                                                                                                          |
| Desktop Application Engineer             | desktop-engineer                                         |                                                                                                          |
| Developer Tools Engineer                 | cli-engineer                                             | editor tooling to vscode-extension-engineer, local setup to developer-experience-engineer                |
| Browser Extension Engineer               | chrome-extension-engineer                                |                                                                                                          |
| API Engineer                             | backend-engineer                                         | routes; shared contracts to api-integration-engineer                                                     |
| Database Engineer                        | database-engineer                                        |                                                                                                          |
| Data Engineer                            | data-engineer                                            |                                                                                                          |
| Integration Engineer                     | api-integration-engineer                                 |                                                                                                          |
| Payments and Billing Engineer            | billing-subscription-engineer                            |                                                                                                          |
| AI/ML Engineer                           | ai-platform-engineer                                     | tool loop to agent-systems-engineer, retrieval to memory-rag-engineer                                    |
| Machine Learning Engineer                | ai-platform-engineer                                     | no model training here; the closest work is choosing and serving models                                  |
| Machine Learning Infrastructure Engineer | ai-platform-engineer                                     | no training clusters; provider runtime and local inference hosts                                         |
| LLM Engineer                             | llm-engineer                                             |                                                                                                          |
| AI Research Engineer                     | ai-evaluation-engineer                                   | no model research or training; measured prompt and route experiments                                     |
| NLP Engineer                             | memory-rag-engineer                                      | no model training; embeddings, retrieval and context assembly                                            |
| Data Scientist                           | product-analytics-reporter                               | no model training; funnels, cohorts and experiment readouts                                              |
| Applied Scientist                        | ai-evaluation-engineer                                   | no model training; evaluation suites and quality gates                                                   |
| Director of Product Design               | Team Lead (main session) + product-design-engineer       | lead agent for design                                                                                    |
| Senior Product Designer                  | product-design-engineer                                  |                                                                                                          |
| UI Designer                              | product-design-engineer                                  |                                                                                                          |
| UX Designer                              | product-design-engineer                                  |                                                                                                          |
| UX Researcher                            | ux-researcher                                            |                                                                                                          |
| Interaction Designer                     | product-design-engineer                                  |                                                                                                          |
| Design Systems Designer                  | design-system-engineer                                   |                                                                                                          |
| Accessibility Specialist                 | accessibility-specialist                                 |                                                                                                          |
| Director of Quality Engineering          | Team Lead (main session) + qa-lead                       | lead agent for quality                                                                                   |
| QA Manager                               | Team Lead (main session) + qa-lead                       | lead agent for quality                                                                                   |
| Quality Assurance Engineer               | frontend-test-engineer                                   | web; other surfaces to the surface test engineer qa-lead names                                           |
| QA Automation Engineer                   | cross-platform-e2e-engineer                              |                                                                                                          |
| Software Development Engineer in Test    | integration-test-engineer                                | harness and seam tests in brief globs                                                                    |
| API Test Engineer                        | api-test-engineer                                        |                                                                                                          |
| Performance Test Engineer                | performance-test-engineer                                |                                                                                                          |
| Mobile QA Engineer                       | mobile-test-engineer                                     |                                                                                                          |
| Desktop QA Engineer                      | desktop-test-engineer                                    |                                                                                                          |
| Test Analyst                             | test-evidence-analyst                                    |                                                                                                          |
| Reliability Test Engineer                | reliability-test-engineer                                |                                                                                                          |
| Chief Information Security Officer       | Team Lead (main session) + application-security-engineer | lead agent for security                                                                                  |
| Application Security Engineer            | application-security-engineer                            |                                                                                                          |
| Product Security Engineer                | identity-access-security-engineer                        | access control in product features; threat models with application-security-engineer                     |
| Security Engineer                        | application-security-engineer                            | routes by area to identity-access, privacy or cloud-security engineers                                   |
| Cloud Security Engineer                  | cloud-security-engineer                                  |                                                                                                          |
| Privacy Engineer                         | privacy-engineer                                         |                                                                                                          |
| Security Auditor                         | security-auditor                                         |                                                                                                          |
| Director of Infrastructure Engineering   | Team Lead (main session) + infrastructure-engineer       | lead agent for infrastructure                                                                            |
| DevOps Engineer                          | devops-engineer                                          |                                                                                                          |
| Site Reliability Engineer                | site-reliability-engineer                                |                                                                                                          |
| Cloud Infrastructure Engineer            | infrastructure-engineer                                  |                                                                                                          |
| Platform Engineer                        | backend-engineer                                         | `packages/platform/*` under rule 6; internal tooling to developer-experience-engineer                    |
| Systems Engineer                         | cli-engineer                                             | Rust crates and runtime protocol; hosting to infrastructure-engineer                                     |
| Build and Release Engineer               | release-manager                                          | CI builds to devops-engineer                                                                             |
| Database Administrator                   | database-administrator                                   |                                                                                                          |
| Technical Writer                         | technical-documentation-engineer                         | user help to documentation-specialist                                                                    |
| Documentation Manager                    | Team Lead (main session) + project-knowledge-manager     | lead agent for documentation and knowledge                                                               |
| Developer Experience Engineer            | developer-experience-engineer                            |                                                                                                          |
| Developer Relations Engineer             | developer-advocate                                       |                                                                                                          |
| Technical Content Specialist             | content-creator                                          | cookbook and API samples to developer-advocate                                                           |
| Release Manager                          | release-manager                                          |                                                                                                          |
| Beta Program Manager                     | beta-testing-coordinator                                 |                                                                                                          |
| Customer Success Manager                 | customer-support-specialist                              | no account management; customer relationships are the founder's                                          |
| Customer Support Engineer                | customer-support-specialist                              | reproduction through qa-lead                                                                             |
| Technical Support Specialist             | customer-support-specialist                              |                                                                                                          |
| Support Operations Manager               | customer-support-specialist                              | owns `support-operations.md`                                                                             |
