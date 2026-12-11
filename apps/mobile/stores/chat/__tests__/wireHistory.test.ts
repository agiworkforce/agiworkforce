import type { ChatMessage } from '@/types/chat';
import { withReplayedEffortDeclared } from '@/services/streaming';
import { wireHistory } from '../wireHistory';

function message(partial: Partial<ChatMessage> & Pick<ChatMessage, 'id' | 'role' | 'content'>) {
  return { conversationId: 'c1', createdAt: '2026-11-30T10:00:00.000Z', ...partial } as ChatMessage;
}

describe('the history mobile resends', () => {
  it("carries each reply's applied effort, as web does", () => {
    const history = wireHistory(
      [
        message({ id: 'u1', role: 'user', content: 'quick question' }),
        message({
          id: 'a1',
          role: 'assistant',
          content: 'quick answer',
          metadata: { appliedEffort: 'low', requestedEffort: 'high' },
        }),
        message({
          id: 'u2',
          role: 'user',
          content: 'now think hard',
          metadata: { appliedEffort: 'high' },
        }),
      ],
      'cloud',
    );

    expect(history).toEqual([
      { role: 'user', content: 'quick question' },
      { role: 'assistant', content: 'quick answer', effort: 'low' },
      { role: 'user', content: 'now think hard' },
    ]);
  });

  it('sends no effort for a reply that recorded none or an unknown one', () => {
    const history = wireHistory(
      [
        message({ id: 'a1', role: 'assistant', content: 'old reply' }),
        message({
          id: 'a2',
          role: 'assistant',
          content: 'odd',
          metadata: { appliedEffort: 'turbo' },
        }),
      ],
      'cloud',
    );

    expect(history.map((entry) => 'effort' in entry)).toEqual([false, false]);
  });

  it('tells the managed chat route it resends reply effort, and no other endpoint', () => {
    expect(withReplayedEffortDeclared({ model: 'm' }, '/api/llm/v1/chat/completions')).toEqual({
      model: 'm',
      replays_reply_effort: true,
    });
    expect(withReplayedEffortDeclared({ model: 'm' }, '/api/other')).toEqual({ model: 'm' });
  });
});

describe('the history mobile resends after a provider refused a picture', () => {
  const picture = {
    url: 'https://files.example.test/drawing.png',
    mimeType: 'image/png',
    fileName: 'drawing.png',
    assetId: '6f1c2d3e-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
  };
  const notes = {
    url: 'https://files.example.test/notes.pdf',
    mimeType: 'application/pdf',
    fileName: 'notes.pdf',
    assetId: '1b2c3d4e-5f6a-4b7c-9d8e-0f1a2b3c4d5e',
  };
  const refused = {
    streamError: { message: 'x', code: 'provider_refused_image' },
  };

  function sentAssetIds(history: ReturnType<typeof wireHistory>): string[] {
    return history.flatMap((entry) =>
      Array.isArray(entry.content)
        ? entry.content.flatMap((part) => (part.file ? [part.file.asset_id] : []))
        : [],
    );
  }

  it('stops sending an earlier picture once a later turn without one was refused', () => {
    const history = wireHistory(
      [
        message({ id: 'u1', role: 'user', content: 'What is this?', attachments: [picture] }),
        message({ id: 'a1', role: 'assistant', content: 'A red square.' }),
        message({ id: 'u2', role: 'user', content: 'Summarise these.', attachments: [notes] }),
        message({ id: 'a2', role: 'assistant', content: '', metadata: refused }),
        message({ id: 'u3', role: 'user', content: 'Go on with the notes.' }),
      ],
      'cloud',
    );

    expect(sentAssetIds(history)).toEqual([notes.assetId]);
    expect(history[0]?.content).toEqual(expect.stringContaining('"drawing.png"'));
  });

  const second = { ...picture, fileName: 'second.png', assetId: 'second-asset' };

  function laterRefusal(
    answeredBy: Partial<ChatMessage>,
    refusedBy: Partial<ChatMessage>,
    attachments: ChatMessage['attachments'],
  ): ChatMessage[] {
    return [
      message({ id: 'u1', role: 'user', content: 'What is this?', attachments: [picture] }),
      message({ id: 'a1', role: 'assistant', content: 'A red square.', ...answeredBy }),
      message({ id: 'u2', role: 'user', content: 'And this?', attachments }),
      message({
        id: 'a2',
        role: 'assistant',
        content: '',
        ...refusedBy,
        metadata: { ...refusedBy.metadata, ...refused },
      }),
      message({ id: 'u3', role: 'user', content: 'Reply OK.' }),
    ];
  }

  it('leaves out every picture the refused request carried when another model refused them', () => {
    const history = wireHistory(
      laterRefusal({ model: 'fixture-vision-model' }, { model: 'fixture-other-model' }, [second]),
      'cloud',
    );

    expect(sentAssetIds(history)).toEqual([]);
  });

  it.each([
    ['the phone saved', { model: 'fixture-vision-model' }],
    [
      'the server saved',
      { metadata: { servedModel: 'fixture-vision-model', provider: 'fixture' } },
    ],
  ] as Array<[string, Partial<ChatMessage>]>)(
    'keeps a picture the refusing model already answered about, as %s it',
    (_who, route) => {
      const history = wireHistory(laterRefusal(route, route, [second]), 'cloud');

      expect(sentAssetIds(history)).toEqual([picture.assetId]);
      expect(history[2]?.content).toEqual(expect.stringContaining('"second.png"'));
    },
  );

  it('leaves out the scanned PDF, not a picture the same model already read', () => {
    const route = { model: 'fixture-vision-model' };
    const history = wireHistory(laterRefusal(route, route, [notes]), 'cloud');

    expect(sentAssetIds(history)).toEqual([picture.assetId]);
    expect(history[2]?.content).toEqual(expect.stringContaining('"notes.pdf"'));
  });

  it('leaves out the PDF when the refused request carried no picture at all', () => {
    const history = wireHistory(
      [
        message({ id: 'u1', role: 'user', content: 'Summarise these.', attachments: [notes] }),
        message({ id: 'a1', role: 'assistant', content: '', metadata: refused }),
        message({ id: 'u2', role: 'user', content: 'Go on.' }),
      ],
      'cloud',
    );

    expect(sentAssetIds(history)).toEqual([]);
    expect(history[0]?.content).toEqual(expect.stringContaining('"notes.pdf"'));
  });

  it('never counts Auto as the model that read a picture', () => {
    const route = { model: 'auto' };
    const history = wireHistory(laterRefusal(route, route, [notes]), 'cloud');

    expect(sentAssetIds(history)).toEqual([notes.assetId]);
  });

  it('keeps every picture when the reply had run a tool before the refusal', () => {
    const history = wireHistory(
      [
        message({ id: 'u1', role: 'user', content: 'What is this?', attachments: [picture] }),
        message({
          id: 'a1',
          role: 'assistant',
          content: '',
          metadata: refused,
          toolCalls: [
            { id: 'call-1', name: 'computer', status: 'succeeded' },
          ] as ChatMessage['toolCalls'],
        }),
        message({ id: 'u2', role: 'user', content: 'Reply OK.' }),
      ],
      'cloud',
    );

    expect(sentAssetIds(history)).toEqual([picture.assetId]);
  });

  it('keeps every picture when the server saved a reply that had run a tool', () => {
    const history = wireHistory(
      [
        message({ id: 'u1', role: 'user', content: 'What is this?', attachments: [picture] }),
        message({
          id: 'a1',
          role: 'assistant',
          content: '',
          metadata: { ...refused, toolInvocations: { observed: true } },
        }),
        message({ id: 'u2', role: 'user', content: 'Reply OK.' }),
      ],
      'cloud',
    );

    expect(sentAssetIds(history)).toEqual([picture.assetId]);
  });

  it('keeps every picture when the refusal came after the reply had called a tool', () => {
    const history = wireHistory(
      [
        message({ id: 'u1', role: 'user', content: 'What is this?', attachments: [picture] }),
        message({
          id: 'a1',
          role: 'assistant',
          content: '',
          metadata: { ...refused, tools: [{ name: 'computer', status: 'completed' }] },
        }),
        message({ id: 'u2', role: 'user', content: 'Reply OK.' }),
      ],
      'cloud',
    );

    expect(sentAssetIds(history)).toEqual([picture.assetId]);
  });

  it('still sends the files when the turn failed for another reason', () => {
    const history = wireHistory(
      [
        message({ id: 'u1', role: 'user', content: 'What is this?', attachments: [picture] }),
        message({
          id: 'a1',
          role: 'assistant',
          content: '',
          metadata: { streamError: { message: 'x', code: 'provider_overloaded' } },
        }),
        message({ id: 'u2', role: 'user', content: 'Reply OK.' }),
      ],
      'cloud',
    );

    expect(sentAssetIds(history)).toEqual([picture.assetId]);
  });
});
