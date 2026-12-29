'use client';

import { IMAGE_METADATA_FORMATS } from '@agiworkforce/utils';
import { emailDisplayName } from '@agiworkforce/utils/display-name';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { SegmentedControl, Switch, type SegmentedControlOption } from '@agiworkforce/ui';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useCurrentUser } from '@/lib/identity/client';
import { LanguageSelector } from '@/features/settings/components/LanguageSelector';
import { HelpArticleLink } from '@/features/support/components/HelpArticleLink';
import {
  SettingsPageLink,
  SettingsSectionLink,
} from '@/features/settings/components/SettingsSectionLink';
import { useTTS } from '@/lib/hooks/useTTS';
import { serverReadAloudServed } from '@/lib/voice/server-read-aloud';
import { clampVoicePace, useVoiceSessionStore } from '@/features/chat/stores/voice-session-store';
import { useModelStore, type AIModel } from '@shared/stores/model-store';
import { recordPickedModel } from '@features/chat/lib/last-picked-model';
import {
  isModelOnPlan,
  useDefaultModelPreference,
  useKnownPlanTier,
} from '@features/chat/lib/default-model-preference';
import { useThinkingStore, type EffortLevel } from '@shared/stores/thinking-store';
import { APP_NAV_DESTINATIONS } from '@shared/components/layout/app-nav-items';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { isModelAllowedForTier } from '@shared/config/llm';
import { AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS } from '@agiworkforce/compliance';
import { listAutoModelKeys } from '@agiworkforce/routing';
import { useSettingsStore, type FollowUpBehavior } from '@shared/stores/web-settings-store';
import { CustomCommandsSettings } from '@/features/settings/components/CustomCommandsSettings';
import { MediaModelPreferenceRow } from '@/features/settings/components/MediaModelPreferenceRow';
import {
  SETTINGS_SELECT_CLASS,
  SettingsPreferenceRow,
} from '@/features/settings/components/SettingsPreferenceRow';
import { COMPOSER_FOLLOW_UP_INVERT_SHORTCUT, formatShortcutKeys } from '@agiworkforce/unified-chat';
import { useDesktopHost } from '@/features/desktop-host';
import { safePlatform } from '@shared/utils/browser-utils';
import { refreshProfileConsumers, saveDisplayName } from '@/app/settings/_lib/preferences-client';
import { settingsService } from '@/features/settings/services/user-preferences';
import {
  EFFORT_LABEL,
  IMAGE_ATTACHMENT_MIME_TYPES,
  MAX_AVATAR_BYTES,
  PLAN_LABEL,
  getMinimumRequiredTier,
  clampEffortToEntitlement,
  getEffortLadder,
  getEffortLadderAcross,
  getEffortsSentAcross,
  isAutoModeModelId,
  resolveRequestedThinking,
  resolveThinkingSendPolicy,
  isFreeBillingPlanTier,
  type EffortLadder,
} from '@agiworkforce/types';
import { toUserMessage } from '@/lib/user-error-message';
import { SignInAgain } from '@/features/settings/components/SignInAgain';
import { settingsRowName } from '@/features/settings/lib/settings-rows';

const AVATAR_MAX_MB = MAX_AVATAR_BYTES / (1024 * 1024);
// Only kinds whose location and camera details can be removed, since the photo is public.
const AVATAR_MIME_TYPES = IMAGE_ATTACHMENT_MIME_TYPES.filter((mime) =>
  IMAGE_METADATA_FORMATS.some((format) => mime === `image/${format}`),
);
const AVATAR_ACCEPT = AVATAR_MIME_TYPES.join(',');

export function GeneralSection() {
  // The language is chosen on this page, and the names of its settings follow at once.
  useTranslation('settings');
  const user = useBillingStore((s) => s.user);
  const billingInitialized = useBillingStore((s) => s.initialized);
  const { user: identityUser, isLoaded: identityLoaded } = useCurrentUser();

  const [profileReady, setProfileReady] = useState(false);

  const serverProfile = user?.profile;
  const accountEmail = user?.email ?? identityUser?.email ?? '';

  const [displayName, setDisplayName] = useState('');
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (profileReady || !identityLoaded || !billingInitialized) return;
    setDisplayName(
      serverProfile?.display_name ??
        user?.name ??
        identityUser?.fullName ??
        emailDisplayName(accountEmail) ??
        '',
    );
    setProfileReady(true);
  }, [
    accountEmail,
    billingInitialized,
    identityLoaded,
    identityUser?.fullName,
    profileReady,
    serverProfile?.display_name,
    user?.name,
  ]);

  const avatarInitials = (() => {
    const name = displayName || accountEmail || 'A';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase();
    }
    return (parts[0]?.[0] ?? 'A').toUpperCase();
  })();

  const avatarUrl = typeof user?.avatar_url === 'string' ? user.avatar_url : null;

  async function handleAvatarFile(file: File) {
    setAvatarError(null);
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError(`Pick an image under ${AVATAR_MAX_MB} MB.`);
      return;
    }
    const mime = file.type.split(';', 1)[0]?.trim().toLowerCase() ?? '';
    if (!AVATAR_MIME_TYPES.includes(mime)) {
      setAvatarError('Pick a PNG, JPEG, GIF, or WebP image.');
      return;
    }
    setAvatarBusy(true);
    try {
      const { error } = await settingsService.uploadAvatar(file);
      if (error) {
        setAvatarError(toUserMessage(new Error(error), 'Could not upload your photo. Try again.'));
        return;
      }
      await refreshProfileConsumers();
    } catch (err) {
      setAvatarError(toUserMessage(err, 'Upload failed.'));
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleAvatarRemove() {
    setAvatarError(null);
    setAvatarBusy(true);
    try {
      const { error } = await settingsService.updateProfile({ avatar_url: null });
      if (error) {
        setAvatarError(error);
        return;
      }
      await refreshProfileConsumers();
    } catch (err) {
      setAvatarError(toUserMessage(err, 'Could not remove the photo.'));
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleSave() {
    if (!profileReady) return;
    const trimmedFull = displayName.trim();
    if (!trimmedFull) return;
    setSaving(true);
    setSaveError(null);
    try {
      await saveDisplayName(trimmedFull);
      await refreshProfileConsumers();
      setSavedAt(Date.now());
    } catch (err) {
      setSaveError(toUserMessage(err, 'Failed to save profile.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-h1 font-medium text-foreground md:hidden max-md:-mb-4">General</h1>
      <div>
        <h2 className="mb-4 text-h4 text-foreground">Profile</h2>

        <div className="flex flex-col gap-5">
          <div className="flex items-start gap-4">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt="Your profile photo"
                className="h-14 w-14 shrink-0 rounded-full object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-muted text-xl font-semibold text-foreground"
              >
                {avatarInitials}
              </div>
            )}
            <div className="flex flex-col items-start gap-2">
              <span className="text-sm font-medium text-foreground">
                {accountEmail || 'Account email unavailable'}
              </span>
              <input
                ref={avatarInputRef}
                type="file"
                accept={AVATAR_ACCEPT}
                className="sr-only"
                aria-label={settingsRowName('profilePhoto')}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void handleAvatarFile(file);
                }}
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={avatarBusy}
                  className="rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                >
                  {avatarBusy ? 'Working…' : avatarUrl ? 'Change photo' : 'Upload photo'}
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => void handleAvatarRemove()}
                    disabled={avatarBusy}
                    className="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                  >
                    Remove
                  </button>
                )}
              </div>
              <span className="text-xs text-muted-foreground">
                PNG, JPEG, GIF, or WebP. Up to {AVATAR_MAX_MB} MB.
              </span>
              {avatarError && (
                <span role="alert" className="text-sm text-danger">
                  {avatarError}
                </span>
              )}
            </div>
          </div>

          <FieldRow label={settingsRowName('fullName')} htmlFor="general-full-name">
            <input
              id="general-full-name"
              type="text"
              value={displayName}
              onChange={(e) => {
                setSavedAt(null);
                setDisplayName(e.target.value.slice(0, 80));
              }}
              maxLength={80}
              disabled={!profileReady || saving}
              placeholder="Your name"
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none disabled:cursor-not-allowed disabled:opacity-60 focus:ring-1 focus:ring-ring sm:w-64"
            />
          </FieldRow>

          <p className="text-xs text-muted-foreground">
            Response style, instructions and what AGI knows about you are in{' '}
            <SettingsSectionLink
              section="personalization"
              className="font-medium text-[var(--chat-accent-primary-text)] underline"
            >
              Personalization
            </SettingsSectionLink>
            .
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSave}
              disabled={!profileReady || displayName.trim().length === 0 || saving}
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity disabled:cursor-not-allowed disabled:opacity-50 hover:opacity-90"
            >
              {saving ? 'Saving...' : 'Save profile'}
            </button>
            {savedAt !== null && saveError === null && !saving && (
              <span className="text-sm text-muted-foreground">Saved</span>
            )}
            {saveError !== null && (
              <span className="text-sm text-danger">
                {saveError} <SignInAgain error={saveError} />
              </span>
            )}
            {!profileReady && (
              <span role="status" className="text-sm text-muted-foreground">
                Loading profile…
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Preferences section */}
      <div>
        <h2 className="mb-4 text-h4 text-foreground">Preferences</h2>

        <div className="flex flex-col gap-5">
          <SidebarItemsRow />

          <DisplayLanguageRow />

          {/* Default model */}
          <DefaultModelRow />

          <MediaModelPreferenceRow media="image" />
          <MediaModelPreferenceRow media="video" />

          <ShowModelNameRow />

          {/* Reasoning effort */}
          <ReasoningEffortRow />

          <FollowUpSuggestionsRow />

          {/* Read-aloud voice */}
          <ReadAloudVoiceRow />
          <VoiceSpeedRow />
          <LiveVoicePaceRow />

          {/* Keyboard shortcuts */}
          <KeyboardShortcutsRow />
        </div>
      </div>

      <section aria-labelledby="general-composer-heading">
        <h2 id="general-composer-heading" className="mb-4 text-h4 text-foreground">
          Composer
        </h2>
        <div className="flex flex-col gap-5">
          <SendWithEnterRow />
          <FollowUpBehaviorRow />
          <CodeFollowUpModeRow />
        </div>
      </section>

      {/* Custom slash commands */}
      <div>
        <h2 className="mb-1 text-h4 text-foreground">{settingsRowName('customCommands')}</h2>
        <p className="mb-4 text-xs leading-relaxed text-muted-foreground">
          Your own slash commands, saved to your account on every device.
        </p>
        <CustomCommandsSettings />
      </div>

      <OpenSourceLicensesRow />
    </div>
  );
}

const LAST_USED_MODEL_VALUE = '';

type UpgradePlan = 'premium' | 'max';

interface DefaultModelChoice {
  model: AIModel;
  plan: UpgradePlan | null;
}

function upgradePlanFor(model: AIModel, tier: string): UpgradePlan | null {
  if (model.availability && model.availability !== 'live') return null;
  if (isModelAllowedForTier(model.id, tier)) return null;
  const minimum = getMinimumRequiredTier(model.id);
  return minimum && minimum !== 'free' ? minimum : null;
}

function DefaultModelRow() {
  const availableModels = useModelStore((state) => state.availableModels);
  const tier = useKnownPlanTier();
  const preference = useDefaultModelPreference(availableModels.length > 0);
  const [lockedChoice, setLockedChoice] = useState<{ name: string; plan: UpgradePlan } | null>(
    null,
  );
  const choices = useMemo<DefaultModelChoice[]>(() => {
    if (tier === null) return [];
    return availableModels.flatMap((model): DefaultModelChoice[] => {
      if (isModelOnPlan(model, tier)) return [{ model, plan: null }];
      const plan = upgradePlanFor(model, tier);
      return plan ? [{ model, plan }] : [];
    });
  }, [availableModels, tier]);
  if (availableModels.length === 0) return null;

  const savedDefault = preference.modelId
    ? choices.find((choice) => choice.plan === null && choice.model.id === preference.modelId)
    : undefined;
  const savedDefaultOffPlan =
    preference.status === 'ready' && preference.modelId !== null && tier !== null && !savedDefault;

  return (
    <SettingsPreferenceRow
      label={settingsRowName('defaultModel')}
      hint={
        savedDefaultOffPlan
          ? 'Your saved default is not on your plan, so new chats use your last model.'
          : 'New chats start with this model.'
      }
    >
      <div className="flex flex-col items-stretch gap-1 sm:items-end">
        <select
          value={savedDefault?.model.id ?? LAST_USED_MODEL_VALUE}
          disabled={tier === null || preference.status !== 'ready' || preference.saving}
          onChange={(event) => {
            const chosen = choices.find((choice) => choice.model.id === event.target.value);
            if (chosen?.plan) {
              setLockedChoice({ name: chosen.model.name, plan: chosen.plan });
              return;
            }
            setLockedChoice(null);
            const chosenId = event.target.value || null;
            void preference
              .save(chosenId)
              // The saved default and the person's last pick are one default for new chats.
              .then(() => {
                if (chosenId) recordPickedModel(chosenId);
              })
              .catch((error: unknown) =>
                toast.error(toUserMessage(error, 'Your default model was not saved. Try again.')),
              );
          }}
          aria-label={settingsRowName('defaultModel')}
          className={SETTINGS_SELECT_CLASS}
        >
          <option value={LAST_USED_MODEL_VALUE}>Last used</option>
          {choices.map(({ model, plan }) => (
            <option key={model.id} value={model.id}>
              {plan ? `${model.name} (needs ${PLAN_LABEL[plan]})` : model.name}
            </option>
          ))}
        </select>
        {lockedChoice ? (
          <p role="status" className="text-xs text-muted-foreground">
            {`${lockedChoice.name} needs ${PLAN_LABEL[lockedChoice.plan]}. `}
            <Link
              href={`/upgrade/${lockedChoice.plan}`}
              className="font-medium text-[var(--chat-accent-primary-text)] underline"
            >
              Upgrade to use
            </Link>
          </p>
        ) : null}
        {preference.status === 'error' && (
          <p role="alert" className="flex items-center gap-2 text-xs text-danger">
            {preference.error}
            <button
              type="button"
              onClick={preference.retry}
              className="rounded-md border border-border px-2 py-1 font-medium text-foreground hover:bg-muted"
            >
              Try again
            </button>
          </p>
        )}
      </div>
    </SettingsPreferenceRow>
  );
}

/** The stops offered when the picked model has no ladder of its own, and on Auto. */
const DEFAULT_EFFORT_STOPS: readonly EffortLevel[] = [
  'none',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
];

const MODELS_OWN_LEVEL = '';

const OR_LIST = new Intl.ListFormat('en', { type: 'disjunction' });

interface AutoEffort {
  ladder: EffortLadder;
  /** The level the row names, or null when nothing is picked and Auto's models start apart. */
  effort: EffortLevel | null;
  note: string | null;
}

/** What a level picked on Auto comes to on the models the plan's Auto may route to. */
function autoEffortFor(
  selection: string | null,
  picked: EffortLevel | undefined,
  tier: string,
): AutoEffort | null {
  if (!isAutoModeModelId(selection)) return null;
  const modelIds = listAutoModelKeys({
    selection,
    subscriptionTier: tier,
    runtimeProfileId: 'web/cloud-chat',
    excludedProviders: AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS,
  });
  const ladder = getEffortLadderAcross(modelIds, tier);
  const sent = getEffortsSentAcross(modelIds, picked, tier);
  if (sent.length === 0) return null;
  if (!picked && sent.length > 1) return { ladder, effort: null, note: null };
  const effort = picked && sent.includes(picked) ? picked : sent[sent.length - 1]!;
  const others = sent.filter((level) => level !== effort).map((level) => EFFORT_LABEL[level]);
  const someWithoutLevels = modelIds.some((id) => getEffortLadder(id, tier).levels.length === 0);
  const apart = [
    ...(others.length > 0 ? [`some models run at ${OR_LIST.format(others)} instead`] : []),
    ...(someWithoutLevels ? ['some models have no effort levels'] : []),
  ];
  return {
    ladder,
    effort,
    note: apart.length > 0 ? `On Auto, ${apart.join(' and ')}.` : null,
  };
}

/**
 * The stops are the picked model's effort ladder, the one the composer's effort
 * control draws (getEffortLadder), with the API's own words for them. On Auto
 * they are those of the models the plan's Auto may route to. The server clamps
 * anything above the plan's cap in resolveRequestEffort, so an ungated "Max"
 * would silently produce the default while Settings kept displaying Max.
 *
 * Gated levels stay VISIBLE and disabled rather than being hidden: a level that
 * vanishes reads as unsupported by the product, which is a different and wrong
 * message from "your plan does not include this".
 */
function ReasoningEffortRow() {
  const pickedThinking = useThinkingStore((state) => state.enabled);
  const pickedEffort = useThinkingStore((state) => state.effort);
  const setEffort = useThinkingStore((state) => state.setEffort);
  const tier = useBillingStore((state) => state.subscription?.tier ?? null);
  const billingReady = useBillingStore((state) => state.initialized);
  const selectedModelId = useModelStore((state) => state.selectedModelId);
  // What a message would send. A model that always reasons ignores an Off, so none is offered there.
  const requested = resolveRequestedThinking(selectedModelId, pickedThinking, pickedEffort);
  const { alwaysOn, effort: sentEffort } = resolveThinkingSendPolicy({
    modelId: selectedModelId,
    requestedThinking: requested,
    requestedEffort: pickedEffort ?? undefined,
  });

  // Until billing has loaded we do not know the tier, and guessing would either
  // gate a paying customer or promise a level the server will clamp. Offer
  // everything and let the composer's own gate speak once it knows.
  const planTier = billingReady ? tier : null;
  const auto = useMemo(
    () => (planTier === null ? null : autoEffortFor(selectedModelId, sentEffort, planTier)),
    [planTier, selectedModelId, sentEffort],
  );
  const ownLadder = useMemo(
    () => getEffortLadder(selectedModelId, planTier),
    [planTier, selectedModelId],
  );
  const ladder = auto?.ladder ?? ownLadder;
  const gatedEfforts = useMemo(() => new Set<string>(ladder.gated), [ladder]);
  const takenEffort =
    planTier === null
      ? sentEffort
      : clampEffortToEntitlement(selectedModelId, sentEffort, planTier);
  const ownEffort =
    (ladder.levels.length > 0 ? (takenEffort ?? ladder.defaultEffort) : pickedEffort) ?? 'none';
  const shown = auto ? auto.effort : alwaysOn || requested ? ownEffort : 'none';
  const stops = useMemo(() => {
    if (auto) {
      return ladder.levels.filter(
        (level) => DEFAULT_EFFORT_STOPS.includes(level) || level === shown,
      );
    }
    const offered = ladder.levels.length > 0 ? ladder.levels : DEFAULT_EFFORT_STOPS;
    const withOff =
      alwaysOn || offered.includes('none') ? offered : (['none', ...offered] as const);
    return shown !== null && !withOff.includes(shown) ? [...withOff, shown] : withOff;
  }, [alwaysOn, auto, ladder.levels, shown]);
  const freePlan = isFreeBillingPlanTier(tier);

  return (
    <SettingsPreferenceRow
      label={settingsRowName('reasoningEffort')}
      hint={
        // ANTHROPIC_THINKING_BUDGET runs 4096 at low to 65536 at max, so the
        // ceiling really is 16x. It is a CEILING, not a spend: the model may
        // use far less on an easy question, and saying "costs 16x more" would
        // be a claim the billing data would contradict.
        freePlan && gatedEfforts.size > 0
          ? 'Thinks up to 16x longer. Higher levels need a plan with manual model selection.'
          : freePlan
            ? 'Higher effort thinks up to 16x longer.'
            : gatedEfforts.size > 0
              ? 'Thinks up to 16x longer and draws your usage allowance faster. Upper levels need manual model selection.'
              : 'Higher effort thinks up to 16x longer and draws on your usage allowance faster.'
      }
    >
      <div className="flex flex-col items-stretch gap-1 sm:items-end">
        <select
          value={shown ?? MODELS_OWN_LEVEL}
          onChange={(event) => {
            const next = event.target.value as EffortLevel;
            if (!gatedEfforts.has(next)) setEffort(next);
          }}
          aria-label={settingsRowName('reasoningEffort')}
          className={SETTINGS_SELECT_CLASS}
        >
          {shown === null ? (
            <option value={MODELS_OWN_LEVEL} disabled>
              {"each model's own level"}
            </option>
          ) : null}
          {[...stops, ...ladder.gated].map((level) => {
            const gated = gatedEfforts.has(level);
            return (
              <option key={level} value={level} disabled={gated}>
                {gated ? `${EFFORT_LABEL[level]}, not on your plan` : EFFORT_LABEL[level]}
              </option>
            );
          })}
        </select>
        {auto?.note ? <p className="text-xs text-muted-foreground">{auto.note}</p> : null}
        <p className="text-xs text-muted-foreground">Each chat can change this in the composer.</p>
        <HelpArticleLink docId="models-and-reasoning" label="Choosing a model and effort" />
      </div>
    </SettingsPreferenceRow>
  );
}

const DISPLAY_LANGUAGE_SCOPE_ID = 'display-language-scope';

function DisplayLanguageRow() {
  const { t } = useTranslation('settings');

  return (
    <SettingsPreferenceRow
      label={settingsRowName('displayLanguage')}
      hint={t('translationScope')}
      hintId={DISPLAY_LANGUAGE_SCOPE_ID}
    >
      <LanguageSelector describedBy={DISPLAY_LANGUAGE_SCOPE_ID} />
    </SettingsPreferenceRow>
  );
}

function SidebarItemsRow() {
  // Coalesced: a persisted store written before this key existed rehydrates
  // without it, and a crash here would take the whole settings panel down.
  const hiddenNavIds = useSettingsStore((state) => state.hiddenNavIds) ?? [];
  const setNavItemVisible = useSettingsStore((state) => state.setNavItemVisible);

  // Only the destinations the rail itself marks hideable. Chat is excluded at
  // the source, so it cannot be switched off and strand the user without a way
  // back to conversations.
  const hideable = APP_NAV_DESTINATIONS.filter((destination) => destination.hideable);
  const { t } = useTranslation('common');

  return (
    <SettingsPreferenceRow
      label={settingsRowName('sidebarItems')}
      hint="Hide anything you do not use from the left rail."
    >
      <div
        className="flex flex-wrap sm:justify-end gap-1.5 pointer-coarse:gap-y-2.5"
        role="group"
        aria-label={settingsRowName('sidebarItems')}
      >
        {hideable.map((destination) => {
          const visible = !hiddenNavIds.includes(destination.id);
          return (
            <button
              key={destination.id}
              type="button"
              role="switch"
              aria-checked={visible}
              aria-label={t(destination.labelKey, { defaultValue: destination.label })}
              onClick={() => setNavItemVisible(destination.id, !visible)}
              className={`rounded-md border px-2.5 py-1 text-xs transition-colors max-md:px-3 max-md:py-1.5 max-md:text-sm ${
                visible
                  ? 'border-border bg-[var(--chat-surface-selected)] text-foreground'
                  : 'border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              {t(destination.labelKey, { defaultValue: destination.label })}
            </button>
          );
        })}
      </div>
    </SettingsPreferenceRow>
  );
}

function SendWithEnterRow() {
  const sendWithEnter = useSettingsStore((state) => state.sendWithEnter);
  const setSendWithEnter = useSettingsStore((state) => state.setSendWithEnter);
  const sendKeys = safePlatform.isMac() ? 'Cmd + Enter' : 'Ctrl + Enter';

  return (
    <SettingsPreferenceRow
      label={settingsRowName('sendWithEnter')}
      hint={`Off: Enter starts a new line and ${sendKeys} sends.`}
    >
      <Switch
        checked={sendWithEnter}
        aria-label={settingsRowName('sendWithEnter')}
        onCheckedChange={setSendWithEnter}
      />
    </SettingsPreferenceRow>
  );
}

function ShowModelNameRow() {
  const show = useSettingsStore((state) => state.showModelName);
  const setShow = useSettingsStore((state) => state.setShowModelName);

  return (
    <SettingsPreferenceRow
      label={settingsRowName('showModelName')}
      hint="Off hides the model line. It stays in the reply's menu, and notices about a change still show."
    >
      <Switch
        checked={show}
        aria-label={settingsRowName('showModelName')}
        onCheckedChange={setShow}
      />
    </SettingsPreferenceRow>
  );
}

function FollowUpSuggestionsRow() {
  const enabled = useSettingsStore((state) => state.followUpSuggestionsEnabled);
  const setEnabled = useSettingsStore((state) => state.setFollowUpSuggestionsEnabled);

  return (
    <SettingsPreferenceRow label={settingsRowName('followUpSuggestions')}>
      <Switch
        checked={enabled}
        aria-label={settingsRowName('followUpSuggestions')}
        onCheckedChange={setEnabled}
      />
    </SettingsPreferenceRow>
  );
}

const FOLLOW_UP_BEHAVIOR_OPTIONS: readonly SegmentedControlOption<FollowUpBehavior>[] = [
  { value: 'queue', label: 'Queue' },
  { value: 'steer', label: 'Steer' },
];

function followUpInvertKeys(): string {
  return formatShortcutKeys(COMPOSER_FOLLOW_UP_INVERT_SHORTCUT, safePlatform.isMac()).join(' + ');
}

function FollowUpBehaviorRow() {
  const followUpBehavior = useSettingsStore((state) => state.followUpBehavior);
  const setFollowUpBehavior = useSettingsStore((state) => state.setFollowUpBehavior);

  return (
    <SettingsPreferenceRow
      label={settingsRowName('followUpBehavior')}
      hint={`Queue or steer while AGI replies. ${followUpInvertKeys()} does the opposite once.`}
    >
      <SegmentedControl
        options={FOLLOW_UP_BEHAVIOR_OPTIONS}
        value={followUpBehavior}
        onValueChange={setFollowUpBehavior}
        aria-label={settingsRowName('followUpBehavior')}
        className="shrink-0"
      />
    </SettingsPreferenceRow>
  );
}

function CodeFollowUpModeRow() {
  const host = useDesktopHost();
  const codeFollowUpQueueMode = useSettingsStore((state) => state.codeFollowUpQueueMode);
  const setCodeFollowUpQueueMode = useSettingsStore((state) => state.setCodeFollowUpQueueMode);
  if (host === null) return null;
  const invertKeys = followUpInvertKeys();

  return (
    <SettingsPreferenceRow
      label={settingsRowName('codeFollowUps')}
      hint={`Steer joins the running turn; Queue waits for it to end. ${invertKeys} swaps once.`}
    >
      <select
        value={codeFollowUpQueueMode}
        onChange={(event) =>
          setCodeFollowUpQueueMode(event.target.value === 'steer' ? 'steer' : 'queue')
        }
        aria-label={settingsRowName('codeFollowUps')}
        className={SETTINGS_SELECT_CLASS}
      >
        <option value="steer">Steer</option>
        <option value="queue">Queue</option>
      </select>
    </SettingsPreferenceRow>
  );
}

const OPEN_SOURCE_NOTICES_HREF = '/legal/open-source';

function OpenSourceLicensesRow() {
  return (
    <SettingsPreferenceRow
      label={settingsRowName('openSourceLicenses')}
      hint="Third-party notices for bundled dependencies."
    >
      <SettingsPageLink
        href={OPEN_SOURCE_NOTICES_HREF}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="View open source licenses"
        className="inline-flex h-8 shrink-0 items-center self-start rounded-md border border-border px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted sm:self-auto"
      >
        View
      </SettingsPageLink>
    </SettingsPreferenceRow>
  );
}

function KeyboardShortcutsRow() {
  return (
    <SettingsPreferenceRow label={settingsRowName('keyboardShortcuts')}>
      <SettingsSectionLink
        section="keyboard"
        className="self-start text-sm font-medium sm:self-auto text-[var(--chat-accent-primary-text)] underline"
      >
        View shortcuts
      </SettingsSectionLink>
    </SettingsPreferenceRow>
  );
}

function VoiceSpeedRow() {
  const { isSupported } = useTTS();
  const voiceSpeed = useSettingsStore((state) => state.voiceSpeed) ?? 'normal';
  const setVoiceSpeed = useSettingsStore((state) => state.setVoiceSpeed);

  if (!isSupported) return null;

  const options = [
    { value: 'slow' as const, label: 'Slow' },
    { value: 'normal' as const, label: 'Normal' },
    { value: 'fast' as const, label: 'Fast' },
  ];

  return (
    <SettingsPreferenceRow label={settingsRowName('readAloudSpeed')}>
      <div className="flex gap-1" role="group" aria-label={settingsRowName('readAloudSpeed')}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={voiceSpeed === option.value}
            aria-label={`${option.label} read-aloud speed`}
            onClick={() => setVoiceSpeed(option.value)}
            className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
              voiceSpeed === option.value
                ? 'bg-[var(--chat-surface-selected)] text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </SettingsPreferenceRow>
  );
}

// The row above sets the read-aloud rate. This one sets the pace of a live
// voice conversation, which is negotiated with the session rather than spoken
// by the browser.
function LiveVoicePaceRow() {
  const pace = useVoiceSessionStore((state) => state.pace);
  const setPace = useVoiceSessionStore((state) => state.setPace);

  const options = [
    { value: 0.75, label: 'Slower' },
    { value: 1, label: 'Normal' },
    { value: 1.25, label: 'Faster' },
    { value: 1.5, label: 'Fastest' },
  ];

  return (
    <SettingsPreferenceRow label={settingsRowName('voicePace')}>
      <div className="flex gap-1" role="group" aria-label={settingsRowName('voicePace')}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={clampVoicePace(pace) === option.value}
            aria-label={`${option.label} voice conversation pace`}
            onClick={() => setPace(option.value)}
            className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
              clampVoicePace(pace) === option.value
                ? 'bg-[var(--chat-surface-selected)] text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </SettingsPreferenceRow>
  );
}

function ReadAloudVoiceRow() {
  const { isSupported, voices, voiceUri, setVoiceUri, speak, stop, isSpeaking } = useTTS();

  const backup = serverReadAloudServed();
  const label = settingsRowName(backup ? 'readAloudBackupVoice' : 'readAloudVoice');

  if (!isSupported || voices.length === 0) {
    return (
      <SettingsPreferenceRow label={label}>
        <span className="text-xs text-muted-foreground sm:text-end">
          {backup
            ? 'This browser has no voices, so read-aloud has no backup.'
            : 'This browser has no voices, so read-aloud can’t play.'}
        </span>
      </SettingsPreferenceRow>
    );
  }

  return (
    <>
      <SettingsPreferenceRow label={label}>
        <div className="flex min-w-0 items-center gap-2">
          <select
            value={voiceUri ?? ''}
            onChange={(event) => setVoiceUri(event.target.value || null)}
            aria-label={label}
            className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm text-foreground sm:max-w-[220px]"
          >
            <option value="">Browser default</option>
            {voices.map((voice) => (
              <option key={voice.voiceURI} value={voice.voiceURI}>
                {voice.name} ({voice.lang})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() =>
              isSpeaking
                ? stop()
                : speak(
                    backup
                      ? 'This is how read-aloud sounds when it falls back to this voice.'
                      : 'This is how read-aloud sounds in this voice.',
                    { deviceVoice: true },
                  )
            }
            className="h-8 shrink-0 rounded-md border border-border px-2.5 text-xs text-foreground transition-colors hover:bg-muted"
          >
            {isSpeaking ? 'Stop' : 'Preview'}
          </button>
        </div>
      </SettingsPreferenceRow>
      <p className="-mt-3 text-xs leading-relaxed text-muted-foreground">
        {backup ? 'The AGI voice uses a few credits per reply. ' : null}
        Audio plays on your system default output device.
      </p>
    </>
  );
}

function FieldRow({
  label,
  helper,
  htmlFor,
  children,
}: {
  label: string;
  helper?: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-stretch gap-2 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <label htmlFor={htmlFor} className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">{label}</span>
        {helper && <span className="text-xs text-muted-foreground">{helper}</span>}
      </label>
      <div className="w-full min-w-0 sm:w-auto sm:shrink-0">{children}</div>
    </div>
  );
}
