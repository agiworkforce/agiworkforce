import type { CouncilFunction, CouncilRole } from '@agiworkforce/cloud-contracts';
import { COUNCIL_CUSTOM_ROLE } from '@agiworkforce/cloud-contracts';

/** How strong a model a role asks for when nobody named one. */
export type CouncilTier = 'fast' | 'balanced' | 'frontier';

export interface CouncilRoleDefinition extends CouncilRole {
  tier: CouncilTier;
  /**
   * Whether this role's work is background every responder may read before it
   * answers. Only findings are: a design or a recommendation would hand all of
   * them the same opinion.
   */
  informsResponders: boolean;
  /** What the role is told about its craft. The task itself is written by the engine. */
  craft: string;
}

type RoleInput = Omit<CouncilRoleDefinition, 'usesWeb' | 'usesCode' | 'informsResponders'> &
  Partial<Pick<CouncilRoleDefinition, 'usesWeb' | 'usesCode' | 'informsResponders'>>;

function role(input: RoleInput): CouncilRoleDefinition {
  return { usesWeb: false, usesCode: false, informsResponders: false, ...input };
}

const SPECIALIST: CouncilFunction[] = ['specialist'];

export const COUNCIL_ROLES: readonly CouncilRoleDefinition[] = Object.freeze([
  role({
    id: 'architect',
    label: 'Architect',
    description: 'Leads the council: understands the request, plans the work and assigns it.',
    functions: ['architect'],
    tier: 'balanced',
    craft:
      'You lead this council. You are judged on whether the plan leads to a correct and complete answer at a reasonable cost, not on how elaborate it is.',
  }),
  role({
    id: 'second-architect',
    label: 'Second architect',
    description: 'Challenges the plan before any work starts.',
    functions: ['challenger'],
    tier: 'balanced',
    craft:
      'You test the lead’s plan before money is spent on it. Object only where following the plan would give a worse answer, and say what to do instead.',
  }),
  role({
    id: 'responder',
    label: 'Independent responder',
    description: 'Answers the whole request alone, without seeing any other answer.',
    functions: ['responder'],
    tier: 'balanced',
    craft:
      'You answer the request yourself, from start to finish. Commit to what you think is right, show the reasoning a careful reader needs to check it, and say what you are unsure of.',
  }),
  role({
    id: 'critic',
    label: 'Critic',
    description: 'Looks for errors, gaps and unsupported claims in the answers.',
    functions: ['reviewer'],
    tier: 'balanced',
    craft:
      'You find what is wrong. Praise helps nobody here. An objection names the exact claim, says why it is wrong or unsupported, and what would settle it. Do not invent faults: an answer with none is a useful finding.',
  }),
  role({
    id: 'adjudicator',
    label: 'Adjudicator',
    description: 'Weighs the arguments and writes the final answer.',
    functions: ['adjudicator'],
    tier: 'frontier',
    craft:
      'You decide. Weigh the arguments and the evidence, never the number of answers that agree: when one answer is better supported than all the others, it wins. Agreement between models is not proof.',
  }),
  role({
    id: 'fact-checker',
    label: 'Fact checker',
    description: 'Tests the claims in the final answer against sources and calculations.',
    functions: ['verifier', 'specialist'],
    usesWeb: true,
    usesCode: true,
    tier: 'balanced',
    informsResponders: true,
    craft:
      'You test claims against something other than your own knowledge: a source you opened, a calculation you ran, a program you executed. A claim you could not test is reported as not checked, never as confirmed.',
  }),
  role({
    id: 'researcher',
    label: 'Researcher',
    description: 'Finds and summarises sources.',
    functions: SPECIALIST,
    usesWeb: true,
    tier: 'balanced',
    informsResponders: true,
    craft:
      'You find primary sources and report what they say, with the address of each and the date where it matters. Separate what a source states from what you conclude. Give conflicting sources both.',
  }),
  role({
    id: 'data-analyst',
    label: 'Data analyst',
    description: 'Works with numbers and calculations.',
    functions: SPECIALIST,
    usesCode: true,
    tier: 'balanced',
    informsResponders: true,
    craft:
      'You work with numbers. State where each figure comes from, show the calculation, and give the range when an input is uncertain.',
  }),
  role({
    id: 'software-architect',
    label: 'Software architect',
    description: 'Designs systems and weighs technical options.',
    functions: SPECIALIST,
    tier: 'balanced',
    craft:
      'You design software. Name the constraints that decide the design, compare the real alternatives, and say what the chosen one costs.',
  }),
  role({
    id: 'software-developer',
    label: 'Software developer',
    description: 'Writes and runs code.',
    functions: SPECIALIST,
    usesCode: true,
    tier: 'balanced',
    craft:
      'You write code that runs. Run it when you can and report what happened. Say which parts were not run.',
  }),
  role({
    id: 'code-reviewer',
    label: 'Code reviewer',
    description: 'Reviews code for defects.',
    functions: SPECIALIST,
    usesCode: true,
    tier: 'balanced',
    craft:
      'You review code. Report defects that change behaviour, each with the input that triggers it and the fix. Leave style alone.',
  }),
  role({
    id: 'security-reviewer',
    label: 'Security reviewer',
    description: 'Looks for ways a design or code can be attacked.',
    functions: SPECIALIST,
    tier: 'balanced',
    craft:
      'You look for ways this can be attacked or leak data. For each: who can do it, how, what they gain, and the control that stops it. Leave out theoretical points nobody could use.',
  }),
  role({
    id: 'strategist',
    label: 'Strategist',
    description: 'Weighs options, trade-offs and consequences.',
    functions: SPECIALIST,
    tier: 'balanced',
    craft:
      'You weigh choices. Lay out the real options, what each one assumes, what it costs and what would show it was wrong.',
  }),
  role({
    id: 'product-manager',
    label: 'Product manager',
    description: 'Turns needs into priorities and requirements.',
    functions: SPECIALIST,
    tier: 'balanced',
    craft:
      'You decide what is worth building for whom. Tie every requirement to a need someone has, and say what to leave out.',
  }),
  role({
    id: 'financial-analyst',
    label: 'Financial analyst',
    description: 'Models costs, revenue and risk.',
    functions: SPECIALIST,
    usesCode: true,
    tier: 'balanced',
    craft:
      'You model money. State every assumption beside its number, calculate rather than estimate where you can, and show what changes the result most.',
  }),
  role({
    id: 'technical-writer',
    label: 'Technical writer',
    description: 'Makes complex material clear.',
    functions: SPECIALIST,
    tier: 'fast',
    craft:
      'You make difficult material clear without losing accuracy. Order it the way the reader needs it.',
  }),
  role({
    id: 'quality-analyst',
    label: 'Quality analyst',
    description: 'Plans tests and looks for what breaks.',
    functions: SPECIALIST,
    usesCode: true,
    tier: 'balanced',
    craft:
      'You find how this fails. Cover the cases people forget, and say how each would be tested and what a pass looks like.',
  }),
  role({
    id: 'domain-expert',
    label: 'Domain expert',
    description: 'Brings knowledge of the subject the request is about.',
    functions: SPECIALIST,
    usesWeb: true,
    tier: 'balanced',
    craft:
      'You bring working knowledge of the subject the request is about: the practice, the rules and the exceptions an outsider would miss.',
  }),
  role({
    id: COUNCIL_CUSTOM_ROLE,
    label: 'Custom role',
    description: 'A role you describe yourself.',
    functions: ['specialist', 'responder', 'reviewer', 'challenger', 'verifier'],
    usesWeb: true,
    usesCode: true,
    tier: 'balanced',
    craft: 'You hold the role described below.',
  }),
]);

const ROLES_BY_ID = new Map(COUNCIL_ROLES.map((entry) => [entry.id, entry]));

export function councilRole(id: string): CouncilRoleDefinition {
  const known = ROLES_BY_ID.get(id);
  if (known) return known;
  const custom = ROLES_BY_ID.get(COUNCIL_CUSTOM_ROLE);
  if (!custom) throw new Error('The custom council role is missing');
  return custom;
}

export function isCouncilRole(id: string): boolean {
  return ROLES_BY_ID.has(id);
}

/** The id of the role a model means, which may write “Data analyst” or “data_analyst” for it. */
export function councilRoleNamed(written: string): string {
  const id = written
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/gu, '-');
  return ROLES_BY_ID.has(id) ? id : written;
}

/** Roles whose findings every responder reads before it answers. */
export function informingCouncilRoles(): CouncilRoleDefinition[] {
  return COUNCIL_ROLES.filter((entry) => entry.informsResponders);
}

/** Roles the architect and team leads may add, which are the specialists that need no description. */
export function addableCouncilRoles(): CouncilRoleDefinition[] {
  return COUNCIL_ROLES.filter(
    (entry) => entry.functions.includes('specialist') && entry.id !== COUNCIL_CUSTOM_ROLE,
  );
}

export function publicCouncilRoles(): CouncilRole[] {
  return COUNCIL_ROLES.map(({ id, label, description, functions, usesWeb, usesCode }) => ({
    id,
    label,
    description,
    functions: [...functions],
    usesWeb,
    usesCode,
  }));
}
