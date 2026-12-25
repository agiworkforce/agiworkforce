import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, RefreshControl, TextInput, View, type ListRenderItemInfo } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, BookOpen, Cloud, RefreshCw, Search, Sparkles, X } from 'lucide-react-native';
import * as DocumentPicker from 'expo-document-picker';

import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { FEATURES } from '@/lib/v1FeatureFlags';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
} from '@/src/features/auth/services/cloudAccountSession';
import { useAuthStore } from '@/src/features/auth/store';
import { beginCloudPostAuthIntent } from '@/src/features/auth/services/postAuthIntent';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { ErrorBanner } from '@/src/shared/components/cloud-screen';
import { FeatureUnavailable } from '@/src/shared/components/FeatureUnavailable';
import { cloudActionError } from '@/src/shared/utils/cloudActionError';
import { useTheme, useThemeColors } from '@/src/ui/theme';
import { radii, typeScale } from '@/src/ui/theme/tokens';
import {
  fetchInstalledSkillNames,
  fetchSkillCatalog,
  fetchCanAuthorSkills,
  importSkillFile,
  installSkill,
  isAuthoredSkill,
  isPluginOwnedSkill,
  pluginOwnedNote,
  isSkillInstalled,
  skillActionFailureMessage,
  uninstallSkill,
  type ManagedSkillSource,
  type ManagedSkillSummary,
} from './service';
import { useMobileSkillSelectionStore } from './selectionStore';
import { NewSkillSheet } from './NewSkillSheet';
import { enableSkillCodeExecution } from './skillRequirements';

const SOURCE_LABELS: Record<ManagedSkillSource, string> = {
  bundled: 'Built in',
  'managed-local': 'Managed',
  personal: 'Personal',
  project: 'Project',
  workspace: 'Workspace',
  extra: 'Added',
};

export function skillRequirementNote(tools: readonly string[] | undefined): string {
  return tools?.length ? `Needs ${tools.join(', ')}` : '';
}

function skillStatusLabel(skill: ManagedSkillSummary, installed: boolean): string {
  if (skill.lifecycle !== 'included') return 'Coming later';
  return installed ? 'Installed' : 'Not installed';
}

function SkillsHeader({ onBack }: { onBack: () => void }) {
  const colors = useThemeColors();

  return (
    <View
      style={{
        minHeight: 52,
        paddingHorizontal: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
      }}
    >
      <PressableBox
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        hitSlop={8}
        style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
      >
        <ArrowLeft size={21} color={colors.textSecondary} />
      </PressableBox>
      <View
        testID="skills-title-slot"
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text
          accessibilityRole="header"
          style={{
            color: colors.textPrimary,
            fontSize: typeScale.headline,
            fontWeight: '600',
          }}
        >
          Skills
        </Text>
      </View>
      <View style={{ flex: 1 }} />
      <View
        accessibilityLabel="Managed Cloud catalog"
        style={{
          borderRadius: 999,
          paddingHorizontal: 10,
          paddingVertical: 5,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          backgroundColor: colors.accentSurface,
          borderWidth: 1,
          borderColor: colors.accentBorder,
        }}
      >
        <Cloud size={13} color={colors.textSecondary} />
        <Text
          style={{ color: colors.textSecondary, fontSize: typeScale.caption, fontWeight: '600' }}
        >
          Cloud
        </Text>
      </View>
    </View>
  );
}

function SkillsGate({
  signedIn,
  onBack,
  onContinue,
}: {
  signedIn: boolean;
  onBack: () => void;
  onContinue: () => void;
}) {
  const { colors, isDark } = useTheme();
  const pageBackground = isDark ? colors.background : colors.surfaceBase;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: pageBackground }}>
      <SkillsHeader onBack={onBack} />
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 32,
        }}
      >
        <View
          style={{
            width: 72,
            height: 72,
            borderRadius: radii.xl,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.accentSurface,
          }}
        >
          <BookOpen size={32} color={colors.textPrimary} />
        </View>
        <Text
          style={{
            marginTop: 20,
            color: colors.textPrimary,
            fontSize: typeScale.title3,
            fontWeight: '700',
            textAlign: 'center',
          }}
        >
          Skills are available in AGI Cloud
        </Text>
        <Text
          style={{
            marginTop: 9,
            color: colors.textSecondary,
            fontSize: typeScale.subhead,
            lineHeight: 21,
            textAlign: 'center',
          }}
        >
          Skills run in AGI Cloud; switching won’t upload your local chats.
        </Text>
        <Button
          title={signedIn ? 'Switch to AGI Cloud' : 'Sign in to AGI Cloud'}
          onPress={onContinue}
          size="lg"
          accessibilityHint="Opens the Cloud Skills catalog without sending Local Mode data"
          style={{ marginTop: 24, minWidth: 210 }}
        />
      </View>
    </SafeAreaView>
  );
}

function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const colors = useThemeColors();

  return (
    <View
      style={{
        height: 44,
        borderRadius: 14,
        paddingHorizontal: 13,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 9,
        backgroundColor: colors.inputSurface,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <Search size={17} color={colors.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="Search skills"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Search skills"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={{ flex: 1, color: colors.textPrimary, fontSize: typeScale.body, paddingVertical: 0 }}
      />
      {value.length > 0 ? (
        <PressableBox
          onPress={() => onChange('')}
          accessibilityRole="button"
          accessibilityLabel="Clear skill search"
          hitSlop={8}
          style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}
        >
          <X size={16} color={colors.textMuted} />
        </PressableBox>
      ) : null}
    </View>
  );
}

const SKILL_DESCRIPTION_LINES = 3;

function SkillRow({
  skill,
  installed,
  pending,
  actionError,
  onUse,
  onToggleInstall,
  onOpen,
}: {
  skill: ManagedSkillSummary;
  installed: boolean;
  pending: boolean;
  actionError: string | null;
  onUse: (skill: ManagedSkillSummary) => void;
  onToggleInstall: (skill: ManagedSkillSummary, install: boolean) => void;
  onOpen: (skill: ManagedSkillSummary) => void;
}) {
  const colors = useThemeColors();
  const included = skill.lifecycle === 'included';
  const pluginOwned = isPluginOwnedSkill(skill);
  const canToggle = included && !isAuthoredSkill(skill) && !pluginOwned;
  const requirementNote = skillRequirementNote(skill.requiredTools);
  const statusLabel = skillStatusLabel(skill, installed);

  return (
    <View
      accessibilityLabel={`${skill.name}. ${SOURCE_LABELS[skill.source]}`}
      style={{
        borderRadius: 16,
        borderCurve: 'continuous',
        padding: 15,
        gap: 9,
        backgroundColor: colors.surfaceElevated,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.accentSurface,
          }}
        >
          <Sparkles size={18} color={colors.textPrimary} />
        </View>
        <View style={{ flex: 1, gap: 5 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text
              selectable
              numberOfLines={1}
              style={{
                flex: 1,
                color: colors.textPrimary,
                fontSize: typeScale.body,
                fontWeight: '600',
              }}
            >
              {skill.name}
            </Text>
            <View
              style={{
                borderRadius: 999,
                paddingHorizontal: 8,
                paddingVertical: 3,
                backgroundColor: colors.neutralSurface,
                borderWidth: 1,
                borderColor: colors.neutralBorder,
              }}
            >
              <Text
                style={{ color: colors.textMuted, fontSize: typeScale.caption, fontWeight: '600' }}
              >
                {SOURCE_LABELS[skill.source]}
              </Text>
            </View>
          </View>
          <Text
            testID={`skill-description-${skill.name}`}
            numberOfLines={SKILL_DESCRIPTION_LINES}
            style={{ color: colors.textSecondary, fontSize: typeScale.footnote, lineHeight: 19 }}
          >
            {skill.description || 'No description provided.'}
          </Text>
          {requirementNote ? (
            <Text
              accessibilityLabel={`${skill.name} ${requirementNote}`}
              style={{ color: colors.textMuted, fontSize: typeScale.caption, lineHeight: 17 }}
            >
              {requirementNote}
            </Text>
          ) : null}
          {included && pluginOwned ? (
            <Text style={{ color: colors.textMuted, fontSize: typeScale.caption, lineHeight: 17 }}>
              {pluginOwnedNote(skill)}
            </Text>
          ) : null}
          <Text
            accessibilityLabel={`${skill.name} status: ${statusLabel}`}
            style={{
              marginTop: 3,
              color: installed ? colors.textSecondary : colors.textMuted,
              fontSize: typeScale.caption,
              fontWeight: '600',
            }}
          >
            {statusLabel}
          </Text>
          <View
            testID={`skill-actions-${skill.name}`}
            style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}
          >
            {canToggle ? (
              <Button
                title={installed ? 'Uninstall' : 'Install'}
                accessibilityLabel={`${installed ? 'Uninstall' : 'Install'} ${skill.name}`}
                variant={installed ? 'outline' : 'primary'}
                size="sm"
                loading={pending}
                onPress={() => onToggleInstall(skill, !installed)}
              />
            ) : null}
            <Button
              title="Details"
              accessibilityLabel={`Open ${skill.name} details`}
              variant="ghost"
              size="sm"
              disabled={pending}
              onPress={() => onOpen(skill)}
            />
            {installed ? (
              <Button
                title="Use in chat"
                accessibilityLabel={`Use ${skill.name} in chat`}
                size="sm"
                disabled={pending}
                onPress={() => onUse(skill)}
              />
            ) : null}
          </View>
          {actionError ? (
            <Text
              selectable
              accessibilityRole="alert"
              style={{ color: colors.agentError, fontSize: typeScale.caption, lineHeight: 17 }}
            >
              {actionError}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function CatalogIntro({ count }: { count: number }) {
  const colors = useThemeColors();

  return (
    <View style={{ gap: 14 }}>
      <View
        style={{
          borderRadius: 16,
          borderCurve: 'continuous',
          padding: 15,
          gap: 6,
          backgroundColor: colors.accentSurface,
          borderWidth: 1,
          borderColor: colors.accentBorder,
        }}
      >
        <Text style={{ color: colors.textPrimary, fontSize: typeScale.subhead, fontWeight: '600' }}>
          Managed Cloud catalog
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: typeScale.footnote, lineHeight: 19 }}>
          Install a Skill to use it in your AGI Cloud messages.
        </Text>
      </View>
      <Text
        accessibilityLabel={count === 1 ? '1 skill installed' : `${count} skills installed`}
        style={{ color: colors.textSecondary, fontSize: typeScale.caption, fontWeight: '600' }}
      >
        {count === 1 ? '1 SKILL INSTALLED' : `${count} SKILLS INSTALLED`}
      </Text>
    </View>
  );
}

function CatalogRefreshError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const colors = useThemeColors();

  return (
    <View
      accessibilityRole="alert"
      style={{
        borderRadius: 14,
        borderCurve: 'continuous',
        padding: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: colors.dangerSurface,
        borderWidth: 1,
        borderColor: colors.dangerBorder,
      }}
    >
      <Text
        selectable
        style={{ flex: 1, color: colors.agentError, fontSize: typeScale.caption, lineHeight: 18 }}
      >
        Refresh failed: {message}
      </Text>
      <PressableBox
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel="Retry refreshing Skills"
        hitSlop={8}
        style={{ minHeight: 32, justifyContent: 'center', paddingHorizontal: 6 }}
      >
        <Text style={{ color: colors.agentError, fontSize: typeScale.caption, fontWeight: '700' }}>
          Retry
        </Text>
      </PressableBox>
    </View>
  );
}

function CatalogEmptyState({ query, onClear }: { query: string; onClear: () => void }) {
  const colors = useThemeColors();
  const isSearching = query.trim().length > 0;

  return (
    <View
      style={{
        flex: 1,
        minHeight: 330,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 28,
      }}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 22,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.neutralSurface,
        }}
      >
        {isSearching ? (
          <Search size={27} color={colors.textMuted} />
        ) : (
          <BookOpen size={27} color={colors.textMuted} />
        )}
      </View>
      <Text
        style={{
          marginTop: 18,
          color: colors.textPrimary,
          fontSize: typeScale.headline,
          fontWeight: '700',
          textAlign: 'center',
        }}
      >
        {isSearching ? 'No matching Skills' : 'No managed Skills yet'}
      </Text>
      <Text
        style={{
          marginTop: 8,
          color: colors.textSecondary,
          fontSize: typeScale.subhead,
          lineHeight: 21,
          textAlign: 'center',
        }}
      >
        {isSearching
          ? `No Skills match “${query.trim()}”. Try a different name, description, or source.`
          : 'Skills added to AGI Cloud appear here for your tasks.'}
      </Text>
      {isSearching ? (
        <Button
          title="Clear search"
          variant="outline"
          onPress={onClear}
          style={{ marginTop: 20, minWidth: 150 }}
        />
      ) : null}
    </View>
  );
}

function LoadingCatalog() {
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 12 }}>
      <Skeleton width="100%" height={86} borderRadius={16} />
      <Skeleton width={130} height={14} />
      {[0, 1, 2].map((index) => (
        <Skeleton key={index} width="100%" height={100} borderRadius={16} />
      ))}
    </View>
  );
}

function CatalogError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const colors = useThemeColors();

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 32,
      }}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 22,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.dangerSurface,
        }}
      >
        <RefreshCw size={26} color={colors.agentError} />
      </View>
      <Text
        style={{
          marginTop: 18,
          color: colors.textPrimary,
          fontSize: typeScale.headline,
          fontWeight: '700',
          textAlign: 'center',
        }}
      >
        Could not load Skills
      </Text>
      <Text
        selectable
        style={{
          marginTop: 8,
          color: colors.textSecondary,
          fontSize: typeScale.subhead,
          lineHeight: 21,
          textAlign: 'center',
        }}
      >
        {message}
      </Text>
      <Button title="Try again" variant="outline" onPress={onRetry} style={{ marginTop: 20 }} />
    </View>
  );
}

export function SkillsScreen() {
  const router = useRouter();
  const { returnTo, conversationId } = useLocalSearchParams<{
    returnTo?: string;
    conversationId?: string;
  }>();
  const { colors, isDark } = useTheme();
  const pageBackground = isDark ? colors.background : colors.surfaceBase;
  const appMode = useChatAppModeStore((state) => state.appMode);
  const setAppMode = useChatAppModeStore((state) => state.setAppMode);
  const isClerkLoaded = useAuthStore((state) => state.isClerkLoaded);
  const isClerkSignedIn = useAuthStore((state) => state.isClerkSignedIn);
  const clerkUserId = useAuthStore((state) => state.clerkUserId);
  const selectSkill = useMobileSkillSelectionStore((state) => state.selectSkill);
  const selectedSkill = useMobileSkillSelectionStore((state) => state.selection);
  const clearSkill = useMobileSkillSelectionStore((state) => state.clearSkill);

  const [skills, setSkills] = useState<ManagedSkillSummary[]>([]);
  const [installed, setInstalled] = useState<ReadonlySet<string>>(() => new Set());
  const [pendingSkill, setPendingSkill] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ name: string; message: string } | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [canAuthor, setCanAuthor] = useState(false);
  const [newSkillOpen, setNewSkillOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const cloudActive = appMode === 'cloud';
  const canLoad = FEATURES.skills && isClerkLoaded && isClerkSignedIn && cloudActive;

  const returnToConversation = useCallback((): boolean => {
    if (!conversationId) return false;
    router.navigate({
      pathname: '/(app)/chat/[id]',
      params: { id: conversationId },
    } as Parameters<typeof router.navigate>[0]);
    return true;
  }, [conversationId, router]);

  const handleBack = useCallback(() => {
    if (returnToConversation()) return;
    if (router.canGoBack()) router.back();
    else router.replace('/(app)/(tabs)/chat' as Parameters<typeof router.replace>[0]);
  }, [returnToConversation, router]);

  const handleContinue = useCallback(() => {
    if (!isClerkSignedIn) {
      router.push(beginCloudPostAuthIntent('cloud-skills'));
      return;
    }
    setAppMode('cloud');
  }, [isClerkSignedIn, router, setAppMode]);

  const handleUseSkill = useCallback(
    (skill: ManagedSkillSummary) => {
      if (!clerkUserId || !isSkillInstalled(skill, installed)) return;
      selectSkill({
        ownerId: clerkUserId,
        name: skill.name,
        ...(skill.requiredTools ? { requiredTools: skill.requiredTools } : {}),
      });
      enableSkillCodeExecution(skill.requiredTools, conversationId);
      if (returnToConversation()) return;
      if (returnTo === 'composer' && router.canGoBack()) {
        router.back();
        return;
      }
      router.push('/(app)/(tabs)/chat' as Parameters<typeof router.push>[0]);
    },
    [clerkUserId, conversationId, installed, returnTo, returnToConversation, router, selectSkill],
  );

  const handleToggleInstall = useCallback(
    async (skill: ManagedSkillSummary, install: boolean) => {
      const account = captureCloudAccountEpoch();
      if (!account || account.ownerId !== clerkUserId || pendingSkill) return;
      setPendingSkill(skill.name);
      setActionError(null);
      try {
        const nextInstalled = install
          ? await installSkill(skill.name)
          : await uninstallSkill(skill.name);
        if (!isCloudAccountEpochCurrent(account)) return;
        setInstalled(nextInstalled);
        if (!install && selectedSkill?.name === skill.name) clearSkill();
      } catch (toggleError) {
        if (!isCloudAccountEpochCurrent(account)) return;
        setActionError({
          name: skill.name,
          message: skillActionFailureMessage(toggleError, install),
        });
      } finally {
        if (isCloudAccountEpochCurrent(account)) setPendingSkill(null);
      }
    },
    [clearSkill, clerkUserId, pendingSkill, selectedSkill],
  );

  const handleOpenSkill = useCallback(
    (skill: ManagedSkillSummary) =>
      router.push({ pathname: '/(app)/skills/[name]' as const, params: { name: skill.name } }),
    [router],
  );

  const handleImport = useCallback(async () => {
    setImportError(null);
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['text/markdown', 'text/x-markdown', 'text/plain', 'application/zip'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    const asset = picked.canceled ? null : picked.assets[0];
    if (!asset) return;
    setImporting(true);
    try {
      await importSkillFile({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType ?? 'text/markdown',
      });
      setReloadKey((key) => key + 1);
    } catch (error) {
      setImportError(cloudActionError(error, 'Could not import this skill. Try again.'));
    } finally {
      setImporting(false);
    }
  }, []);

  const load = useCallback(
    async (reason: 'initial' | 'refresh', signal?: AbortSignal) => {
      const account = captureCloudAccountEpoch();
      if (!account || account.ownerId !== clerkUserId) {
        setSkills([]);
        setInstalled(new Set());
        setError(null);
        return;
      }

      if (reason === 'initial') setLoading(true);
      else setRefreshing(true);
      setError(null);

      try {
        const [nextSkills, nextInstalled, authoring] = await Promise.all([
          fetchSkillCatalog(signal),
          fetchInstalledSkillNames(signal),
          fetchCanAuthorSkills(signal).catch(() => false),
        ]);
        if (!isCloudAccountEpochCurrent(account)) return;
        setSkills(nextSkills);
        setInstalled(nextInstalled);
        setCanAuthor(authoring);
      } catch (loadError) {
        if (signal?.aborted || !isCloudAccountEpochCurrent(account)) return;
        setError('Could not load Skills. Check your connection and try again.');
      } finally {
        if (isCloudAccountEpochCurrent(account)) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [clerkUserId],
  );

  useEffect(() => {
    if (!canLoad) {
      setSkills([]);
      setInstalled(new Set());
      setActionError(null);
      setError(null);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const controller = new AbortController();
    void load('initial', controller.signal);
    return () => controller.abort();
  }, [canLoad, clerkUserId, load, reloadKey]);

  const leftScreen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (leftScreen.current) {
        leftScreen.current = false;
        setReloadKey((key) => key + 1);
      }
      return () => {
        leftScreen.current = true;
      };
    }, []),
  );

  const filteredSkills = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return skills;
    return skills.filter(
      (skill) =>
        skill.name.toLowerCase().includes(normalized) ||
        skill.description.toLowerCase().includes(normalized) ||
        SOURCE_LABELS[skill.source].toLowerCase().includes(normalized),
    );
  }, [query, skills]);

  const installedSkillCount = useMemo(
    () => skills.filter((skill) => isSkillInstalled(skill, installed)).length,
    [installed, skills],
  );

  const renderSkill = useCallback(
    ({ item }: ListRenderItemInfo<ManagedSkillSummary>) => (
      <SkillRow
        skill={item}
        installed={isSkillInstalled(item, installed)}
        pending={pendingSkill === item.name}
        actionError={actionError?.name === item.name ? actionError.message : null}
        onUse={handleUseSkill}
        onToggleInstall={(skill, install) => void handleToggleInstall(skill, install)}
        onOpen={handleOpenSkill}
      />
    ),
    [actionError, handleOpenSkill, handleToggleInstall, handleUseSkill, installed, pendingSkill],
  );

  if (!FEATURES.skills) return <FeatureUnavailable feature="Skills" />;
  if (!isClerkLoaded || !isClerkSignedIn || !cloudActive) {
    return (
      <SkillsGate signedIn={isClerkSignedIn} onBack={handleBack} onContinue={handleContinue} />
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: pageBackground }}>
      <SkillsHeader onBack={handleBack} />
      <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
        <SearchField value={query} onChange={setQuery} />
      </View>

      {loading && skills.length === 0 ? (
        <LoadingCatalog />
      ) : error && skills.length === 0 ? (
        <CatalogError message={error} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : (
        <FlatList
          data={filteredSkills}
          keyExtractor={(skill) => `${skill.source}:${skill.name}`}
          renderItem={renderSkill}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: 40,
            gap: 10,
            flexGrow: 1,
          }}
          ListHeaderComponent={
            <View style={{ gap: 10 }}>
              <CatalogIntro count={installedSkillCount} />
              {canAuthor ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button
                    title="New skill"
                    variant="outline"
                    style={{ flex: 1 }}
                    onPress={() => setNewSkillOpen(true)}
                  />
                  <Button
                    title="Import"
                    variant="outline"
                    style={{ flex: 1 }}
                    loading={importing}
                    accessibilityLabel="Import a skill from a SKILL.md or zip file"
                    onPress={() => void handleImport()}
                  />
                </View>
              ) : null}
              {importError ? (
                <ErrorBanner message={importError} onRetry={() => void handleImport()} />
              ) : null}
              {error ? (
                <CatalogRefreshError message={error} onRetry={() => void load('refresh')} />
              ) : null}
            </View>
          }
          ListHeaderComponentStyle={{ paddingBottom: 12 }}
          ListEmptyComponent={<CatalogEmptyState query={query} onClear={() => setQuery('')} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load('refresh')}
              tintColor={colors.textPrimary}
              progressBackgroundColor={colors.surfaceElevated}
            />
          }
        />
      )}
      <NewSkillSheet
        visible={newSkillOpen}
        onClose={() => setNewSkillOpen(false)}
        onCreated={() => void load('refresh')}
      />
    </SafeAreaView>
  );
}
