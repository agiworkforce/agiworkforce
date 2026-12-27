'use client';

import { useId, useMemo, useState } from 'react';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';
import Link from 'next/link';
import { X } from 'lucide-react';
import {
  Button,
  Checkbox,
  Input,
  Label,
  PROJECT_ACCENT_REGISTRY,
  PROJECT_ICON_REGISTRY,
  Spinner,
  Switch,
  Textarea,
  cn,
} from '@agiworkforce/ui';
import {
  AGENT_DAILY_TURN_LIMIT_MAX,
  AGENT_MONTHLY_CREDIT_LIMIT_MAX,
  AGENT_DESCRIPTION_MAX_CHARS,
  AGENT_INSTRUCTIONS_MAX_CHARS,
  AGENT_NAME_MAX_CHARS,
  AGENT_OUTPUT_EXAMPLES_MAX_CHARS,
  AGENT_STARTERS_MAX,
  AGENT_STARTER_MAX_CHARS,
  AGENT_WEB_DOMAINS_MAX,
  AgentEffortSchema,
  agentEffortForModel,
  agentEffortLevels,
  normalizeWebDomain,
  AgentApprovalPolicySchema,
  type AgentConfig,
  type AgentEnvironment,
} from '@agiworkforce/cloud-contracts';
import {
  CONNECTORS_COMING_SOON_MESSAGE,
  EFFORT_LABEL,
  TOOL_APPROVAL_POLICY_OPTIONS,
  connectorsReleased,
} from '@agiworkforce/types';

import type { ScheduleModelOption } from '@/lib/schedules/schedule-models';
import { AgentSkillSelection } from './AgentSkillSelection';

export interface AgentChoice {
  id: string;
  name: string;
  description?: string;
}

export interface AgentChoiceList {
  loading: boolean;
  error: string | null;
  retry: () => void;
  options: readonly AgentChoice[];
}

const AUTO_MODEL_VALUE = '';
const CHAT_EFFORT_VALUE = '';
const FIELD_GAP = 'flex flex-col gap-1.5';
const SECTION = 'flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-5';
const HEADING = 'text-sm font-medium text-foreground';
const HELP = 'text-sm text-muted-foreground';
const SAME_AS_ACCOUNT_VALUE = '';

function SelectionField({
  legend,
  help,
  allLabel,
  emptyCopy,
  list,
  selected,
  disabled,
  onChange,
}: {
  legend: string;
  help: string;
  allLabel: string;
  emptyCopy: React.ReactNode;
  list: AgentChoiceList;
  selected: string[] | null;
  disabled: boolean;
  onChange: (next: string[] | null) => void;
}) {
  const id = useId();
  const toggle = (choice: string, included: boolean) => {
    const base = selected ?? list.options.map((option) => option.id);
    onChange(
      included
        ? base.includes(choice)
          ? base
          : [...base, choice]
        : base.filter((value) => value !== choice),
    );
  };
  return (
    <fieldset className="flex flex-col gap-3" disabled={disabled}>
      <legend className={HEADING}>{legend}</legend>
      <p className={HELP}>{help}</p>
      <div className="flex items-center gap-3">
        <Checkbox
          id={`${id}-all`}
          checked={selected === null}
          onCheckedChange={(checked) => onChange(checked === true ? null : [])}
        />
        <Label htmlFor={`${id}-all`} className="cursor-pointer">
          {allLabel}
        </Label>
      </div>
      {list.loading ? (
        <div className="flex items-center gap-2">
          <Spinner size="sm" />
          <span className="text-sm text-muted-foreground">Loading…</span>
        </div>
      ) : list.error ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-danger">
            {list.error}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={list.retry}>
            Try again
          </Button>
        </div>
      ) : list.options.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyCopy}</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {list.options.map((option) => {
            const optionId = `${id}-${option.id}`;
            return (
              <li key={option.id} className="flex items-center gap-3">
                <Checkbox
                  id={optionId}
                  checked={selected === null || selected.includes(option.id)}
                  onCheckedChange={(checked) => toggle(option.id, checked === true)}
                />
                <Label htmlFor={optionId} className="cursor-pointer truncate">
                  {option.name}
                </Label>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}

function withSite(list: readonly string[], site: string): string[] {
  return list.includes(site) ? [...list] : [...list, site].sort();
}

function WebsiteList({
  label,
  sites,
  disabled,
  onRemove,
}: {
  label: string;
  sites: readonly string[];
  disabled: boolean;
  onRemove: (site: string) => void;
}) {
  if (sites.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <ul className="flex flex-wrap gap-2" aria-label={label}>
        {sites.map((site) => (
          <li
            key={site}
            className="flex items-center gap-1 rounded-md border border-border ps-3 pe-1 text-sm text-foreground"
          >
            {site}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 rounded-full pointer-coarse:h-11 pointer-coarse:w-11"
              disabled={disabled}
              aria-label={`Remove ${site}`}
              onClick={() => onRemove(site)}
            >
              <X aria-hidden className="h-3.5 w-3.5" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AgentWebsitesField({
  allowed,
  blocked,
  disabled,
  onChange,
}: {
  allowed: readonly string[];
  blocked: readonly string[];
  disabled: boolean;
  onChange: (next: { allowedWebDomains: string[]; blockedWebDomains: string[] }) => void;
}) {
  const id = useId();
  const [value, setValue] = useState('');
  const site = normalizeWebDomain(value);
  const typed = value.trim().length > 0;
  const allowFull = allowed.length >= AGENT_WEB_DOMAINS_MAX;
  const blockFull = blocked.length >= AGENT_WEB_DOMAINS_MAX;
  const allow = () => {
    if (!site) return;
    onChange({
      allowedWebDomains: withSite(allowed, site),
      blockedWebDomains: blocked.filter((entry) => entry !== site),
    });
    setValue('');
  };
  const block = () => {
    if (!site) return;
    onChange({
      allowedWebDomains: allowed.filter((entry) => entry !== site),
      blockedWebDomains: withSite(blocked, site),
    });
    setValue('');
  };
  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <legend className={HEADING}>Websites</legend>
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        Allowed sites become the only ones it reads. Blocked sites are never read.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Website"
          aria-describedby={`${id}-help`}
          aria-invalid={typed && !site}
          value={value}
          placeholder="example.com"
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 basis-48"
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !isImeComposingKey(event.nativeEvent)) {
              event.preventDefault();
              if (!allowFull) allow();
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!site || allowFull}
          onClick={allow}
        >
          Allow
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!site || blockFull}
          onClick={block}
        >
          Block
        </Button>
      </div>
      {typed && !site ? (
        <p role="alert" className="text-sm text-danger">
          Enter a website address, like example.com.
        </p>
      ) : null}
      <WebsiteList
        label="Only reads"
        sites={allowed}
        disabled={disabled}
        onRemove={(entry) =>
          onChange({
            allowedWebDomains: allowed.filter((item) => item !== entry),
            blockedWebDomains: [...blocked],
          })
        }
      />
      <WebsiteList
        label="Never reads"
        sites={blocked}
        disabled={disabled}
        onRemove={(entry) =>
          onChange({
            allowedWebDomains: [...allowed],
            blockedWebDomains: blocked.filter((item) => item !== entry),
          })
        }
      />
    </fieldset>
  );
}

function CapabilitySwitch({
  label,
  help,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  help: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <Label htmlFor={id} className="cursor-pointer">
          {label}
        </Label>
        <p id={`${id}-help`} className={HELP}>
          {help}
        </p>
      </div>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        aria-describedby={`${id}-help`}
        onCheckedChange={onChange}
      />
    </div>
  );
}

const AGENT_ENVIRONMENT_OPTIONS: readonly {
  value: AgentEnvironment;
  label: string;
  description: string;
}[] = [
  {
    value: 'cloud',
    label: 'Cloud',
    description: 'Searches the web, runs code and uses your connectors.',
  },
  {
    value: 'computer',
    label: 'Cloud computer',
    description: 'Also gets its own computer with a browser you can watch and take over.',
  },
];

export function AgentConfigForm({
  draft,
  disabled,
  modelOptions,
  connectors,
  skills,
  onChange,
  environment,
  showEnvironment,
  onEnvironmentChange,
}: {
  draft: AgentConfig;
  disabled: boolean;
  modelOptions: readonly ScheduleModelOption[];
  connectors: AgentChoiceList;
  skills: AgentChoiceList;
  onChange: (patch: Partial<AgentConfig>) => void;
  environment: AgentEnvironment;
  /** False for a new agent on an account without the cloud computer: it works in the Cloud. */
  showEnvironment: boolean;
  /** Absent once the agent exists: where an agent works is chosen when it is created. */
  onEnvironmentChange?: (environment: AgentEnvironment) => void;
}) {
  const id = useId();
  const starters = useMemo(
    () =>
      draft.conversationStarters.length < AGENT_STARTERS_MAX
        ? [...draft.conversationStarters, '']
        : draft.conversationStarters,
    [draft.conversationStarters],
  );

  const effortLevels = agentEffortLevels(draft.model);

  const setModel = (model: string | null) =>
    onChange({ model, effort: agentEffortForModel(draft.effort, model) });

  const setStarter = (index: number, value: string) => {
    const next = [...starters];
    next[index] = value.slice(0, AGENT_STARTER_MAX_CHARS);
    onChange({ conversationStarters: next.filter((starter) => starter.trim() !== '') });
  };

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby={`${id}-identity`} className={SECTION}>
        <h2 id={`${id}-identity`} className={HEADING}>
          Identity
        </h2>
        <div className={FIELD_GAP}>
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            id={`${id}-name`}
            value={draft.name}
            maxLength={AGENT_NAME_MAX_CHARS}
            disabled={disabled}
            required
            onChange={(event) => onChange({ name: event.target.value })}
          />
        </div>
        <div className={FIELD_GAP}>
          <Label htmlFor={`${id}-description`}>Description</Label>
          <Input
            id={`${id}-description`}
            value={draft.description}
            maxLength={AGENT_DESCRIPTION_MAX_CHARS}
            disabled={disabled}
            placeholder="What it does, in one line"
            onChange={(event) => onChange({ description: event.target.value })}
          />
        </div>
        <fieldset className="flex flex-col gap-2" disabled={disabled}>
          <legend className="text-sm font-medium text-foreground">Icon</legend>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Icon">
            {PROJECT_ICON_REGISTRY.map((entry) => {
              const selected = draft.icon === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={selected}
                  aria-label={`${entry.label} icon`}
                  title={entry.label}
                  onClick={() => onChange({ icon: entry.id })}
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:h-11 pointer-coarse:w-11',
                    selected
                      ? 'bg-[var(--chat-surface-selected)] text-foreground'
                      : 'hover:bg-muted',
                  )}
                >
                  <entry.Icon className="h-4 w-4" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </fieldset>
        <fieldset className="flex flex-col gap-2" disabled={disabled}>
          <legend className="text-sm font-medium text-foreground">Colour</legend>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Colour">
            {PROJECT_ACCENT_REGISTRY.map((entry) => {
              const selected = draft.accentColor === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={selected}
                  aria-label={entry.label}
                  title={entry.label}
                  onClick={() => onChange({ accentColor: entry.id })}
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-full border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:h-11 pointer-coarse:w-11',
                    selected ? 'border-foreground' : 'border-transparent',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="h-5 w-5 rounded-full"
                    style={{ backgroundColor: entry.hex }}
                  />
                </button>
              );
            })}
          </div>
        </fieldset>
      </section>

      <section aria-labelledby={`${id}-behaviour`} className={SECTION}>
        <h2 id={`${id}-behaviour`} className={HEADING}>
          Instructions
        </h2>
        <div className={FIELD_GAP}>
          <Label htmlFor={`${id}-instructions`}>What should this agent do, and how?</Label>
          <Textarea
            id={`${id}-instructions`}
            value={draft.instructions}
            maxLength={AGENT_INSTRUCTIONS_MAX_CHARS}
            rows={8}
            disabled={disabled}
            placeholder="Describe its role, the steps it follows, and what it should avoid."
            onChange={(event) => onChange({ instructions: event.target.value })}
          />
        </div>
        <div className={FIELD_GAP}>
          <Label htmlFor={`${id}-examples`}>Output examples</Label>
          <Textarea
            id={`${id}-examples`}
            value={draft.outputExamples}
            maxLength={AGENT_OUTPUT_EXAMPLES_MAX_CHARS}
            rows={4}
            disabled={disabled}
            aria-describedby={`${id}-examples-help`}
            onChange={(event) => onChange({ outputExamples: event.target.value })}
          />
          <p id={`${id}-examples-help`} className={HELP}>
            A sample answer or two in the shape you want. The agent follows their format.
          </p>
        </div>
        <fieldset className="flex flex-col gap-2" disabled={disabled}>
          <legend className="text-sm font-medium text-foreground">Conversation starters</legend>
          {starters.map((starter, index) => (
            <Input
              key={index}
              aria-label={`Conversation starter ${index + 1}`}
              value={starter}
              maxLength={AGENT_STARTER_MAX_CHARS}
              placeholder={
                index === draft.conversationStarters.length ? 'Add a starter' : undefined
              }
              onChange={(event) => setStarter(index, event.target.value)}
            />
          ))}
        </fieldset>
      </section>

      <section aria-labelledby={`${id}-model`} className={SECTION}>
        <h2 id={`${id}-model`} className={HEADING}>
          Model and tools
        </h2>
        <div className={FIELD_GAP}>
          <Label htmlFor={`${id}-model-select`}>Preferred model</Label>
          <select
            id={`${id}-model-select`}
            value={draft.model ?? AUTO_MODEL_VALUE}
            disabled={disabled}
            aria-describedby={`${id}-model-help`}
            onChange={(event) => setModel(event.target.value || null)}
            className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground pointer-coarse:min-h-11"
          >
            <option value={AUTO_MODEL_VALUE}>Whatever the chat uses</option>
            {modelOptions.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))}
          </select>
          <p id={`${id}-model-help`} className={HELP}>
            Used when a chat with this agent is on Auto. A model picked in the chat still wins.
          </p>
        </div>
        {effortLevels.length > 0 ? (
          <div className={FIELD_GAP}>
            <Label htmlFor={`${id}-effort-select`}>Reasoning effort</Label>
            <select
              id={`${id}-effort-select`}
              value={draft.effort ?? CHAT_EFFORT_VALUE}
              disabled={disabled}
              aria-describedby={`${id}-effort-help`}
              onChange={(event) => {
                const parsed = AgentEffortSchema.safeParse(event.target.value);
                onChange({ effort: parsed.success ? parsed.data : null });
              }}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground pointer-coarse:min-h-11"
            >
              <option value={CHAT_EFFORT_VALUE}>Whatever the chat uses</option>
              {effortLevels.map((effort) => (
                <option key={effort} value={effort}>
                  {EFFORT_LABEL[effort]}
                </option>
              ))}
            </select>
            <p id={`${id}-effort-help`} className={HELP}>
              A level picked in the chat with reasoning on still wins.
            </p>
          </div>
        ) : null}
        <CapabilitySwitch
          label="Web search"
          help="Search and read web pages."
          checked={draft.webSearch}
          disabled={disabled}
          onChange={(webSearch) => onChange({ webSearch })}
        />
        {draft.webSearch ? (
          <AgentWebsitesField
            allowed={draft.allowedWebDomains}
            blocked={draft.blockedWebDomains}
            disabled={disabled}
            onChange={onChange}
          />
        ) : null}
        <CapabilitySwitch
          label="Code execution"
          help="Run code and analyse files in a sandbox."
          checked={draft.codeExecution}
          disabled={disabled}
          onChange={(codeExecution) => onChange({ codeExecution })}
        />
        <CapabilitySwitch
          label="Image generation"
          help="Create and edit images."
          checked={draft.imageGeneration}
          disabled={disabled}
          onChange={(imageGeneration) => onChange({ imageGeneration })}
        />
        <div className={FIELD_GAP}>
          <Label htmlFor={`${id}-budget`}>Messages a day, per person</Label>
          <Input
            id={`${id}-budget`}
            type="number"
            inputMode="numeric"
            min={1}
            max={AGENT_DAILY_TURN_LIMIT_MAX}
            step={1}
            value={draft.dailyTurnLimit ?? ''}
            disabled={disabled}
            placeholder="No limit"
            aria-describedby={`${id}-budget-help`}
            onChange={(event) => {
              const value = Number.parseInt(event.target.value, 10);
              onChange({
                dailyTurnLimit:
                  Number.isFinite(value) && value > 0
                    ? Math.min(value, AGENT_DAILY_TURN_LIMIT_MAX)
                    : null,
              });
            }}
          />
          <p id={`${id}-budget-help`} className={HELP}>
            Messages each person can send a day. Resets at midnight UTC.
          </p>
        </div>
        <div className={FIELD_GAP}>
          <Label htmlFor={`${id}-credits`}>Credits a month, across everyone</Label>
          <Input
            id={`${id}-credits`}
            type="number"
            inputMode="numeric"
            min={1}
            max={AGENT_MONTHLY_CREDIT_LIMIT_MAX}
            step={1}
            value={draft.monthlyCreditLimit ?? ''}
            disabled={disabled}
            placeholder="No limit"
            aria-describedby={`${id}-credits-help`}
            onChange={(event) => {
              const value = Number.parseInt(event.target.value, 10);
              onChange({
                monthlyCreditLimit:
                  Number.isFinite(value) && value > 0
                    ? Math.min(value, AGENT_MONTHLY_CREDIT_LIMIT_MAX)
                    : null,
              });
            }}
          />
          <p id={`${id}-credits-help`} className={HELP}>
            The agent stops once it uses this many credits in a calendar month (UTC).
          </p>
        </div>
      </section>

      <section aria-labelledby={`${id}-permissions`} className={SECTION}>
        <h2 id={`${id}-permissions`} className={HEADING}>
          Permissions
        </h2>
        <div className={FIELD_GAP}>
          <Label htmlFor={`${id}-approval-select`}>When it acts</Label>
          <select
            id={`${id}-approval-select`}
            value={draft.approvalPolicy ?? SAME_AS_ACCOUNT_VALUE}
            disabled={disabled}
            aria-describedby={`${id}-approval-help`}
            onChange={(event) => {
              const parsed = AgentApprovalPolicySchema.safeParse(event.target.value);
              onChange({ approvalPolicy: parsed.success ? parsed.data : null });
            }}
            className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground pointer-coarse:min-h-11"
          >
            <option value={SAME_AS_ACCOUNT_VALUE}>Same as my account</option>
            {TOOL_APPROVAL_POLICY_OPTIONS.map((option) => (
              <option key={option.policy} value={option.policy}>
                {option.label}
              </option>
            ))}
          </select>
          <p id={`${id}-approval-help`} className={HELP}>
            {TOOL_APPROVAL_POLICY_OPTIONS.find((option) => option.policy === draft.approvalPolicy)
              ?.hint ??
              'Follows your account. Routines and other work you are not watching ask before changes.'}
          </p>
        </div>
        {showEnvironment ? (
          <fieldset className={FIELD_GAP}>
            <legend className="mb-1.5 text-sm font-medium text-foreground">Where it works</legend>
            {AGENT_ENVIRONMENT_OPTIONS.map((option) => {
              const selected = environment === option.value;
              const locked = !onEnvironmentChange;
              if (locked && !selected) return null;
              return (
                <label
                  key={option.value}
                  className={cn(
                    'flex items-start gap-3 rounded-lg border border-border p-3',
                    selected && !locked && 'bg-[var(--chat-surface-selected)]',
                    locked ? 'cursor-default' : 'cursor-pointer',
                  )}
                >
                  {locked ? null : (
                    <input
                      type="radio"
                      name={`${id}-environment`}
                      value={option.value}
                      checked={selected}
                      disabled={disabled}
                      onChange={() => onEnvironmentChange(option.value)}
                      className="mt-1 h-4 w-4 accent-[var(--chat-accent-primary)]"
                    />
                  )}
                  <span className="flex min-w-0 flex-col">
                    <span className="text-sm font-medium text-foreground">{option.label}</span>
                    <span className={HELP}>{option.description}</span>
                  </span>
                </label>
              );
            })}
            {onEnvironmentChange ? null : (
              <p className={HELP}>Chosen when the agent was created.</p>
            )}
          </fieldset>
        ) : null}
      </section>

      <section aria-labelledby={`${id}-access`} className={SECTION}>
        <h2 id={`${id}-access`} className={HEADING}>
          Connectors and skills
        </h2>
        {connectorsReleased() ? (
          <SelectionField
            legend="Connectors"
            help="Only checked connectors that the person chatting has connected."
            allLabel="Every connector the person has connected"
            emptyCopy={
              <>
                No connectors are connected.{' '}
                <Link
                  href="/connectors"
                  className="font-medium text-[var(--chat-accent-primary-text)] underline underline-offset-2"
                >
                  Connect one
                </Link>
                .
              </>
            }
            list={connectors}
            selected={draft.connectorIds}
            disabled={disabled}
            onChange={(connectorIds) => onChange({ connectorIds })}
          />
        ) : (
          <div className="flex flex-col gap-1">
            <p className={HEADING}>Connectors</p>
            <p className="text-sm text-muted-foreground">{CONNECTORS_COMING_SOON_MESSAGE}</p>
          </div>
        )}
        <AgentSkillSelection
          list={skills}
          selected={draft.skillNames}
          disabled={disabled}
          onChange={(skillNames) => onChange({ skillNames })}
        />
      </section>
    </div>
  );
}
