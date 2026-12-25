// The three ways a model is spoken to here: OpenAI Chat Completions (local
// models, OpenRouter, and OpenAI itself at any address but its own), Anthropic
// Messages and Gemini. Each reads a request into one shape and writes one reply.

const texts = (content) =>
  typeof content === 'string'
    ? content
    : (content ?? [])
        .map((part) => part.text ?? (typeof part.content === 'string' ? part.content : ''))
        .join('\n');

function describe(parts) {
  const pictures = parts.filter(
    (part) => /image/.test(part.type ?? '') || part.inlineData?.mimeType?.startsWith('image/'),
  ).length;
  const files = parts.filter(
    (part) =>
      /file|document/.test(part.type ?? '') ||
      (part.inlineData && !part.inlineData.mimeType?.startsWith('image/')),
  ).length;
  const characters = parts.map((part) => part.text ?? '').join('').length;
  return `I received ${pictures} pictures, ${files} files and ${characters} characters.`;
}

const asParts = (content) =>
  typeof content === 'string' ? [{ type: 'text', text: content }] : (content ?? []);

function readRoles(messages, { isToolResult, toolCalls, content = (message) => message.content }) {
  let last = -1;
  messages.forEach((message, index) => {
    if (message.role === 'user' && !isToolResult(message)) last = index;
  });
  return {
    ask: last >= 0 ? texts(content(messages[last])) : '',
    earlier: messages
      .slice(0, Math.max(last, 0))
      .filter((message) => message.role === 'user' && !isToolResult(message))
      .map((message) => texts(content(message)))
      .join('\n'),
    received: describe(last >= 0 ? asParts(content(messages[last])) : []),
    called: messages
      .slice(last + 1)
      .flatMap(toolCalls)
      .filter(Boolean),
  };
}

const sse = (res, data, event) =>
  res.write(`${event ? `event: ${event}\n` : ''}data: ${JSON.stringify(data)}\n\n`);
const usage = { input: 1200, output: 80 };

export const chatCompletions = {
  read(body) {
    const messages = body.messages ?? [];
    return {
      ...readRoles(messages, {
        isToolResult: (message) => message.role === 'tool',
        toolCalls: (message) => (message.tool_calls ?? []).map((call) => call.function?.name),
      }),
      system: messages
        .filter((message) => /system|developer/.test(message.role))
        .map((message) => texts(message.content))
        .join('\n'),
      tools: (body.tools ?? []).map((tool) => tool.function?.name).filter(Boolean),
      wantsJson: /json/.test(body.response_format?.type ?? ''),
    };
  },
  error: (reply) => ({
    error: {
      message: reply.message,
      type: reply.status === 429 ? 'rate_limit_error' : 'server_error',
      code: String(reply.status),
    },
  }),
  whole(reply, { id, model }) {
    const message = { role: 'assistant', content: reply.text };
    if (reply.tool)
      message.tool_calls = [
        {
          id: `call_${id}`,
          type: 'function',
          function: { name: reply.tool.name, arguments: JSON.stringify(reply.tool.input) },
        },
      ];
    return {
      id,
      object: 'chat.completion',
      model,
      choices: [{ index: 0, message, finish_reason: reply.tool ? 'tool_calls' : 'stop' }],
      usage: {
        prompt_tokens: usage.input,
        completion_tokens: usage.output,
        total_tokens: usage.input + usage.output,
      },
    };
  },
  stream(res, { id, model }) {
    const send = (delta, finish = null, extra = {}) =>
      sse(res, {
        id,
        object: 'chat.completion.chunk',
        created: 0,
        model,
        choices: [{ index: 0, delta, finish_reason: finish }],
        ...extra,
      });
    return {
      start: () => send({ role: 'assistant', content: '' }),
      thinking: (text) => send({ reasoning_content: text }),
      word: (text) => send({ content: text }),
      end(reply) {
        if (reply.tool) {
          send({
            tool_calls: [
              {
                index: 0,
                id: `call_${id}`,
                type: 'function',
                function: { name: reply.tool.name, arguments: JSON.stringify(reply.tool.input) },
              },
            ],
          });
        }
        send({}, reply.tool ? 'tool_calls' : 'stop', {
          usage: {
            prompt_tokens: usage.input,
            completion_tokens: usage.output,
            total_tokens: usage.input + usage.output,
          },
        });
        res.write('data: [DONE]\n\n');
      },
    };
  },
};

export const messages = {
  read(body) {
    const isToolResult = (message) =>
      Array.isArray(message.content) && message.content.some((part) => part.type === 'tool_result');
    return {
      ...readRoles(body.messages ?? [], {
        isToolResult,
        toolCalls: (message) =>
          asParts(message.content)
            .filter((part) => part.type === 'tool_use')
            .map((part) => part.name),
      }),
      system: texts(body.system),
      tools: (body.tools ?? []).map((tool) => tool.name),
      wantsJson: Boolean(body.output_config?.format ?? body.output_format),
    };
  },
  error: (reply) => ({
    type: 'error',
    error: {
      type: reply.status === 429 ? 'rate_limit_error' : 'api_error',
      message: reply.message,
    },
  }),
  whole(reply, { id, model }) {
    const content = [{ type: 'text', text: reply.text }];
    if (reply.tool)
      content.push({
        type: 'tool_use',
        id: `toolu_${id}`,
        name: reply.tool.name,
        input: reply.tool.input,
      });
    return {
      id: `msg_${id}`,
      type: 'message',
      role: 'assistant',
      model,
      content,
      stop_reason: reply.tool ? 'tool_use' : 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: usage.input, output_tokens: usage.output },
    };
  },
  stream(res, { id, model }) {
    const send = (type, data) => sse(res, { type, ...data }, type);
    let index = 0;
    let open = false;
    const openText = () => {
      if (open) return;
      open = true;
      send('content_block_start', { index, content_block: { type: 'text', text: '' } });
    };
    return {
      start: () =>
        send('message_start', {
          message: {
            id: `msg_${id}`,
            type: 'message',
            role: 'assistant',
            model,
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { input_tokens: usage.input, output_tokens: 0 },
          },
        }),
      thinking(text) {
        send('content_block_start', {
          index,
          content_block: { type: 'thinking', thinking: '', signature: '' },
        });
        send('content_block_delta', { index, delta: { type: 'thinking_delta', thinking: text } });
        send('content_block_delta', {
          index,
          delta: { type: 'signature_delta', signature: 'dGVzdA==' },
        });
        send('content_block_stop', { index });
        index += 1;
      },
      word(text) {
        openText();
        send('content_block_delta', { index, delta: { type: 'text_delta', text } });
      },
      end(reply) {
        openText();
        send('content_block_stop', { index });
        if (reply.tool) {
          index += 1;
          send('content_block_start', {
            index,
            content_block: {
              type: 'tool_use',
              id: `toolu_${id}`,
              name: reply.tool.name,
              input: {},
            },
          });
          send('content_block_delta', {
            index,
            delta: { type: 'input_json_delta', partial_json: JSON.stringify(reply.tool.input) },
          });
          send('content_block_stop', { index });
        }
        send('message_delta', {
          delta: { stop_reason: reply.tool ? 'tool_use' : 'end_turn', stop_sequence: null },
          usage: { output_tokens: usage.output },
        });
        send('message_stop', {});
      },
    };
  },
};

/** Which sentence of the answer each source stands behind, as Gemini reports a web search. */
function grounding({ text, sources }) {
  return {
    webSearchQueries: ['QA search'],
    groundingChunks: sources.map(({ url, title }) => ({ web: { uri: url, title } })),
    groundingSupports: sources.map(({ sentence }, index) => {
      const startIndex = text.indexOf(sentence);
      return {
        segment: { startIndex, endIndex: startIndex + sentence.length, text: sentence },
        groundingChunkIndices: [index],
      };
    }),
  };
}

export const gemini = {
  read(body) {
    const contents = body.contents ?? [];
    return {
      ...readRoles(contents, {
        isToolResult: (item) => (item.parts ?? []).some((part) => part.functionResponse),
        toolCalls: (item) => (item.parts ?? []).map((part) => part.functionCall?.name),
        content: (item) => item.parts,
      }),
      system: texts(body.systemInstruction?.parts ?? body.system_instruction?.parts),
      tools: (body.tools ?? []).flatMap((tool) =>
        (tool.functionDeclarations ?? []).map((declaration) => declaration.name),
      ),
      wantsJson: /json/.test(body.generationConfig?.responseMimeType ?? ''),
    };
  },
  error: (reply) => ({
    error: {
      code: reply.status,
      message: reply.message,
      status: reply.status === 429 ? 'RESOURCE_EXHAUSTED' : 'INTERNAL',
    },
  }),
  whole(reply) {
    const parts = [{ text: reply.text }];
    if (reply.tool) parts.push({ functionCall: { name: reply.tool.name, args: reply.tool.input } });
    return {
      candidates: [
        {
          index: 0,
          content: { role: 'model', parts },
          finishReason: 'STOP',
          ...(reply.sources ? { groundingMetadata: grounding(reply) } : {}),
        },
      ],
      usageMetadata: {
        promptTokenCount: usage.input,
        candidatesTokenCount: usage.output,
        totalTokenCount: usage.input + usage.output,
      },
    };
  },
  stream(res) {
    const send = (parts, extra = {}) =>
      sse(res, { candidates: [{ index: 0, content: { role: 'model', parts }, ...extra }] });
    return {
      start() {},
      thinking: (text) => send([{ text, thought: true }]),
      word: (text) => send([{ text }]),
      end(reply) {
        const last = gemini.whole(reply);
        last.candidates[0].content.parts = reply.tool
          ? last.candidates[0].content.parts.slice(1)
          : [];
        sse(res, last);
      },
    };
  },
};
