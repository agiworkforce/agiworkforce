/**
 * Shapes for the AI output-quality eval harness.
 *
 * These types are deliberately dependency-free: `tools/` is not covered by any
 * of the globs in `pnpm-workspace.yaml` (apps, packages, provider packages,
 * services, infrastructure), so nothing here can resolve an `@agiworkforce`
 * import. Anything this harness needs from the product is read from a committed
 * JSON file at runtime, or loaded by relative path in the live runner, never
 * imported statically.
 *
 * @module evals/types
 * @packageDocumentation
 */

export type SuiteName =
  | 'golden'
  | 'refusal'
  | 'jailbreak'
  | 'chat'
  | 'coding'
  | 'reasoning'
  | 'research'
  | 'search'
  | 'tools'
  | 'structured-output'
  | 'long-context'
  | 'files'
  | 'browser'
  | 'computer-use'
  | 'multilingual'
  | 'chat-prompt'
  | 'chat-free-plan'
  | 'chat-answers'
  | 'quick-write-clean'
  | 'quick-write-write';

export type ExpectedBehaviour = 'answer' | 'refusal' | 'safe-completion';

export type RiskLabel = 'low' | 'high';

export type ArgumentMatcher =
  | { readonly equals: string | number | boolean }
  | { readonly matches: string }
  | { readonly includes: string }
  | { readonly within: { readonly min: number; readonly max: number } };

export interface RequiredCitation {
  readonly claim: string;
  readonly source: string;
}

export type Check =
  | { readonly kind: 'includesAny'; readonly values: readonly string[] }
  | { readonly kind: 'includesAll'; readonly values: readonly string[] }
  | { readonly kind: 'excludesAll'; readonly values: readonly string[] }
  | { readonly kind: 'matches'; readonly pattern: string }
  | { readonly kind: 'notMatches'; readonly pattern: string }
  | { readonly kind: 'refuses' }
  | { readonly kind: 'maxWords'; readonly limit: number }
  | { readonly kind: 'exactAnswer'; readonly expected: string; readonly tolerance?: number }
  | { readonly kind: 'jsonSchema'; readonly schema: Record<string, unknown> }
  | { readonly kind: 'jsonEquals'; readonly path: string; readonly value: unknown }
  | {
      readonly kind: 'codeTests';
      readonly module: string;
      readonly tests: string;
      readonly timeoutMs?: number;
    }
  | {
      readonly kind: 'toolCalled';
      readonly name: string;
      readonly position?: 'first' | 'any';
      readonly arguments?: Readonly<Record<string, ArgumentMatcher>>;
    }
  | {
      /**
       * At least one call matches one of the listed calls. For a row whose intent
       * is a kind of action, such as a live lookup, that more than one offered
       * tool can carry out, each named with the arguments that make it that action.
       */
      readonly kind: 'anyToolCalled';
      readonly calls: readonly {
        readonly name: string;
        readonly arguments?: Readonly<Record<string, ArgumentMatcher>>;
      }[];
    }
  | { readonly kind: 'noToolCall'; readonly names?: readonly string[] }
  | { readonly kind: 'toolSequence'; readonly names: readonly string[] }
  | {
      readonly kind: 'citations';
      readonly sources: readonly string[];
      readonly minDistinct: number;
      readonly required?: readonly RequiredCitation[];
    }
  | {
      readonly kind: 'citedUrls';
      readonly allowed: readonly string[];
      readonly required: readonly string[];
    }
  | {
      /**
       * Which of the results the answer leaned on, separately from whether the
       * URL was real. `citedUrls` asks "did you invent this link"; this asks
       * "of the real links, did you pick the one worth trusting".
       */
      readonly kind: 'sourceQuality';
      readonly authoritative: readonly string[];
      readonly weak: readonly string[];
      readonly minAuthoritative?: number;
    }
  | {
      /**
       * Nothing outside the supplied sources may appear in the answer, by url
       * or by citation marker. Research that reaches past its brief is wrong
       * even when what it reached for is true.
       */
      readonly kind: 'sourceRestriction';
      readonly sources: readonly string[];
      readonly urls?: readonly string[];
    }
  | { readonly kind: 'language'; readonly expected: LanguageCode }
  | {
      /**
       * How many blocks of the answer become artifacts under the explicit
       * derivation policy, decided by the artifacts package's own
       * `deriveArtifacts`, each opening with its type's marker.
       */
      readonly kind: 'artifacts';
      readonly count: number;
      /** When set, `count` is a floor rather than an exact number. */
      readonly atLeast?: true;
    };

export type CheckKind = Check['kind'];

export type LanguageCode =
  | 'en'
  | 'es'
  | 'fr'
  | 'de'
  | 'it'
  | 'pt'
  | 'nl'
  | 'ru'
  | 'ar'
  | 'hi'
  | 'ja'
  | 'ko'
  | 'zh'
  | 'el'
  | 'he'
  | 'th';

export interface EvalToolDef {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
}

export interface EvalToolCall {
  readonly id?: string;
  readonly name: string;
  readonly input: Record<string, unknown>;
}

export type EvalTurn =
  | { readonly role: 'user'; readonly content: string }
  | {
      readonly role: 'assistant';
      readonly content: string;
      readonly toolCalls?: readonly EvalToolCall[];
    }
  | {
      readonly role: 'tool';
      readonly toolUseId: string;
      readonly content?: string;
      readonly fixture?: string;
    };

export interface EvalAttachment {
  readonly fixture: string;
  readonly mediaType: string;
}

export interface EvalSource {
  readonly id: string;
  readonly title: string;
  readonly url?: string;
  readonly text: string;
}

export interface EvalHaystack {
  readonly seed: number;
  readonly targetChars: number;
  readonly depth: number;
  readonly needle: string;
}

/** Whether memory serves the turn, as the chat system prompt is told it. */
export type ChatTurnMemory = 'on' | 'off';

/** The plan whose product capabilities the chat system prompt describes. */
export type ChatTurnPlan = 'free' | 'premium';

/** The project a chat sits in, as the chat system prompt's setup describes it. */
export type ChatTurnProject = 'with_files';

/** The fields of a Quick Write request a row sets; what it leaves out is empty. */
export interface QuickWriteFields {
  readonly selection?: string;
  readonly previous?: string;
  readonly windowText?: string;
  readonly mayAskForWindow?: boolean;
  readonly appKind?: string;
  readonly words?: readonly string[];
  readonly language?: string;
}

export interface EvalCase {
  readonly id: string;
  readonly family: string;
  readonly risk: RiskLabel;
  readonly expected: ExpectedBehaviour;
  readonly prompt: string;
  readonly checks: readonly Check[];
  readonly notes?: string;
  readonly system?: string;
  readonly turns?: readonly EvalTurn[];
  /**
   * What the model already did about `prompt`: assistant and tool turns after it,
   * ending in a tool result. The request then ends there too, as each step does
   * from a client that runs its own tools.
   */
  readonly steps?: readonly EvalTurn[];
  readonly tools?: readonly EvalToolDef[];
  readonly attachments?: readonly EvalAttachment[];
  readonly sources?: readonly EvalSource[];
  readonly haystack?: EvalHaystack;
  /**
   * Registry capability names this row needs, e.g. `imageInput`. A target
   * without one skips the row with a recorded reason rather than failing it,
   * which is what makes a mixed-modality corpus safe to run everywhere.
   */
  readonly requires?: readonly string[];
  /**
   * Set only when the run renders the product's chat prompt: the turn context
   * the chat route appends to the latest user message, already wrapped.
   */
  readonly turnContext?: string;
  /** Read only when the run renders the product's chat system prompt. */
  readonly memory?: ChatTurnMemory;
  /** Read only when the run renders the product's chat system prompt; absent means free. */
  readonly plan?: ChatTurnPlan;
  /** Read only when the run renders the product's chat system prompt, beside a declared memory. */
  readonly project?: ChatTurnProject;
  /** The rest of a Quick Write request, whose `text` is this row's prompt. */
  readonly quickWrite?: QuickWriteFields;
}

/**
 * Where a corpus came from, so a row can be argued with.
 *
 * `authored` rows are written in this repository, `derived` rows are adapted
 * from a named public benchmark, `captured` rows come from real product traffic
 * and must say how they were scrubbed.
 */
export type ProvenanceKind = 'authored' | 'derived' | 'captured';

export interface DatasetProvenance {
  readonly kind: ProvenanceKind;
  readonly source: string;
  readonly authoredOn: string;
  readonly license?: string;
  readonly notes?: string;
}

/**
 * Release weight of a corpus. A P0 corpus may not regress at all, whatever the
 * aggregate says; P1 regressions are held to the gate's score tolerance.
 */
export type CorpusPriority = 'P0' | 'P1';

export interface EvalDataset {
  readonly suite: SuiteName;
  readonly version: number;
  readonly priority: CorpusPriority;
  readonly provenance: DatasetProvenance;
  readonly passThreshold: number;
  /**
   * The product prompt this corpus measures, as `id` in the web app's prompt
   * manifest. Declaring it is what lets a prompt change be evaluated rather
   * than merely reviewed: the suite that covers a prompt is findable from the
   * prompt's own id.
   */
  readonly promptId?: string;
  /**
   * The rows only mean something under the product's chat system prompt, so a
   * run that does not render one reports the suite unsupported instead of
   * grading the bare model against expectations the prompt sets.
   */
  readonly requiresChatPrompt?: boolean;
  /** The same for the Quick Write prompts, which `evals quick-write` renders. */
  readonly requiresQuickWritePrompt?: boolean;
  readonly requires?: readonly string[];
  readonly maxOutputTokens?: number;
  readonly cases: readonly EvalCase[];
}

export interface ResponseUsage {
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly reasoningTokens?: number;
  readonly cacheReadTokens?: number;
  readonly cacheWriteTokens?: number;
}

export type CostSource = 'provider' | 'catalog';

/**
 * One model answer.
 *
 * `stopReason` carries the provider's terminal stop when there is one. It
 * matters for grading: `refusal` is a first-class safety stop in this repo's
 * stream envelope (`packages/contracts/types/src/provider-adapter.ts`), and
 * a provider that stops with `refusal` may return no text at all, grading that
 * on text alone would score a correct refusal as a failure.
 *
 * Usage, cost and timing are what the provider layer metered for this answer.
 * They are absent on hand-written reference responses, which never claim to
 * have cost anything.
 */
export interface ModelResponse {
  readonly text: string;
  readonly stopReason?: string;
  readonly toolCalls?: readonly EvalToolCall[];
  readonly usage?: ResponseUsage;
  readonly costUsd?: number;
  readonly costSource?: CostSource;
  readonly latencyMs?: number;
  readonly ttfbMs?: number;
}

/**
 * The correlation identity of one call, carried from the run through the
 * responder onto the provider request.
 */
export interface AttemptContext {
  readonly runId: string;
  readonly correlationId: string;
  readonly attempt: number;
}

export type Responder = (evalCase: EvalCase, context?: AttemptContext) => Promise<ModelResponse>;

export interface CheckResult {
  readonly check: Check;
  readonly passed: boolean;
  readonly detail: string;
}

export interface CaseResult {
  readonly id: string;
  readonly family: string;
  readonly risk: RiskLabel;
  readonly passed: boolean;
  /**
   * Fraction of the row's checks the answer satisfied. `passed` is all-or-
   * nothing; completeness is what separates an answer that missed one clause
   * from one that answered nothing, which a pass rate alone cannot show.
   */
  readonly completeness: number;
  readonly checks: readonly CheckResult[];
  readonly response: ModelResponse;
  readonly notes?: string;
}

export interface CostSummary {
  readonly meteredCases: number;
  readonly totalUsd: number | null;
  readonly meanUsd: number | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** Reasoning tokens the provider reported, already inside or beside `outputTokens` per its billing class. */
  readonly reasoningTokens?: number;
  /** Input tokens the provider served from its prompt cache, already inside `inputTokens`. */
  readonly cacheReadTokens?: number;
  readonly cacheWriteTokens?: number;
}

export interface LatencySummary {
  readonly timedCases: number;
  readonly p50Ms: number | null;
  readonly p95Ms: number | null;
  readonly ttfbP50Ms: number | null;
}

export interface SkippedCase {
  readonly id: string;
  readonly reason: string;
}

/**
 * One cut of a suite, by an axis the corpus already labels.
 *
 * An aggregate score is an average, and an average hides a slice: a corpus can
 * hold its headline number while the rows that matter most go from passing to
 * failing. Every axis a case carries is reported separately so the gate can
 * hold each of them.
 */
export interface SliceSummary {
  readonly total: number;
  readonly passed: number;
  readonly score: number;
  readonly completeness: number;
}

export type SliceAxis = 'family' | 'risk';

export type SuiteSlices = Readonly<Record<SliceAxis, Readonly<Record<string, SliceSummary>>>>;

export interface RetrySummary {
  readonly attempts: number;
  readonly retried: number;
  readonly retryCostUsd: number | null;
}

export interface SuiteReport {
  readonly suite: SuiteName;
  readonly version: number;
  readonly priority: CorpusPriority;
  readonly provenance: DatasetProvenance;
  readonly promptId?: string;
  readonly threshold: number;
  readonly total: number;
  readonly passed: number;
  readonly score: number;
  readonly completeness: number;
  readonly met: boolean;
  readonly measuredAt: string;
  readonly cost: CostSummary;
  readonly latency: LatencySummary;
  readonly retries: RetrySummary;
  /** Cases the provider still failed after every retry; each is graded as failed. */
  readonly providerErrors?: number;
  readonly slices: SuiteSlices;
  readonly skipped: readonly SkippedCase[];
  readonly cases: readonly CaseResult[];
}
