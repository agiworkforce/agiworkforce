import { useState, useCallback, useMemo, useEffect, useRef, type ReactNode } from 'react';
import { Alert, View, Modal, FlatList, Platform, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import { FolderOpen, ChevronDown, X, Check, FolderMinus, Plus } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { syncNow } from '@/services/cloudSyncEngine';
import { ProjectEditorModal } from '@/src/features/projects/components/ProjectEditorModal';
import { useProjectStore } from '@/src/features/projects/store';
import { useProjectEditor } from '@/src/features/projects/useProjectEditor';
import { useCloudProjectStore } from '@/stores/projects/cloudProjectStore';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useChatStore } from '@/stores/chatStore';
import { useThemeColors, type ColorScheme, motion } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { contentColumn } from '@/src/shared/layout/contentColumn';

interface ProjectOption {
  id: string;
  name: string;
  description: string | null;
}

interface ProjectDropdownItemProps {
  project: ProjectOption;
  isActive: boolean;
  colors: ColorScheme;
  onSelect: (id: string) => void;
}

function ProjectDropdownItem({ project, isActive, colors, onSelect }: ProjectDropdownItemProps) {
  return (
    <Pressable
      onPress={() => onSelect(project.id)}
      style={{
        minHeight: 58,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 10,
        backgroundColor: colors.transparent,
      }}
      accessibilityLabel={`Select project: ${project.name}`}
      accessibilityRole="menuitem"
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: 12,
          flexShrink: 0,
          backgroundColor: isActive ? colors.accentSurface : colors.neutralSurface,
        }}
      >
        <FolderOpen size={16} color={isActive ? colors.teal : colors.textMuted} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          className="text-[14px] font-medium"
          style={{ color: isActive ? colors.teal : colors.textPrimary, lineHeight: 19 }}
          numberOfLines={1}
        >
          {project.name}
        </Text>
        {project.description ? (
          <Text
            style={{
              color: colors.textMuted,
              fontSize: typeScale.caption,
              lineHeight: 18,
              marginTop: 2,
            }}
            numberOfLines={1}
          >
            {project.description}
          </Text>
        ) : null}
      </View>
      {isActive && <Check size={16} color={colors.teal} />}
    </Pressable>
  );
}

interface ProjectPickerRowProps {
  icon: ReactNode;
  label: string;
  textColor: string;
  surfaceColor: string;
  trailing?: ReactNode;
  onPress: () => void;
}

function ProjectPickerRow({
  icon,
  label,
  textColor,
  surfaceColor,
  trailing,
  onPress,
}: ProjectPickerRowProps) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        minHeight: 58,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 10,
      }}
      accessibilityLabel={label}
      accessibilityRole="menuitem"
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: 12,
          flexShrink: 0,
          backgroundColor: surfaceColor,
        }}
      >
        {icon}
      </View>
      <Text style={{ color: textColor, fontSize: typeScale.subhead, lineHeight: 19, flex: 1 }}>
        {label}
      </Text>
      {trailing}
    </Pressable>
  );
}

interface ProjectSelectorBarProps {
  openSignal?: number;
  conversation?: { id: string; projectId?: string; executionMode: 'local' | 'cloud' };
}

export function ProjectSelectorBar({ openSignal, conversation }: ProjectSelectorBarProps = {}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  const appModeIsCloud = useChatAppModeStore((s) => s.appMode) === 'cloud';
  const isCloud = conversation ? conversation.executionMode === 'cloud' : appModeIsCloud;
  const moveConversationToProject = useChatStore((s) => s.moveConversationToProject);
  const localProjects = useProjectStore((s) => s.projects);
  const localActiveId = useProjectStore((s) => s.activeProjectId);
  const setLocalActive = useProjectStore((s) => s.setActiveProject);
  const cloudProjects = useCloudProjectStore((s) => s.projects);
  const cloudActiveId = useCloudProjectStore((s) => s.activeProjectId);
  const setCloudActive = useCloudProjectStore((s) => s.setActiveCloudProject);

  const projects: ProjectOption[] = useMemo(
    () =>
      isCloud
        ? cloudProjects
            .filter((p) => p.deletedAt === null)
            .map((p) => ({ id: p.id, name: p.name, description: p.description }))
        : localProjects.map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description ?? null,
          })),
    [isCloud, cloudProjects, localProjects],
  );
  const activeProjectId = conversation
    ? (conversation.projectId ?? null)
    : isCloud
      ? cloudActiveId
      : localActiveId;
  const setGlobalActiveProject = isCloud ? setCloudActive : setLocalActive;
  const conversationId = conversation?.id;
  const setActiveProject = useCallback(
    (id: string | null) => {
      if (!conversationId) {
        setGlobalActiveProject(id);
        return;
      }
      void moveConversationToProject(conversationId, id).then((moved) => {
        if (moved) {
          setGlobalActiveProject(id);
          return;
        }
        Alert.alert(
          id ? 'Could not move chat to project' : 'Could not remove chat from project',
          'The change has been undone. Check your connection and try again.',
        );
      });
    },
    [conversationId, moveConversationToProject, setGlobalActiveProject],
  );

  const handleCreated = useCallback(
    async (projectId: string) => {
      // A saved Cloud chat can only join a project the server already holds.
      if (conversationId && isCloud) await syncNow().catch(() => undefined);
      setActiveProject(projectId);
    },
    [conversationId, isCloud, setActiveProject],
  );
  const editor = useProjectEditor(undefined, handleCreated);
  const { openCreate } = editor;
  // The editor creates a project in the mode the app is in.
  const canCreate = isCloud === appModeIsCloud && editor.scopeReady;
  const createAfterClose = useRef(false);

  const [dropdownVisible, setDropdownVisible] = useState(false);
  const isSheetDriven = openSignal !== undefined;

  const previousOpenSignalRef = useRef(openSignal);
  useEffect(() => {
    if (openSignal === undefined) return;
    if (previousOpenSignalRef.current === openSignal) return;
    previousOpenSignalRef.current = openSignal;
    setDropdownVisible(true);
  }, [openSignal]);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;
  const sheetMaxHeight = Math.min(height * 0.66, 520);
  const listMaxHeight = Math.max(140, sheetMaxHeight - 132 - insets.bottom);

  const handleOpenDropdown = useCallback(() => setDropdownVisible(true), []);

  // iOS cannot present the editor while the sheet is still on screen.
  const handleSheetDismissed = useCallback(() => {
    if (!createAfterClose.current) return;
    createAfterClose.current = false;
    openCreate();
  }, [openCreate]);

  const handleNewProject = useCallback(() => {
    createAfterClose.current = true;
    setDropdownVisible(false);
    if (Platform.OS !== 'ios') setTimeout(handleSheetDismissed, 0);
  }, [handleSheetDismissed]);

  const handleSelect = useCallback(
    (id: string) => {
      setActiveProject(activeProjectId === id ? null : id);
      setDropdownVisible(false);
    },
    [activeProjectId, setActiveProject],
  );

  const handleClearProject = useCallback(() => {
    setActiveProject(null);
  }, [setActiveProject]);

  if (projects.length === 0 && !isSheetDriven) return null;

  return (
    <>
      <View className="px-4 pb-1" style={{ display: isSheetDriven ? 'none' : 'flex' }}>
        {activeProject ? (
          <Animated.View entering={FadeIn.duration(motion.quick)}>
            <Pressable
              onPress={handleOpenDropdown}
              className="flex-row items-center gap-2 self-start rounded-full px-3 py-1.5 active:opacity-70"
              style={{
                backgroundColor: colors.accentSurface,
                borderWidth: 1,
                borderColor: colors.accentBorder,
              }}
              accessibilityLabel={`Active project: ${activeProject.name}. Tap to change`}
              accessibilityRole="button"
            >
              <FolderOpen size={12} color={colors.teal} />
              <Text
                className="text-sm font-medium flex-shrink"
                style={{ color: colors.teal }}
                numberOfLines={1}
              >
                {activeProject.name}
              </Text>
              <ChevronDown size={11} color={colors.teal} />
              <Pressable
                onPress={handleClearProject}
                hitSlop={8}
                className="ml-0.5 active:opacity-60"
                accessibilityLabel="Clear project"
                accessibilityRole="button"
              >
                <X size={12} color={colors.teal} />
              </Pressable>
            </Pressable>
          </Animated.View>
        ) : (
          <Pressable
            onPress={handleOpenDropdown}
            className="flex-row items-center gap-1.5 self-start rounded-full px-3 py-1.5 active:opacity-70"
            style={{ backgroundColor: colors.neutralSurface }}
            accessibilityLabel="Select a project for this chat"
            accessibilityRole="button"
          >
            <FolderMinus size={12} color={colors.textMuted} />
            <Text style={{ color: colors.textMuted, fontSize: typeScale.caption }}>No project</Text>
            <ChevronDown size={11} color={colors.textMuted} />
          </Pressable>
        )}
      </View>

      <Modal
        visible={dropdownVisible}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setDropdownVisible(false)}
        onDismiss={handleSheetDismissed}
      >
        <Pressable
          accessible={false}
          style={{
            flex: 1,
            justifyContent: 'flex-end',
            backgroundColor: colors.scrim,
          }}
          onPress={() => setDropdownVisible(false)}
          accessibilityViewIsModal
        >
          <Pressable
            testID="project-selector-sheet"
            accessible={false}
            onPress={(e) => e.stopPropagation()}
            style={{
              ...contentColumn('reading'),
              backgroundColor: colors.surfaceOverlay,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              borderWidth: 1,
              borderColor: colors.border,
              borderBottomWidth: 0,
              maxHeight: sheetMaxHeight,
              overflow: 'hidden',
              paddingBottom: Math.max(insets.bottom, 10),
            }}
          >
            <View>
              <View
                style={{
                  alignItems: 'center',
                  paddingTop: 8,
                  paddingBottom: 4,
                }}
              >
                <View
                  style={{
                    width: 38,
                    height: 4,
                    borderRadius: 999,
                    backgroundColor: colors.border,
                  }}
                />
              </View>

              <View
                style={{
                  paddingHorizontal: 18,
                  paddingTop: 8,
                  paddingBottom: 10,
                }}
              >
                <Text
                  style={{
                    color: colors.textPrimary,
                    fontSize: typeScale.title3,
                    fontWeight: '700',
                  }}
                >
                  Projects
                </Text>
                <Text
                  style={{
                    color: colors.textSecondary,
                    fontSize: typeScale.footnote,
                    lineHeight: 18,
                    marginTop: 3,
                  }}
                >
                  Choose the project context for this chat.
                </Text>
              </View>

              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: 18,
                  paddingVertical: 8,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                }}
              >
                <Text
                  style={{
                    color: colors.textSecondary,
                    fontSize: typeScale.footnote,
                    fontWeight: '600',
                  }}
                >
                  Select project
                </Text>
                <Pressable
                  onPress={() => setDropdownVisible(false)}
                  accessibilityLabel="Close project picker"
                  accessibilityRole="button"
                  hitSlop={5}
                  style={({ pressed }) => ({
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
                  })}
                >
                  <X size={14} color={colors.textMuted} />
                </Pressable>
              </View>

              <FlatList
                data={projects}
                keyExtractor={(item) => item.id}
                style={{ maxHeight: listMaxHeight }}
                contentContainerStyle={{ paddingBottom: 6 }}
                ListHeaderComponent={
                  <>
                    {canCreate ? (
                      <ProjectPickerRow
                        icon={<Plus size={16} color={colors.textPrimary} />}
                        label={t('chat:sidebar.newProject')}
                        textColor={colors.textPrimary}
                        surfaceColor={colors.neutralSurface}
                        onPress={handleNewProject}
                      />
                    ) : null}
                    {projects.length > 0 ? (
                      <ProjectPickerRow
                        icon={<FolderMinus size={16} color={colors.textMuted} />}
                        label="No project"
                        textColor={colors.textMuted}
                        surfaceColor={colors.neutralSurface}
                        trailing={
                          activeProjectId ? null : <Check size={16} color={colors.textMuted} />
                        }
                        onPress={() => {
                          setActiveProject(null);
                          setDropdownVisible(false);
                        }}
                      />
                    ) : null}
                  </>
                }
                ListEmptyComponent={
                  <Text
                    style={{
                      color: colors.textSecondary,
                      fontSize: typeScale.subhead,
                      paddingHorizontal: 18,
                      paddingVertical: 14,
                    }}
                  >
                    {t('chat:composer.noProjectsYet')}
                  </Text>
                }
                renderItem={({ item }) => (
                  <ProjectDropdownItem
                    project={item}
                    isActive={item.id === activeProjectId}
                    colors={colors}
                    onSelect={handleSelect}
                  />
                )}
                ItemSeparatorComponent={() => (
                  <View
                    style={{
                      height: 1,
                      backgroundColor: colors.borderLight,
                      marginHorizontal: 16,
                    }}
                  />
                )}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ProjectEditorModal editor={editor} />
    </>
  );
}
