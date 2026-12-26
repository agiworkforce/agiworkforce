import { Alert } from 'react-native';
import {
  councilTextSize,
  outgrowsCouncilEstimate,
  type CouncilApi,
} from '@agiworkforce/client-runtime';
import type { CouncilEstimate, CouncilEstimateReply } from '@agiworkforce/cloud-contracts';
import i18next from 'i18next';
import { purchaseNeutralRemainder } from '@/services/failureCopy';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { resolveCloudProjectId } from '@/stores/chat/chatMessageStore';
import type { ArmedCouncil, CouncilChoice, CouncilCounted } from './composerStore';
import { formatAmount } from './presentation';
import { councilApi, councilFailureMessage } from './service';

export interface CountedEstimate {
  reply: CouncilEstimateReply;
  counted: CouncilCounted;
}

/** The chat as it is now. `chatKey` names a new one when no saved chat has it. */
function chatNow(chatKey: string): { saved: boolean; projectId: string | undefined; mark: string } {
  const { conversations, messages } = useChatCloudMessageStore.getState();
  const chat = conversations.find(({ id }) => id === chatKey);
  const projectId = chat ? chat.projectId : resolveCloudProjectId();
  const last = messages[chatKey]?.at(-1)?.id;
  return { saved: chat !== undefined, projectId, mark: [projectId, last].join(' ') };
}

/** What a council would use on `text` in this chat. */
export async function estimateCouncil(
  chatKey: string,
  text: string,
  config: CouncilChoice['config'],
  signal?: AbortSignal,
  api: CouncilApi = councilApi,
): Promise<CountedEstimate> {
  const { saved, projectId, mark } = chatNow(chatKey);
  const size = councilTextSize(text);
  const reply = await api.estimate(
    {
      ...(config ? { config } : {}),
      ...size,
      ...(saved ? { conversationId: chatKey } : projectId ? { projectId } : {}),
    },
    signal,
  );
  return { reply, counted: { ...size, chat: mark } };
}

/** The council as the person agrees to it with this estimate in front of them. */
export function armedWith(choice: CouncilChoice, estimate: CountedEstimate): ArmedCouncil {
  const { config, estimate: shown } = estimate.reply;
  return {
    choice: choice.choice,
    name: choice.name,
    config: choice.config,
    limit: config.limits.spend === null ? shown.suggestedLimit : null,
    counted: estimate.counted,
  };
}

function isHigher(next: ArmedCouncil['limit'], told: ArmedCouncil['limit']): boolean {
  if (!next || !told) return false;
  return next.unit !== told.unit || next.value > told.value;
}

/** Shows what the council would use now, and asks whether it may start with that. */
function agreesTo(estimate: CouncilEstimate): Promise<boolean> {
  const t = i18next.getFixedT(i18next.language, 'chat');
  const typical = formatAmount(t, estimate.typical);
  const ceiling = formatAmount(t, estimate.ceiling);
  const words = [
    t('council.outgrown.description'),
    typical && ceiling ? t('council.composer.expected', { typical, ceiling }) : null,
    estimate.shortfall ? purchaseNeutralRemainder(estimate.shortfall) : null,
  ];
  return new Promise((resolve) => {
    Alert.alert(t('council.outgrown.title'), words.filter(Boolean).join('\n\n'), [
      { text: t('council.cancel'), style: 'cancel', onPress: () => resolve(false) },
      { text: t('council.outgrown.confirm'), onPress: () => resolve(true) },
    ]);
  });
}

/**
 * The council with a limit that fits what is sent. The one the person was shown
 * is kept while its estimate counted about as much. Otherwise the estimate is
 * read again, and a higher limit is asked about. `message` says why there is
 * none, and is null when the person said no.
 */
export async function councilToStart(
  input: { conversationId: string; objective: string; council: ArmedCouncil },
  limitOutdated: boolean,
  api: CouncilApi = councilApi,
): Promise<ArmedCouncil | { message: string | null }> {
  const { conversationId, objective, council } = input;
  const fits =
    chatNow(conversationId).mark === council.counted.chat &&
    !outgrowsCouncilEstimate(councilTextSize(objective), council.counted);
  if (council.limit === null || (fits && !limitOutdated)) return council;
  const failed = i18next.t('council.estimate.failed', { ns: 'chat' });
  try {
    const estimate = await estimateCouncil(
      conversationId,
      objective,
      council.config,
      undefined,
      api,
    );
    const { ready, estimate: shown } = estimate.reply;
    if (!ready) return { message: purchaseNeutralRemainder(shown.shortfall ?? '') || failed };
    const next = armedWith(council, estimate);
    if (!isHigher(next.limit, council.limit) || (await agreesTo(shown))) return next;
    return { message: null };
  } catch (error) {
    return { message: councilFailureMessage(error, failed) };
  }
}
