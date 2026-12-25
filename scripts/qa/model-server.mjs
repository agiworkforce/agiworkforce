#!/usr/bin/env node
/**
 * The test model: answers every app the same way each time, on this machine, at
 * no cost. It listens on the address LM Studio uses, so the CLI, AGI Desktop and
 * AGI Code find it as a Local model by themselves; the web app's Cloud mode
 * reaches it through the provider addresses that `--print-env` prints.
 *
 *   node scripts/qa/model-server.mjs               listen on 127.0.0.1:1234
 *   node scripts/qa/model-server.mjs --port 4010   another port
 *   node scripts/qa/model-server.mjs --print-env   lines for apps/web/.env.local
 *   node scripts/qa/model-server.mjs --cues        what to type for which answer
 *
 * It prints one line for each request, which is how a tester sees that a double
 * click sent one message and not two. It is a test tool: nothing in the product
 * starts it or points at it.
 */
import http from 'node:http';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { deflateSync } from 'node:zlib';

import { CUES, replyTo } from './lib/model-replies.mjs';
import { chatCompletions, gemini, messages } from './lib/model-wire.mjs';

export const TEST_MODEL = 'agi-test-model';
const DEFAULT_PORT = 1234;
const WORD_MS = 20;
const TEST_KEY = 'qa-test-key';

// Support mail goes to a real mailbox unless told otherwise, so a test server has no way to send.
const NO_MAIL = ['RESEND_API_KEY', 'AGI_ALLOW_NON_PRODUCTION_EMAIL', 'BILLING_ALERT_EMAIL'];

/**
 * Providers whose address the web server takes from its settings. DeepSeek,
 * Moonshot and Zhipu are left out on purpose: they also have a route with a fixed
 * public address, which would carry the test key off this machine.
 */
export function webEnvironment(port = DEFAULT_PORT) {
  const base = `http://127.0.0.1:${port}`;
  return [
    ['OPENAI', `${base}/v1`],
    ['ANTHROPIC', base],
    ['GOOGLE', base],
    ['OPENROUTER', `${base}/v1`],
    ['XAI', `${base}/v1`],
    ['QWEN_US', `${base}/v1`],
    ['GROQ', `${base}/v1`],
  ]
    .flatMap(([name, address]) => [`${name}_API_KEY=${TEST_KEY}`, `${name}_BASE_URL=${address}`])
    .concat(NO_MAIL.map((name) => `${name}=`));
}

function crc32(buffer) {
  let crc = ~0;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

/** A square of one colour with a darker frame, so a picture on screen can be told from a broken one. */
export function testPicture(size = 256) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const frame = Math.min(x, y, size - 1 - x, size - 1 - y) < size / 16;
      rows.set(frame ? [20, 60, 160] : [90, 160, 240], y * (size * 3 + 1) + 1 + x * 3);
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** One second of a quiet tone. */
function testSound() {
  const rate = 8000;
  const samples = Buffer.alloc(rate * 2);
  for (let i = 0; i < rate; i += 1)
    samples.writeInt16LE(Math.round(Math.sin((i * 440 * 2 * Math.PI) / rate) * 4000), i * 2);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + samples.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(samples.length, 40);
  return Buffer.concat([header, samples]);
}

function json(res, body, status = 200, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function speak(res, wire, reply, { id, model }, wordMs) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  res.flushHeaders();
  const gone = new Promise((resolve) => res.on('close', resolve));
  const out = wire.stream(res, { id, model });
  if (reply.delayMs) await Promise.race([pause(reply.delayMs), gone]);
  if (res.destroyed) return 'left';
  out.start(reply);
  if (reply.thinking) out.thinking(reply.thinking);
  for (const word of reply.text.match(/\s*\S+/g) ?? []) {
    if (res.destroyed) return 'left';
    out.word(word);
    await pause(reply.wordMs ?? wordMs);
  }
  if (reply.stall) {
    await gone;
    return 'left';
  }
  if (reply.cut) {
    res.destroy();
    return 'cut on purpose';
  }
  if (res.destroyed) return 'left';
  out.end(reply);
  res.end();
  return 'done';
}

function wireFor(pathname) {
  if (pathname.endsWith('/chat/completions')) return chatCompletions;
  if (pathname.endsWith('/messages')) return messages;
  if (/:(stream)?generateContent$/i.test(pathname)) return gemini;
  return null;
}

/** @param {{ log?: (line: string) => void, wordMs?: number }} [options] */
export function createModelServer({ log = () => {}, wordMs = WORD_MS } = {}) {
  let count = 0;
  return http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);

    if (req.method === 'GET') {
      if (pathname === '/api/v0/models') {
        json(res, {
          data: [
            {
              id: TEST_MODEL,
              object: 'model',
              type: 'llm',
              state: 'loaded',
              max_context_length: 131072,
            },
          ],
        });
      } else if (pathname.endsWith('/models')) {
        json(res, {
          object: 'list',
          data: [{ id: TEST_MODEL, object: 'model', owned_by: 'agi-qa' }],
          models: [],
        });
      } else {
        json(
          res,
          { name: TEST_MODEL, cues: Object.keys(CUES).map((cue) => `QA ${cue}`) },
          pathname === '/' ? 200 : 404,
        );
      }
      return;
    }
    if (/\/images\/(generations|edits)$/.test(pathname)) {
      log('picture');
      json(res, {
        created: 0,
        data: [{ b64_json: testPicture().toString('base64') }],
        usage: { input_tokens: 10, output_tokens: 100, total_tokens: 110 },
      });
      return;
    }
    if (pathname.endsWith('/audio/transcriptions')) {
      log('speech to text');
      json(res, { text: 'What is five plus six?' });
      return;
    }
    if (pathname.endsWith('/audio/speech')) {
      log('text to speech');
      res.writeHead(200, { 'content-type': 'audio/wav' });
      res.end(testSound());
      return;
    }

    let body;
    try {
      body = JSON.parse(raw.toString('utf8') || '{}');
    } catch {
      json(res, { error: { message: 'The request body is not JSON.' } }, 400);
      return;
    }
    if (pathname.endsWith('/embeddings')) {
      log('embedding');
      const inputs = [body.input].flat();
      const size = body.dimensions ?? 1536;
      json(res, {
        object: 'list',
        model: body.model,
        data: inputs.map((_, index) => ({
          object: 'embedding',
          index,
          embedding: Array.from({ length: size }, (_unused, at) => (at === 0 ? 1 : 0)),
        })),
        usage: { prompt_tokens: 1, total_tokens: 1 },
      });
      return;
    }
    const wire = wireFor(pathname);
    if (!wire) {
      log(`not known: ${req.method} ${pathname}`);
      json(res, { error: { message: `The test model does not answer ${pathname}.` } }, 404);
      return;
    }
    const request = wire.read(body);
    const reply = replyTo(request);
    count += 1;
    const number = count;
    const model = body.model ?? TEST_MODEL;
    log(`${number}. ${reply.kind} (${model}, ${request.tools.length} tools)`);
    if (reply.status) {
      json(
        res,
        wire.error(reply),
        reply.status,
        reply.retryAfter ? { 'retry-after': String(reply.retryAfter) } : {},
      );
      return;
    }
    const facts = { id: `qa${number}`, model };
    const streams = body.stream === true || /:streamGenerateContent$/i.test(pathname);
    if (!streams) {
      if (reply.delayMs) await pause(reply.delayMs);
      json(res, wire.whole(reply, facts));
      return;
    }
    const end = await speak(res, wire, reply, facts, wordMs);
    if (end !== 'done') log(`${number}. ${end === 'left' ? 'the app stopped listening' : end}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      port: { type: 'string' },
      'print-env': { type: 'boolean' },
      cues: { type: 'boolean' },
    },
  });
  const port = Number(values.port ?? DEFAULT_PORT);
  if (values['print-env']) {
    console.log(webEnvironment(port).join('\n'));
  } else if (values.cues) {
    for (const [name, cue] of Object.entries(CUES))
      console.log(`QA ${name.padEnd(9)} ${cue.shows}`);
  } else {
    const server = createModelServer({
      log: (line) => console.log(`${new Date().toTimeString().slice(0, 8)}  ${line}`),
    });
    server.on('error', (error) => {
      const taken = error.code === 'EADDRINUSE';
      console.error(
        taken
          ? `Port ${port} is in use. Quit LM Studio, or choose another with --port.`
          : error.message,
      );
      process.exit(1);
    });
    server.listen(port, '127.0.0.1', () =>
      console.log(`Test model ready on http://127.0.0.1:${port}. Stop it with Control C.`),
    );
  }
}
