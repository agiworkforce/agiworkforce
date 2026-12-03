/* eslint-disable @typescript-eslint/no-require-imports */

import React from 'react';
import { Modal } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import type { ChatMessage } from '@/types/chat';

jest.mock('@/src/ui/theme', () => {
  const actual = jest.requireActual('@/src/ui/theme/tokens');
  return {
    ...actual,
    useThemeColors: () => actual.lightColors,
  };
});

jest.mock('@/components/ui/Text', () => {
  const RN = require('react-native');
  const Text = (props: Record<string, unknown>) => <RN.Text {...props} />;
  Text.displayName = 'Text';
  return { Text };
});

jest.mock('@/src/features/chat/components/MessageContentRenderer', () => {
  const RN = require('react-native');
  return {
    renderMarkdownContent: (content: string) => [<RN.Text key="content">{content}</RN.Text>],
  };
});

jest.mock('react-native-reanimated', () => {
  const RN = require('react-native');
  const fadeBuilder = {
    duration: () => ({
      springify: () => undefined,
    }),
  };
  return {
    __esModule: true,
    Easing: { linear: (value: number) => value },
    cancelAnimation: jest.fn(),
    useAnimatedProps: (factory: () => unknown) => factory(),
    useSharedValue: <T,>(value: T) => ({ value }),
    withRepeat: <T,>(value: T) => value,
    withTiming: <T,>(value: T) => value,
    default: { createAnimatedComponent: (component: unknown) => component, View: RN.View },
    FadeInDown: fadeBuilder,
    useReducedMotion: () => false,
  };
});

jest.mock('expo-image', () => {
  const RN = require('react-native');
  return {
    Image: (props: Record<string, unknown>) => <RN.View testID="expo-image" {...props} />,
  };
});

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light' },
  impactAsync: jest.fn(),
}));

jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  const Icon = (props: Record<string, unknown>) => <RN.View {...props} />;
  return new Proxy({}, { get: () => Icon });
});

jest.mock('react-native-gesture-handler', () => {
  const RN = require('react-native');
  return {
    TapGestureHandler: ({ children }: { children: React.ReactNode }) => (
      <RN.View>{children}</RN.View>
    ),
    State: { ACTIVE: 'ACTIVE' },
  };
});

jest.mock('@/src/features/chat/components/StreamingIndicator', () => ({
  StreamingIndicator: () => null,
}));
jest.mock('@/src/features/chat/components/ThinkingChip', () => {
  const RN = require('react-native');
  return { ThinkingChip: () => <RN.Text>Legacy thinking</RN.Text> };
});
jest.mock('@/src/features/chat/components/ToolCallTimeline', () => {
  const RN = require('react-native');
  return {
    ToolCallTimeline: () => <RN.Text>Legacy tool timeline</RN.Text>,
    ToolCallDetailsSheet: ({
      tool,
    }: {
      tool: { searchResults?: Array<{ title: string }> } | null;
    }) =>
      tool ? (
        <RN.View>
          <RN.Text>Structured tool details</RN.Text>
          {tool.searchResults?.map((result) => (
            <RN.Text key={result.title}>{result.title}</RN.Text>
          ))}
        </RN.View>
      ) : null,
  };
});
jest.mock('@/src/features/chat/components/AgentActivityTimeline', () => {
  const RN = require('react-native');
  return {
    AgentActivityTimeline: ({
      activity,
      reasoning,
    }: {
      activity: { status: string };
      reasoning?: React.ReactNode;
    }) => (
      <RN.View testID="canonical-activity">
        <RN.Text>Canonical activity: {activity.status}</RN.Text>
        {reasoning}
      </RN.View>
    ),
  };
});
jest.mock('@/src/features/chat/components/InlineArtifactCard', () => {
  const RN = require('react-native');
  return {
    InlineArtifactCard: ({
      artifact,
    }: {
      artifact: {
        id: string;
        type: string;
        title: string;
        content: string;
        generatedFile?: { fileName: string };
      };
    }) => (
      <RN.Text testID={`inline-artifact-${artifact.id}`}>
        {[
          artifact.title,
          artifact.type,
          artifact.generatedFile?.fileName ?? 'no-file',
          artifact.content,
        ].join('|')}
      </RN.Text>
    ),
  };
});
jest.mock('@/src/features/chat/components/ArtifactFullScreen', () => ({
  ArtifactFullScreen: () => null,
}));
jest.mock('@/src/features/chat/components/StatusStep', () => {
  const RN = require('react-native');
  return { StatusStep: () => <RN.Text>Legacy status step</RN.Text> };
});
jest.mock('@/src/features/chat/components/GeneratedImage', () => ({ GeneratedImage: () => null }));
jest.mock('@/src/features/chat/components/ImageGenProgress', () => ({
  ImageGenProgress: () => null,
}));
jest.mock('@/src/features/chat/components/ImageFullScreen', () => ({
  ImageFullScreen: () => null,
}));
jest.mock('@/src/features/chat/components/FileExportButton', () => ({
  FileExportButton: () => null,
}));
jest.mock('@/src/features/chat/components/CitationChip', () => ({ CitationChip: () => null }));
jest.mock('@/src/features/chat/components/CollapsibleSources', () => ({
  CollapsibleSources: () => null,
}));
jest.mock('@/src/features/chat/components/MessageEditModal', () => ({
  MessageEditModal: () => null,
}));
jest.mock('@/src/features/chat/components/ProvenanceFooter', () => {
  const RN = require('react-native');
  return {
    ProvenanceFooter: ({ provider, model }: { provider?: string; model?: string }) => (
      <RN.Text>{[provider, model].filter(Boolean).join(' · ')}</RN.Text>
    ),
  };
});
jest.mock('@/src/features/chat/components/PerformanceChip', () => ({
  PerformanceChip: () => null,
}));
jest.mock('@/src/features/chat/components/ReportFlagButton', () => ({
  ReportSheet: () => null,
}));

const mockShowToast = jest.fn();
jest.mock('@/src/shared/components/Toast', () => ({
  ...jest.requireActual('@/src/shared/components/Toast'),
  showToast: (...args: unknown[]) => mockShowToast(...args),
}));

import { MessageBubble } from '@/src/features/chat/components/MessageBubble';
import { lightColors } from '@/src/ui/theme/tokens';
import { useArtifactStore } from '@/src/features/artifacts/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import {
  DEFAULT_LOCAL_MODEL_ID,
  getDisplayName,
  getModelById,
  getShortDisplayName,
} from '@/src/features/model-picker/service';
import { requireAutoMode, requireMobileCloudModel } from '../test-utils/modelFixtures';
import { getManagedModelPresentationLabel } from '@agiworkforce/unified-chat/model-info';

const LOCAL_MODEL_LABEL = getShortDisplayName(DEFAULT_LOCAL_MODEL_ID);
const SYNTHETIC_CLOUD_MODEL_ID = 'fixture-cloud-model';

describe('MessageBubble model label', () => {
  beforeEach(() => {
    useArtifactStore.setState({ artifacts: [] });
    useChatAppModeStore.setState({ appMode: 'local' });
  });

  it('wraps full-size response actions and keeps variant selection reachable', () => {
    const onSelectVariant = jest.fn();
    const message: ChatMessage = {
      id: 'answer-2',
      role: 'assistant',
      content: 'A complete answer.',
      createdAt: '2026-10-31T00:00:00.000Z',
    };
    const view = render(
      <MessageBubble
        message={message}
        onRetryMessage={jest.fn()}
        onReaction={jest.fn()}
        variant={{ index: 1, total: 3, previousId: 'answer-1', nextId: 'answer-3' }}
        onSelectVariant={onSelectVariant}
      />,
    );

    expect(view.getByLabelText('Message actions')).toHaveStyle({ flexWrap: 'wrap' });
    for (const name of [
      'Copy',
      'Read aloud',
      'More message actions for AGI',
      'Regenerate response',
      'Previous response',
      'Next response',
    ]) {
      expect(view.getByRole('button', { name })).toHaveStyle({ width: 44, height: 44 });
    }
    expect(view.queryByRole('button', { name: 'Good response' })).toBeNull();
    expect(view.queryByRole('button', { name: 'Bad response' })).toBeNull();
    fireEvent.press(view.getByRole('button', { name: 'Next response' }));
    expect(onSelectVariant).toHaveBeenCalledWith('answer-3');
  });

  it('wraps a failed reply notice inside the reading column instead of running off screen', () => {
    const message: ChatMessage = {
      id: 'answer-failed',
      role: 'assistant',
      content: '',
      createdAt: '2026-11-11T00:00:00.000Z',
      metadata: {
        streamError:
          'Apple Intelligence could not finish this reply on this device. Try again, or choose another on-device model.',
      },
    };
    const onSwitchModel = jest.fn();
    const view = render(
      <MessageBubble
        message={{
          ...message,
          metadata: {
            streamError: {
              message:
                'Your plan has no credits left this period, so the reply could not start. Switch to another model or try again later.',
              code: 'billing_period_not_renewed',
            },
          },
        }}
        onRetryMessage={jest.fn()}
        onSwitchModel={onSwitchModel}
      />,
    );

    expect(view.getByTestId('stream-failure-notice-text')).toHaveStyle({ flexShrink: 1 });
    const actions = view.getByTestId('stream-failure-notice-actions');
    expect(actions).toHaveStyle({ flexDirection: 'row', flexWrap: 'wrap' });
    expect(within(actions).getByText('Retry')).toBeTruthy();
    expect(view.getByTestId('stream-failure-notice-text').parent).not.toBe(actions);
    expect(
      view.getByLabelText(
        'Your plan has no credits left this period, so the reply could not start. Switch to another model or try again later. Tap to try again.',
      ),
    ).toHaveStyle({ alignSelf: 'flex-start', maxWidth: '100%' });
  });

  it('rates from the More menu and follows the stored rating when a failed write restores the previous value', () => {
    const message: ChatMessage = {
      id: 'm-rated',
      role: 'assistant',
      content: 'A rated answer.',
      createdAt: new Date().toISOString(),
      metadata: { reaction: null },
    };
    const onReaction = jest.fn();
    const view = render(<MessageBubble message={message} onReaction={onReaction} />);
    const openMenu = () => {
      fireEvent.press(view.getByRole('button', { name: /^More message actions for / }));
      return view
        .UNSAFE_getAllByType(Modal)
        .find((modal) => modal.props.visible && modal.props.onDismiss)!;
    };
    const goodLabel = () =>
      view.getByTestId('message-action-good-response').props.accessibilityLabel;

    const menu = openMenu();
    expect(goodLabel()).toBe('Good Response');
    expect(view.getByTestId('message-action-bad-response')).toBeTruthy();
    fireEvent.press(view.getByTestId('message-action-good-response'));
    act(() => menu.props.onDismiss());
    expect(onReaction).toHaveBeenCalledTimes(1);
    expect(onReaction).toHaveBeenCalledWith('m-rated', 'thumbsUp');

    view.rerender(
      <MessageBubble
        message={{ ...message, metadata: { reaction: 'thumbsUp' } }}
        onReaction={onReaction}
      />,
    );
    openMenu();
    expect(goodLabel()).toBe('Remove Good Response');

    view.rerender(<MessageBubble message={message} onReaction={onReaction} />);
    expect(goodLabel()).toBe('Good Response');
  });

  it('confirms a rating from the More menu with a passing notice, and its removal', () => {
    mockShowToast.mockClear();
    const message: ChatMessage = {
      id: 'm-confirmed',
      role: 'assistant',
      content: 'An answer to rate.',
      createdAt: new Date().toISOString(),
      metadata: { reaction: null },
    };
    const onReaction = jest.fn();
    const view = render(<MessageBubble message={message} onReaction={onReaction} />);
    const choose = (testID: string) => {
      fireEvent.press(view.getByRole('button', { name: /^More message actions for / }));
      const menu = view
        .UNSAFE_getAllByType(Modal)
        .find((modal) => modal.props.visible && modal.props.onDismiss)!;
      fireEvent.press(view.getByTestId(testID));
      act(() => menu.props.onDismiss());
    };

    choose('message-action-bad-response');
    expect(onReaction).toHaveBeenLastCalledWith('m-confirmed', 'thumbsDown');
    expect(mockShowToast).toHaveBeenLastCalledWith('Thanks for your feedback');

    view.rerender(
      <MessageBubble
        message={{ ...message, metadata: { reaction: 'thumbsDown' } }}
        onReaction={onReaction}
      />,
    );
    choose('message-action-bad-response');
    expect(onReaction).toHaveBeenLastCalledWith('m-confirmed', null);
    expect(mockShowToast).toHaveBeenLastCalledWith('Rating removed');
    expect(mockShowToast).toHaveBeenCalledTimes(2);
  });

  it('shows the friendly local model name instead of the internal model ID', () => {
    const message: ChatMessage = {
      id: 'm-1',
      role: 'assistant',
      content: 'Local AI runs on this device.',
      createdAt: new Date().toISOString(),
      model: DEFAULT_LOCAL_MODEL_ID,
    };

    const { getByText, queryByText, getByLabelText } = render(
      <MessageBubble message={message} showModelName />,
    );

    expect(getByText(new RegExp(LOCAL_MODEL_LABEL))).toBeTruthy();
    expect(queryByText(DEFAULT_LOCAL_MODEL_ID)).toBeNull();
    expect(getByLabelText(`More message actions for ${LOCAL_MODEL_LABEL}`)).toBeTruthy();
  });

  it('names the Cloud model that answered, even when the turn asked for Auto', () => {
    const cloudModel = requireMobileCloudModel();
    const autoModeId = requireAutoMode().id;
    const message: ChatMessage = {
      id: 'm-cloud',
      role: 'assistant',
      content: 'Answered in Cloud.',
      createdAt: new Date().toISOString(),
      model: autoModeId,
      metadata: { requestedModel: autoModeId, resolvedModel: cloudModel.id },
    };

    const { getByText, queryByText } = render(<MessageBubble message={message} showModelName />);

    expect(getByText(`AGI Cloud · ${getModelById(cloudModel.id)?.name}`)).toBeTruthy();
    expect(queryByText(/Local Mode/)).toBeNull();
  });

  it('says a free-pool turn was answered through the free pool', () => {
    const cloudModel = requireMobileCloudModel();
    const message: ChatMessage = {
      id: 'm-free',
      role: 'assistant',
      content: 'Answered on the free lane.',
      createdAt: new Date().toISOString(),
      model: cloudModel.id,
      metadata: { requestedModel: cloudModel.id, resolvedModel: cloudModel.id, routeLane: 'free' },
    };

    const view = render(<MessageBubble message={message} showModelName />);

    expect(
      view.getByText(
        `AGI Cloud · ${getManagedModelPresentationLabel(cloudModel.id, { freePool: true })}`,
      ),
    ).toBeTruthy();
    expect(view.getByText(/via free pool$/)).toBeTruthy();

    view.rerender(
      <MessageBubble
        message={{ ...message, metadata: { ...message.metadata, routeLane: 'managed' } }}
        showModelName
      />,
    );
    expect(view.queryByText(/via free pool/)).toBeNull();
  });

  it('names a picked Cloud model that is not its provider preview model', () => {
    const pickedModel = requireMobileCloudModel(
      (model) => getModelById(model.id) === undefined,
      'Cloud model outside the per-provider preview list',
    );
    const message: ChatMessage = {
      id: 'm-cloud-picked',
      role: 'assistant',
      content: 'Answered by the picked model.',
      createdAt: new Date().toISOString(),
      model: pickedModel.id,
      metadata: { requestedModel: pickedModel.id, resolvedModel: pickedModel.id },
    };

    const { getByText } = render(<MessageBubble message={message} showModelName />);

    expect(getByText(`AGI Cloud · ${getDisplayName(pickedModel.id)}`)).toBeTruthy();
  });

  it('renders canonical Cloud activity once and suppresses duplicate legacy step/tool rows', () => {
    const message: ChatMessage = {
      id: 'm-cloud-1',
      role: 'assistant',
      content: 'Verified answer.',
      createdAt: new Date().toISOString(),
      model: SYNTHETIC_CLOUD_MODEL_ID,
      reasoning: 'private provider scratchpad',
      steps: [
        {
          id: 'step-1',
          title: 'Legacy step',
          status: 'completed',
        },
      ],
      toolCalls: [
        {
          id: 'tool-1',
          toolCallId: 'tool-1',
          name: 'web_search',
          status: 'completed',
        },
      ],
      metadata: {
        agentActivity: {
          schemaVersion: 1,
          sessionId: 'session-1',
          turnId: 'turn-1',
          lastSequence: 2,
          status: 'completed',
          startedAtMs: 1_000,
          updatedAtMs: 2_000,
          completedAtMs: 2_000,
          entries: [
            {
              kind: 'progress',
              id: 'progress:research',
              progressId: 'research',
              summary: 'Searched official sources',
              status: 'completed',
              startedAtMs: 1_100,
              completedAtMs: 1_900,
            },
          ],
        },
      },
    } as ChatMessage;

    const view = render(<MessageBubble message={message} />);

    expect(view.getByText('Canonical activity: completed')).toBeTruthy();
    expect(view.queryByText('Legacy status step')).toBeNull();
    expect(view.queryByText('Legacy tool timeline')).toBeNull();
    expect(view.getByText('Verified answer.')).toBeTruthy();
    expect(view.getByText('Legacy thinking')).toBeTruthy();
    expect(view.getAllByText('Legacy thinking')).toHaveLength(1);
    expect(
      within(view.getByTestId('canonical-activity')).getByText('Legacy thinking'),
    ).toBeTruthy();
  });

  it('keeps the reasoning as the one line when the activity has nothing to show', () => {
    const message: ChatMessage = {
      id: 'm-cloud-empty-activity',
      role: 'assistant',
      content: 'Short answer.',
      createdAt: new Date().toISOString(),
      model: SYNTHETIC_CLOUD_MODEL_ID,
      reasoning: 'brief scratchpad',
      metadata: {
        agentActivity: {
          schemaVersion: 1,
          sessionId: 'session-1',
          turnId: 'turn-1',
          lastSequence: 1,
          status: 'completed',
          startedAtMs: 1_000,
          updatedAtMs: 2_000,
          completedAtMs: 2_000,
          entries: [],
        },
      },
    } as ChatMessage;

    const view = render(<MessageBubble message={message} />);

    expect(view.getAllByText('Legacy thinking')).toHaveLength(1);
    expect(
      within(view.getByTestId('canonical-activity')).queryByText('Legacy thinking'),
    ).toBeNull();
  });

  it('opens structured search details from the VoiceOver message action', () => {
    const message: ChatMessage = {
      id: 'm-search-a11y',
      role: 'assistant',
      content: 'Here is the current result.',
      createdAt: new Date().toISOString(),
      model: SYNTHETIC_CLOUD_MODEL_ID,
      toolCalls: [
        {
          id: 'search-1',
          name: 'web_search',
          status: 'completed',
          output: '{"type":"web_search_tool_result","content":[{"url":"https://example.test"}]}',
          searchResults: [
            {
              title: 'Official announcement',
              url: 'https://example.test/announcement',
              snippet: 'Verified source',
            },
          ],
        },
      ],
    };

    const view = render(<MessageBubble message={message} />);
    const bubble = view.getByLabelText('More message actions for AGI');

    fireEvent(bubble, 'accessibilityAction', {
      nativeEvent: { actionName: 'tool-search-1' },
    });

    expect(view.getByText('Structured tool details')).toBeTruthy();
    expect(view.getByText('Official announcement')).toBeTruthy();
    expect(view.queryByText(/web_search_tool_result/)).toBeNull();
  });

  it('omits the thinking chip entirely when the turn produced no reasoning', () => {
    const message: ChatMessage = {
      id: 'm-no-reasoning',
      role: 'assistant',
      content: 'Direct answer.',
      createdAt: new Date().toISOString(),
      model: SYNTHETIC_CLOUD_MODEL_ID,
    };

    const view = render(<MessageBubble message={message} />);

    expect(view.queryByText('Legacy thinking')).toBeNull();
    expect(view.getByText('Direct answer.')).toBeTruthy();
  });

  it('rejects malformed synced activity metadata and preserves the legacy safe fallback', () => {
    const message = {
      id: 'm-cloud-malformed',
      role: 'assistant',
      content: 'Fallback answer.',
      createdAt: new Date().toISOString(),
      reasoning: 'Safe summarized thinking',
      metadata: {
        agentActivity: {
          schemaVersion: 1,
          sessionId: 'session-1',
          turnId: 'turn-1',
          lastSequence: 2,
          status: 'completed',
          startedAtMs: 1_000,
          updatedAtMs: 2_000,
          entries: [
            {
              kind: 'context',
              id: 'context:1',
              summary: 'Compacted context',
              beforeTokens: 'not-a-number',
              emittedAtMs: 1_500,
            },
          ],
        },
      },
    } as unknown as ChatMessage;

    const view = render(<MessageBubble message={message} />);

    expect(view.queryByText(/Canonical activity/)).toBeNull();
    expect(view.getByText('Legacy thinking')).toBeTruthy();
    expect(view.getByText('Fallback answer.')).toBeTruthy();
  });

  it('renders a rich message-owned generated file when the artifact store is empty', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    const message: ChatMessage = {
      id: 'm-generated-file',
      role: 'assistant',
      content: 'Your report is ready.',
      createdAt: '2026-08-13T00:00:00.000Z',
      artifacts: [
        {
          id: 'generated-report',
          type: 'document',
          title: 'Quarterly report',
          content: '',
          generatedFile: {
            id: 'generated-report',
            computeSessionId: '',
            ownerUserId: '',
            sourceSurface: 'web',
            privacyMode: 'managed',
            providerMode: 'ManagedGateway',
            kind: 'pdf',
            fileName: 'quarterly-report.pdf',
            mimeType: 'application/pdf',
            uri: 'https://media.example/quarterly-report.pdf',
            byteCount: 4096,
            checksumSha256: 'f'.repeat(64),
            previewDerivatives: [],
            createdAt: '2026-08-13T00:00:00.000Z',
          },
        },
      ],
    };

    const view = render(<MessageBubble message={message} />);

    expect(view.getByTestId('inline-artifact-generated-report').props.children).toBe(
      'Quarterly report|document|quarterly-report.pdf|',
    );
  });

  it('lets the rich message artifact replace a duplicate store row and omits wrong-scope rows', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useArtifactStore.setState({
      artifacts: [
        {
          id: 'same-id',
          messageId: 'm-merge',
          title: 'Store fallback',
          kind: 'document',
          content: 'plain store content',
          ageLabel: 'Now',
          sourceLabel: 'AGI',
          accentColor: '#000000',
          previewLines: [],
          provenance: { scope: 'cloud', ownerId: 'user-fixture' },
        },
        {
          id: 'wrong-scope',
          messageId: 'm-merge',
          title: 'Local private artifact',
          kind: 'document',
          content: 'must stay local',
          ageLabel: 'Now',
          sourceLabel: 'AGI',
          accentColor: '#000000',
          previewLines: [],
          provenance: { scope: 'local' },
        },
      ],
    });
    const message: ChatMessage = {
      id: 'm-merge',
      role: 'assistant',
      content: 'Finished.',
      createdAt: '2026-08-13T00:00:00.000Z',
      artifacts: [
        {
          id: 'same-id',
          type: 'document',
          title: 'Rich generated file',
          content: '',
          generatedFile: {
            id: 'same-id',
            computeSessionId: '',
            ownerUserId: '',
            sourceSurface: 'web',
            privacyMode: 'managed',
            providerMode: 'ManagedGateway',
            kind: 'docx',
            fileName: 'rich-result.docx',
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            uri: 'https://media.example/rich-result.docx',
            byteCount: 1024,
            checksumSha256: 'a'.repeat(64),
            previewDerivatives: [],
            createdAt: '2026-08-13T00:00:00.000Z',
          },
        },
      ],
    };

    const view = render(<MessageBubble message={message} />);

    expect(view.getByTestId('inline-artifact-same-id').props.children).toBe(
      'Rich generated file|document|rich-result.docx|',
    );
    expect(view.queryByTestId('inline-artifact-wrong-scope')).toBeNull();
    expect(view.queryByText('Store fallback')).toBeNull();
  });

  it('drops the derived fenced-data card when a durable file of the same format is persisted', () => {
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useArtifactStore.setState({
      artifacts: [
        {
          id: 'derived-csv',
          messageId: 'm-csv',
          title: 'Untitled data',
          kind: 'code',
          language: 'csv',
          content: 'region,total\nAPAC,120',
          ageLabel: 'Now',
          sourceLabel: 'AGI',
          accentColor: '#000000',
          previewLines: [],
          provenance: { scope: 'cloud', ownerId: 'user-fixture' },
        },
      ],
    });
    const message = {
      id: 'm-csv',
      role: 'assistant',
      content: 'Here is the export.',
      createdAt: '2026-08-13T00:00:00.000Z',
      metadata: {
        generatedFiles: [
          {
            id: 'file-csv-1',
            fileName: 'sales-summary.csv',
            mimeType: 'text/csv',
            uri: 'https://media.example/sales-summary.csv',
            byteCount: 512,
            kind: 'csv',
            surface: 'file',
            previewable: false,
          },
        ],
      },
    } as unknown as ChatMessage;

    const view = render(<MessageBubble message={message} />);

    expect(view.queryByTestId('inline-artifact-derived-csv')).toBeNull();
    expect(view.getByTestId('inline-artifact-file-csv-1').props.children).toBe(
      'sales-summary.csv|document|sales-summary.csv|',
    );
  });
});
