import type {
  CouncilAgentStatus,
  CouncilCheck,
  CouncilFunction,
  CouncilHold,
  CouncilMessageKind,
  CouncilPriority,
  CouncilStage,
  CouncilTaskStatus,
} from '@agiworkforce/cloud-contracts';
import type { UiTranslate } from '@agiworkforce/ui';

/** A catalogue key and its English copy, kept together so neither is used without the other. */
export type Copy = readonly [key: string, english: string];

export const STAGE_NAME: Readonly<Record<CouncilStage, Copy>> = {
  plan: ['council.stage.plan', 'Plan'],
  challenge: ['council.stage.challenge', 'Plan review'],
  work: ['council.stage.work', 'Research and preparation'],
  respond: ['council.stage.respond', 'Independent answers'],
  review: ['council.stage.review', 'Review'],
  revise: ['council.stage.revise', 'Revision'],
  decide: ['council.stage.decide', 'Decision'],
  verify: ['council.stage.verify', 'Checks'],
  done: ['council.stage.done', 'Finished'],
};

export const STAGE_ACTIVITY: Readonly<Record<CouncilStage, Copy>> = {
  plan: ['council.activity.plan', 'Planning'],
  challenge: ['council.activity.challenge', 'Testing the plan'],
  work: ['council.activity.work', 'Researching and preparing'],
  respond: ['council.activity.respond', 'Answering independently'],
  review: ['council.activity.review', 'Reviewing the answers'],
  revise: ['council.activity.revise', 'Improving the answers'],
  decide: ['council.activity.decide', 'Writing the final answer'],
  verify: ['council.activity.verify', 'Checking the answer'],
  done: ['council.activity.done', 'Finishing'],
};

export const FUNCTION_NAME: Readonly<Record<CouncilFunction, Copy>> = {
  architect: ['council.group.architect', 'Architect'],
  challenger: ['council.group.challenger', 'Second architects'],
  specialist: ['council.group.specialist', 'Specialists'],
  responder: ['council.group.responder', 'Independent responders'],
  reviewer: ['council.group.reviewer', 'Critics'],
  verifier: ['council.group.verifier', 'Fact checkers'],
  adjudicator: ['council.group.adjudicator', 'Adjudicator'],
};

export const FUNCTION_DUTY: Readonly<Record<CouncilFunction, Copy>> = {
  architect: ['council.duty.architect', 'Reads the request and plans the council.'],
  challenger: ['council.duty.challenger', 'Test the plan before anything else starts.'],
  specialist: ['council.duty.specialist', 'Prepare what the answers need.'],
  responder: ['council.duty.responder', 'Each answers alone, without seeing the others.'],
  reviewer: ['council.duty.reviewer', 'Look for errors without knowing who wrote what.'],
  verifier: ['council.duty.verifier', 'Test the claims in the final answer.'],
  adjudicator: ['council.duty.adjudicator', 'Weighs the arguments and writes the final answer.'],
};

const ROLE_NAME: Readonly<Record<string, string>> = {
  architect: 'council.role.architect',
  'second-architect': 'council.role.secondArchitect',
  responder: 'council.role.responder',
  critic: 'council.role.critic',
  adjudicator: 'council.role.adjudicator',
  'fact-checker': 'council.role.factChecker',
  researcher: 'council.role.researcher',
  'data-analyst': 'council.role.dataAnalyst',
  'software-architect': 'council.role.softwareArchitect',
  'software-developer': 'council.role.softwareDeveloper',
  'code-reviewer': 'council.role.codeReviewer',
  'security-reviewer': 'council.role.securityReviewer',
  strategist: 'council.role.strategist',
  'product-manager': 'council.role.productManager',
  'financial-analyst': 'council.role.financialAnalyst',
  'technical-writer': 'council.role.technicalWriter',
  'quality-analyst': 'council.role.qualityAnalyst',
  'domain-expert': 'council.role.domainExpert',
  custom: 'council.role.custom',
};

const STARTER_NAME: Readonly<Record<string, string>> = {
  research: 'council.starter.research',
  'software-engineering': 'council.starter.softwareEngineering',
  'product-strategy': 'council.starter.productStrategy',
  'business-analysis': 'council.starter.businessAnalysis',
  'deep-reasoning': 'council.starter.deepReasoning',
  'low-cost': 'council.starter.lowCost',
};

const HOLD_SENTENCE: Readonly<
  Record<Exclude<CouncilHold['reason'], 'usage_limit'> | NonNullable<CouncilHold['detail']>, Copy>
> = {
  person: ['council.hold.person', 'You paused the council.'],
  not_started: [
    'council.hold.notStarted',
    'The council could not go on just now. Resume it to try again.',
  ],
  plan_approval: ['council.hold.planApproval', 'The plan is ready. Approve it to start the work.'],
  spend_limit: [
    'council.hold.spendLimit',
    'The council reached its limit. Raise it to go on, or finish with what is there.',
  ],
  agent_share: [
    'council.hold.agentShare',
    'An agent used its share of the limit. Raise the limit to go on, or finish with what is there.',
  ],
  agent_paused: ['council.hold.agentPaused', 'The council is waiting for an agent you paused.'],
};

export const AGENT_STATUS_NAME: Readonly<Record<CouncilAgentStatus, Copy>> = {
  waiting: ['council.agentStatus.waiting', 'Waiting'],
  working: ['council.agentStatus.working', 'Working'],
  paused: ['council.agentStatus.paused', 'Paused'],
  done: ['council.agentStatus.done', 'Done'],
  failed: ['council.agentStatus.failed', 'Failed'],
  cancelled: ['council.agentStatus.cancelled', 'Stopped'],
};

export const TASK_STATUS_NAME: Readonly<Record<CouncilTaskStatus, Copy>> = {
  pending: ['council.taskStatus.pending', 'Waiting'],
  assigned: ['council.taskStatus.assigned', 'Next'],
  in_progress: ['council.taskStatus.inProgress', 'In progress'],
  blocked: ['council.taskStatus.blocked', 'Blocked'],
  under_review: ['council.taskStatus.underReview', 'Under review'],
  completed: ['council.taskStatus.completed', 'Done'],
  failed: ['council.taskStatus.failed', 'Failed'],
  cancelled: ['council.taskStatus.cancelled', 'Stopped'],
  skipped: ['council.taskStatus.skipped', 'Skipped'],
};

export const MESSAGE_KIND_NAME: Readonly<Record<CouncilMessageKind, Copy>> = {
  direct: ['council.messageKind.direct', 'Message'],
  team: ['council.messageKind.team', 'Team message'],
  announcement: ['council.messageKind.announcement', 'Announcement'],
  assignment: ['council.messageKind.assignment', 'Assignment'],
  review_request: ['council.messageKind.reviewRequest', 'Review request'],
  escalation: ['council.messageKind.escalation', 'Escalation'],
  completion: ['council.messageKind.completion', 'Finished'],
  instruction: ['council.messageKind.instruction', 'Instruction'],
};

export const PRIORITY_NAME: Readonly<Record<CouncilPriority, Copy>> = {
  economy: ['council.priority.economy', 'Economy'],
  balanced: ['council.priority.balanced', 'Balanced'],
  quality: ['council.priority.quality', 'Quality'],
};

export const PRIORITY_DUTY: Readonly<Record<CouncilPriority, Copy>> = {
  economy: ['council.priority.economyDetail', 'Picks the least expensive models that can do it.'],
  balanced: ['council.priority.balancedDetail', 'Picks mid-range models and a strong final judge.'],
  quality: ['council.priority.qualityDetail', 'Picks the strongest models and uses much more.'],
};

export const CHECK_METHOD_NAME: Readonly<Record<CouncilCheck['method'], Copy>> = {
  calculation: ['council.check.calculation', 'Recalculated'],
  source: ['council.check.source', 'Compared with its source'],
  tool: ['council.check.tool', 'Tested with a tool'],
  model: ['council.check.model', 'Read by another model'],
};

export const CHECK_RESULT_NAME: Readonly<Record<CouncilCheck['result'], Copy>> = {
  passed: ['council.check.passed', 'Holds'],
  failed: ['council.check.failed', 'Does not hold'],
  not_checked: ['council.check.notChecked', 'Not checked'],
};

export function say(t: UiTranslate, copy: Copy): string {
  return t(copy[0], copy[1]);
}

/** What a held council waits for. Only the server can say what the account's own usage limit is. */
export function holdSentence(t: UiTranslate, hold: CouncilHold): string {
  if (hold.reason === 'usage_limit') return hold.message;
  return say(t, HOLD_SENTENCE[hold.detail ?? hold.reason]);
}

/** The role's name in the reader's language when this app knows the role, and the server's otherwise. */
export function roleName(t: UiTranslate, role: string, label: string): string {
  const key = ROLE_NAME[role];
  return key ? t(key, label) : label;
}

export function starterName(t: UiTranslate, id: string, name: string): string {
  const key = STARTER_NAME[id];
  return key ? t(key, name) : name;
}

/** A seat or an agent: its own name when it has one, and its role's otherwise. */
export function memberName(
  t: UiTranslate,
  member: { name?: string; role: string; roleLabel: string },
): string {
  const role = roleName(t, member.role, member.roleLabel);
  const own = member.name?.trim();
  if (!own || own === member.roleLabel) return role;
  // Agents that share a role are numbered by the server: "Critic 2".
  const number = own.startsWith(`${member.roleLabel} `)
    ? /^\d+$/.exec(own.slice(member.roleLabel.length + 1))?.[0]
    : undefined;
  return number ? `${role} ${number}` : own;
}
