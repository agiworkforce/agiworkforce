import {
  COUNCIL_LIMITS,
  type CouncilAmount,
  type CouncilAttachedText,
  type CouncilConfig,
  type CouncilEstimateReply,
  type CouncilOverviewReply,
  type CouncilResolvedSeat,
  type CouncilRun,
  type CouncilSpendLimit,
  type CouncilStage,
} from '@agiworkforce/cloud-contracts';
import { councilStageCount } from '@agiworkforce/client-runtime';
import { modelDisplayNameById } from '@agiworkforce/types';

const STAGE_ACTIVITY: Readonly<Record<CouncilStage, string>> = {
  plan: 'planning',
  challenge: 'testing the plan',
  work: 'researching and preparing',
  respond: 'answering independently',
  review: 'reviewing the answers',
  revise: 'improving the answers',
  decide: 'writing the final answer',
  verify: 'checking the answer',
  done: 'finishing',
};

export function counted(count: number, one: string, other: string): string {
  return `${count.toLocaleString()} ${count === 1 ? one : other}`;
}

/** An amount in the unit the server states it in, or null when it states none. */
export function amountText(amount: CouncilAmount): string | null {
  const parts: string[] = [];
  if (amount.planPercent !== null) {
    const whole = Math.floor(amount.planPercent);
    parts.push(whole < 1 ? 'under 1% of your week' : `${whole}% of your week`);
  }
  if (amount.credits !== null) parts.push(counted(amount.credits, 'credit', 'credits'));
  return parts.length > 0 ? parts.join(' and ') : null;
}

interface Seat {
  name: string;
  modelName: string | null;
}

/** Everyone who takes part, with equal roles counted: “Architect, 3 x Critic (A, B, C)”. */
export function lineupText(seats: readonly Seat[]): string {
  const groups = new Map<string, Seat[]>();
  for (const seat of seats) groups.set(seat.name, [...(groups.get(seat.name) ?? []), seat]);
  return [...groups]
    .map(([name, members]) => {
      const models = [...new Set(members.flatMap((seat) => seat.modelName ?? []))];
      return [
        members.length > 1 ? `${members.length} x ${name}` : name,
        models.length > 0 ? ` (${models.join(', ')})` : '',
      ].join('');
    })
    .join(', ');
}

export interface CouncilChoice {
  name: string;
  /** Null for the Default Council, which the server configures. */
  config: CouncilConfig | null;
  group: 'default' | 'starter' | 'preset';
  description: string;
  lineup: string;
}

const resolved = (seat: CouncilResolvedSeat): Seat => seat;

export function councilChoices(overview: CouncilOverviewReply): CouncilChoice[] {
  const roles = new Map(overview.roles.map((role) => [role.id, role.label]));
  const lineup = (config: CouncilConfig) =>
    lineupText(
      config.seats.map((seat) => ({
        name: seat.name ?? roles.get(seat.role) ?? seat.role,
        modelName: seat.model === null ? null : (modelDisplayNameById(seat.model) ?? null),
      })),
    );
  return [
    {
      name: 'Default Council',
      config: null,
      group: 'default',
      description: '',
      lineup: lineupText(overview.defaultCouncil.seats.map(resolved)),
    },
    ...overview.starters.map((starter) => ({
      name: starter.name,
      config: starter.config,
      group: 'starter' as const,
      description: starter.description,
      lineup: lineup(starter.config),
    })),
    ...overview.presets.map((preset) => ({
      name: preset.name,
      config: preset.config,
      group: 'preset' as const,
      description: '',
      lineup: lineup(preset.config),
    })),
  ];
}

/** What the person asks, and beside it the text they chose to send along, which is never their words. */
export interface CouncilRequest {
  question: string;
  attached: CouncilAttachedText | null;
}

/** The whole request as the person checks it before it is sent. The fence is longer than any in the text. */
export function requestText({ question, attached }: CouncilRequest): string {
  if (!attached) return question;
  const longest = Math.max(0, ...(attached.text.match(/`+/gu) ?? []).map((run) => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${question}\n\nSelected in ${attached.title}:\n\n${fence}\n${attached.text}\n${fence}`;
}

function tooLong(text: string, most: number): string | undefined {
  return text.length > most
    ? `A council reads at most ${most.toLocaleString()} characters, and this is ${text.length.toLocaleString()}.`
    : undefined;
}

export const questionProblem = (question: string): string | undefined =>
  tooLong(question, COUNCIL_LIMITS.maxObjectiveChars);

export const attachedProblem = (text: string): string | undefined =>
  tooLong(text, COUNCIL_LIMITS.maxAttachedChars);

const TITLE_CHARS = 80;

export function councilTitle(question: string): string {
  const line = question.split('\n')[0]?.trim() ?? '';
  return line.length > TITLE_CHARS ? `${line.slice(0, TITLE_CHARS - 1).trimEnd()}…` : line;
}

/** What a council usually uses, where it stops and what the plan has too little left for. */
export function estimateText({ estimate }: CouncilEstimateReply): string {
  const typical = amountText(estimate.typical);
  const most = amountText(estimate.ceiling);
  const parts = [
    ...(typical ? [`Usually uses ${typical}.`] : []),
    ...(most ? [`At most ${most}, then it stops.`] : []),
  ];
  return [
    ...(parts.length > 0 ? parts : ['How much it will use is unavailable.']),
    ...(estimate.shortfall ? [estimate.shortfall] : []),
  ].join(' ');
}

const SHOWN_REQUEST_CHARS = 1_200;

export interface CouncilStartReview {
  detail: string;
  /** False when the request is too long to be shown whole here. */
  complete: boolean;
}

/** All a person needs to decide: the cost, who takes part and exactly what is sent. */
export function startReview(
  choice: CouncilChoice,
  request: CouncilRequest,
  reply: CouncilEstimateReply,
): CouncilStartReview {
  const text = requestText(request);
  const complete = text.length <= SHOWN_REQUEST_CHARS;
  const hidden = text.length - SHOWN_REQUEST_CHARS;
  return {
    complete,
    detail: [
      'A council is very high cost: several models plan, answer, review and decide as a team.',
      estimateText(reply),
      '',
      `${choice.name}: ${lineupText(reply.seats.map(resolved))}`,
      'It runs in AGI Cloud on your account, and the answer is saved in your chats.',
      '',
      'What is sent:',
      complete ? text : `${text.slice(0, SHOWN_REQUEST_CHARS)}…`,
      ...(complete ? [] : [`and ${counted(hidden, 'more character', 'more characters')}`]),
    ].join('\n'),
  };
}

const ASKED: Readonly<Record<NonNullable<CouncilRun['asked']>, string>> = {
  pause: 'pauses once the running work is done',
  finish: 'finishes once the running work is done',
  stop: 'stopping',
};

export function progressText(run: CouncilRun): string {
  const { step, steps, stage } = councilStageCount(run);
  const working = run.agents.filter((agent) => agent.status === 'working').length;
  return [
    `step ${step} of ${steps}, ${STAGE_ACTIVITY[stage]}`,
    ...(working > 0 ? [`${counted(working, 'agent', 'agents')} working`] : []),
    ...(run.asked ? [ASKED[run.asked]] : []),
  ].join(' · ');
}

const MAX_PLAN_PERCENT = 100;
const RAISE_FACTOR = 1.5;

export interface RaisableLimit {
  unit: CouncilSpendLimit['unit'];
  now: number;
  most: number;
  suggested: number;
}

/** The limit a person can raise, or null when none is stated or it is at its end already. */
export function raisableLimit(run: Pick<CouncilRun, 'limit'>): RaisableLimit | null {
  const { credits, planPercent } = run.limit;
  const unit = credits !== null ? 'credits' : 'plan_percent';
  const now = credits ?? planPercent;
  if (now === null) return null;
  const most = unit === 'credits' ? 1_000_000 : MAX_PLAN_PERCENT;
  if (now >= most) return null;
  return { unit, now, most, suggested: Math.min(most, Math.ceil(now * RAISE_FACTOR) || 1) };
}

export function limitProblem(limit: RaisableLimit, text: string): string | undefined {
  const value = Number(text);
  if (text.trim() !== '' && value > limit.now && value <= limit.most) return undefined;
  return `Enter a number above ${limit.now.toLocaleString()} and up to ${limit.most.toLocaleString()}.`;
}
