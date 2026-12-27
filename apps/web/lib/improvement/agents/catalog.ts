/**
 * The AI employees. What each one may use and can never do is fixed here, in code that no
 * agent may edit; the founder's stored row only narrows it or chooses among the tiers it
 * lists. A tier is a role in the model family registry, never a model.
 */

export const IMPROVEMENT_AGENT_KEYS = [
  'support_assistant',
  'feedback_analyst',
  'issue_investigator',
  'software_engineer',
  'code_reviewer',
  'release_watcher',
] as const;
export type ImprovementAgentKey = (typeof IMPROVEMENT_AGENT_KEYS)[number];

export const AGENT_MODEL_TIERS = ['fast', 'balanced', 'frontier'] as const;
export type AgentModelTier = (typeof AGENT_MODEL_TIERS)[number];

/** The tier of an employee that is code only and never calls a model. */
export const NO_MODEL_TIER = 'none';

export interface ImprovementAgentDefinition {
  readonly key: ImprovementAgentKey;
  readonly name: string;
  readonly role: string;
  readonly tools: readonly string[];
  readonly limits: readonly string[];
  readonly modelTiers: readonly string[];
  readonly defaultTier: string;
  /** Works on whatever tier this other employee has, because one task carries one tier. */
  readonly tierOf?: ImprovementAgentKey;
  readonly defaultDailyBudgetMicrousd: number;
  /** What the founder may change here. Anything else has its own control, or is not a choice. */
  readonly editable: {
    readonly enabled: boolean;
    readonly instructions: boolean;
    readonly dailyBudget: boolean;
  };
}

const EVERYTHING = { enabled: true, instructions: true, dailyBudget: true } as const;

export const IMPROVEMENT_AGENTS: Readonly<Record<ImprovementAgentKey, ImprovementAgentDefinition>> =
  {
    support_assistant: {
      key: 'support_assistant',
      name: 'Support assistant',
      role: 'Answers customers from the help articles and the facts of their own account, and hands a case to a person when it cannot help. Its on and off switch is the support assistant lever, and its daily limits are the support call ceilings.',
      tools: [
        'Read the help articles',
        'Read facts of the account that is asking',
        'Read the public status of a known problem',
        'Prepare an action the customer must confirm',
        'Hand the case to a person',
      ],
      limits: [
        'Never changes the status of a product problem',
        'Never sees another customer’s account',
        'Never carries out an action the customer did not confirm',
      ],
      modelTiers: ['fast'],
      defaultTier: 'fast',
      defaultDailyBudgetMicrousd: 0,
      editable: { enabled: false, instructions: false, dailyBudget: false },
    },
    feedback_analyst: {
      key: 'feedback_analyst',
      name: 'Feedback analyst',
      role: 'Reads each report, says what kind of problem it is and which known problem it matches.',
      tools: [
        'Read one report with secrets removed',
        'Read the known problems the search found for it',
      ],
      limits: [
        'Never decides that a problem is fixed',
        'Never starts engineering work',
        'Never writes to a customer',
      ],
      modelTiers: ['fast', 'balanced'],
      defaultTier: 'fast',
      defaultDailyBudgetMicrousd: 5_000_000,
      editable: EVERYTHING,
    },
    issue_investigator: {
      key: 'issue_investigator',
      name: 'Issue investigator',
      role: 'Reads the code to find the cause of a problem and says what would fix it.',
      tools: [
        'Read the repository',
        'Search the repository',
        'Read the description of the problem',
      ],
      limits: [
        'Never changes a file',
        'Never sees what a customer wrote, only the analyst’s description',
        'Has no shell, no network and no credential',
      ],
      modelTiers: ['balanced', 'frontier'],
      defaultTier: 'balanced',
      defaultDailyBudgetMicrousd: 20_000_000,
      editable: EVERYTHING,
    },
    software_engineer: {
      key: 'software_engineer',
      name: 'Software engineer',
      role: 'Writes the change and a test that fails without it. The runner checks it and opens the pull request.',
      tools: [
        'Read and edit files in its own copy of the repository',
        'Read what the investigator found',
      ],
      limits: [
        'Never merges or deploys',
        'Never edits agent rules, checks, workflows, lockfiles, migrations or this engine',
        'Never sees what a customer wrote, only the analyst’s description',
        'Has no shell, no network and no credential',
        'Starts a high-risk change only after the CEO approves it',
      ],
      modelTiers: ['balanced', 'frontier'],
      defaultTier: 'frontier',
      defaultDailyBudgetMicrousd: 40_000_000,
      editable: EVERYTHING,
    },
    code_reviewer: {
      key: 'code_reviewer',
      name: 'Code reviewer',
      role: 'Reads every change the engineer makes before it leaves the runner, and stops one it finds a fault in. No fix starts while it is off, and it works on the engineer’s model tier.',
      tools: ['Read the change', 'Read the repository'],
      limits: [
        'Never changes a file',
        'Never approves a merge: that is the policy’s or a person’s decision',
        'Has no shell, no network and no credential',
      ],
      modelTiers: ['balanced', 'frontier'],
      defaultTier: 'frontier',
      tierOf: 'software_engineer',
      defaultDailyBudgetMicrousd: 15_000_000,
      editable: EVERYTHING,
    },
    release_watcher: {
      key: 'release_watcher',
      name: 'Release watcher',
      role: 'Follows each pull request until it is merged, live and has stayed fixed. It is code and calls no model. Off, it still records what merged and shipped, and neither merges nor deploys anything.',
      tools: [
        'Read the state of a pull request and its checks',
        'Read which version each app serves',
        'Ask for a merge the policy or a person allowed',
        'Start a deployment the CEO or the standing setting allowed',
      ],
      limits: [
        'Never merges a commit nobody and no setting allowed',
        'Never deploys a commit without an approval for exactly that commit, unless the low-risk setting allows it',
        'Never calls a problem fixed before the watch time has passed',
      ],
      modelTiers: [NO_MODEL_TIER],
      defaultTier: NO_MODEL_TIER,
      defaultDailyBudgetMicrousd: 0,
      editable: { enabled: true, instructions: false, dailyBudget: false },
    },
  };

export function isImprovementAgentKey(value: string): value is ImprovementAgentKey {
  return (IMPROVEMENT_AGENT_KEYS as readonly string[]).includes(value);
}
