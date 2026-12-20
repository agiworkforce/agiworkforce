import { useCallback, useMemo } from 'react';
import { View, ScrollView } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { useRouter } from 'expo-router';
import { Clock, MessageSquare, SquarePen } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { useChatMessageStore, useChatCloudMessageStore } from '@/stores/chatStore';
import { useProjectStore } from '@/src/features/projects/store';
import { useCloudProjectStore } from '@/stores/projects/cloudProjectStore';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { formatRelativeTime } from '@agiworkforce/utils/format';
import { answerPlainText } from '@/src/features/chat/utils/markdownPlainText';
import { PROJECT_ORIGIN } from './ProjectChatBackButton';
import { contentColumn } from '@/src/shared/layout/contentColumn';

interface ProjectChatsTabProps {
  projectId: string;
}

function EmptyState({ onNewChat }: { onNewChat: () => void }) {
  const colors = useThemeColors();
  return (
    <View className="items-center justify-center py-16 px-6" style={contentColumn('reading')}>
      <View
        className="w-16 h-16 rounded-2xl items-center justify-center mb-4"
        style={{ backgroundColor: `${colors.textMuted}14` }}
      >
        <MessageSquare size={28} color={colors.textMuted} />
      </View>
      <Text
        className="text-[15px] font-semibold text-center mb-2"
        style={{ color: colors.textPrimary }}
      >
        No chats yet
      </Text>
      <Text
        className="text-sm text-center leading-[19px] mb-6"
        style={{ color: colors.textSecondary }}
      >
        Start a conversation in this project.
      </Text>
      <PressableBox
        onPress={onNewChat}
        className="flex-row items-center gap-2 px-5 py-2.5 rounded-xl"
        style={{
          backgroundColor: `${colors.teal}18`,
          borderWidth: 1,
          borderColor: `${colors.teal}35`,
        }}
        accessibilityRole="button"
        accessibilityLabel="New chat"
      >
        <SquarePen size={15} color={colors.teal} />
        <Text className="text-sm font-semibold" style={{ color: colors.teal }}>
          New chat
        </Text>
      </PressableBox>
    </View>
  );
}

export function ProjectChatsTab({ projectId }: ProjectChatsTabProps) {
  const colors = useThemeColors();
  const router = useRouter();

  const isCloud = useChatAppModeStore((s) => s.appMode) === 'cloud';
  const localConversations = useChatMessageStore((s) => s.conversations);
  const cloudConversations = useChatCloudMessageStore((s) => s.conversations);
  const conversations = useMemo(
    () =>
      (isCloud ? cloudConversations : localConversations).filter(
        (conversation) => conversation.projectId === projectId,
      ),
    [isCloud, cloudConversations, localConversations, projectId],
  );
  const previews = useMemo(
    () =>
      new Map(
        conversations.map((conversation) => [
          conversation.id,
          conversation.lastMessage
            ? answerPlainText(conversation.lastMessage).replace(/\s+/g, ' ').trim()
            : '',
        ]),
      ),
    [conversations],
  );

  const setLocalActive = useProjectStore((s) => s.setActiveProject);
  const setCloudActive = useCloudProjectStore((s) => s.setActiveCloudProject);

  const handleNewChat = useCallback(() => {
    if (isCloud) setCloudActive(projectId);
    else setLocalActive(projectId);
    router.push({
      pathname: '/(app)/(tabs)/chat',
      params: { from: PROJECT_ORIGIN },
    } as Parameters<typeof router.push>[0]);
  }, [router, projectId, isCloud, setCloudActive, setLocalActive]);

  const handleOpenChat = useCallback(
    (id: string) => {
      router.push({
        pathname: '/(app)/chat/[id]' as const,
        params: { id, from: PROJECT_ORIGIN },
      });
    },
    [router],
  );

  return (
    <View className="flex-1">
      <View className="px-4 pt-4 pb-2" style={contentColumn('reading')}>
        <PressableBox
          onPress={handleNewChat}
          className="flex-row items-center justify-center gap-2 py-3 rounded-xl"
          style={{
            backgroundColor: `${colors.teal}18`,
            borderWidth: 1,
            borderColor: `${colors.teal}35`,
          }}
          accessibilityRole="button"
          accessibilityLabel="New chat in this project"
        >
          <SquarePen size={16} color={colors.teal} />
          <Text className="text-[14px] font-semibold" style={{ color: colors.teal }}>
            New chat
          </Text>
        </PressableBox>
      </View>

      {conversations.length === 0 ? (
        <EmptyState onNewChat={handleNewChat} />
      ) : (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            ...contentColumn('reading'),
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: 40,
          }}
          showsVerticalScrollIndicator={false}
        >
          {conversations.map((convo) => (
            <PressableBox
              key={convo.id}
              onPress={() => handleOpenChat(convo.id)}
              className="flex-row items-start gap-3 px-4 py-3 rounded-xl mb-2 active:opacity-75"
              style={{
                backgroundColor: colors.surfaceElevated,
                borderWidth: 1,
                borderColor: colors.border,
              }}
              accessibilityRole="button"
              accessibilityLabel={`Open chat: ${convo.title}`}
            >
              <View
                className="w-9 h-9 rounded-lg items-center justify-center mt-0.5"
                style={{ backgroundColor: `${colors.textMuted}14` }}
              >
                <MessageSquare size={17} color={colors.textMuted} />
              </View>

              <View className="flex-1">
                <Text
                  className="text-[14px] font-medium"
                  style={{ color: colors.textPrimary }}
                  numberOfLines={1}
                >
                  {convo.title}
                </Text>
                {previews.get(convo.id) ? (
                  <Text
                    className="text-sm mt-0.5 leading-[18px]"
                    style={{ color: colors.textSecondary }}
                    numberOfLines={2}
                  >
                    {previews.get(convo.id)}
                  </Text>
                ) : null}
                <View className="flex-row items-center gap-1 mt-1">
                  <Clock size={10} color={colors.textMuted} />
                  <Text className="text-sm" style={{ color: colors.textMuted }}>
                    {formatRelativeTime(convo.updatedAt)}
                  </Text>
                </View>
              </View>
            </PressableBox>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
