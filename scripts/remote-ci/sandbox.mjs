// E2B side of the remote CI runner: the capacity gate that keeps product
// sandboxes first, sandbox lifecycle with guaranteed kill, the usage ledger and
// the step executor. The key lives only in this process: it is passed to the
// SDK as `apiKey` and never into an environment, command, file or log.
import fs from 'node:fs';
import path from 'node:path';
import { Sandbox } from 'e2b';
import { PURPOSE, SANDBOX_CPUS, SANDBOX_MEMORY_MB, TEMPLATE_NAME, cacheRoot } from './config.mjs';
import { assertNoKey } from './lanes.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function usageFile() {
  return path.join(cacheRoot(), 'usage.jsonl');
}

export function monthUsage(file = usageFile(), now = new Date()) {
  const month = now.toISOString().slice(0, 7);
  let vcpuSeconds = 0;
  let gibSeconds = 0;
  if (!fs.existsSync(file)) return { month, vcpuSeconds, gibSeconds };
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      if (String(entry.at ?? '').slice(0, 7) !== month) continue;
      vcpuSeconds += Number(entry.vcpuSeconds) || 0;
      gibSeconds += Number(entry.gibSeconds) || 0;
    } catch {
      // A torn line from an interrupted write is skipped, not fatal.
    }
  }
  return { month, vcpuSeconds, gibSeconds };
}

function recordUsage(entry) {
  fs.mkdirSync(cacheRoot(), { recursive: true });
  fs.appendFileSync(usageFile(), `${JSON.stringify(entry)}\n`);
}

export async function countRunning(apiKey) {
  const paginator = Sandbox.list({ apiKey, query: { state: ['running'] } });
  let count = 0;
  while (paginator.hasNext) count += (await paginator.nextItems()).length;
  return count;
}

export async function listOwn(apiKey) {
  const paginator = Sandbox.list({
    apiKey,
    query: { metadata: { purpose: PURPOSE }, state: ['running', 'paused'] },
  });
  const found = [];
  while (paginator.hasNext) found.push(...(await paginator.nextItems()));
  return found.filter((info) => info.metadata?.purpose === PURPOSE);
}

/**
 * Creates sandboxes one at a time: at most one per second, never more than
 * `max` of ours at once, and only while the team's running count leaves
 * `reserve` slots of `teamLimit` free for product sandboxes.
 */
export class SandboxPool {
  constructor({ apiKey, limits, runId, commit, onWait = () => {} }) {
    this.apiKey = apiKey;
    this.limits = limits;
    this.runId = runId;
    this.commit = commit;
    this.onWait = onWait;
    this.lastWait = new Map();
    this.active = new Map();
    this.queue = Promise.resolve();
    this.lastCreate = 0;
    this.closed = false;
  }

  create(lane, timeoutMs) {
    const attempt = this.queue.then(() => this.#createNow(lane, timeoutMs));
    this.queue = attempt.catch(() => {});
    return attempt;
  }

  async #createNow(lane, timeoutMs) {
    const ceiling = this.limits.teamLimit - this.limits.reserve;
    let waitedFor = '';
    for (;;) {
      if (this.closed) throw new Error('runner is shutting down');
      if (this.active.size < this.limits.max) {
        const running = await countRunning(this.apiKey);
        if (running < ceiling) break;
        waitedFor = `team has ${running} running sandboxes, keeping ${this.limits.reserve} of ${this.limits.teamLimit} for the product`;
      } else {
        waitedFor = `${this.active.size} of AGI_REMOTE_MAX=${this.limits.max} runner sandboxes busy`;
      }
      if (waitedFor !== this.lastWait.get(lane)) this.onWait(lane, waitedFor);
      this.lastWait.set(lane, waitedFor);
      await sleep(10_000);
    }
    const since = Date.now() - this.lastCreate;
    if (since < 1000) await sleep(1000 - since);
    this.lastCreate = Date.now();
    const metadata = {
      purpose: PURPOSE,
      commit: this.commit,
      lane: lane.slice(0, 200),
      run: this.runId,
    };
    assertNoKey({ metadata }, this.apiKey);
    const sandbox = await Sandbox.create(TEMPLATE_NAME, {
      apiKey: this.apiKey,
      metadata,
      timeoutMs,
      allowInternetAccess: true,
    });
    const record = {
      sandbox,
      lane,
      startedAt: Date.now(),
      timeoutMs,
      cpus: SANDBOX_CPUS,
      memoryMB: SANDBOX_MEMORY_MB,
    };
    try {
      const info = await sandbox.getInfo();
      record.cpus = info.cpuCount || SANDBOX_CPUS;
      record.memoryMB = info.memoryMB || SANDBOX_MEMORY_MB;
    } catch {
      // Sizing falls back to the template's build shape.
    }
    this.active.set(sandbox.sandboxId, record);
    return sandbox;
  }

  /** Kill and record usage; safe to call twice. */
  async release(sandbox, result = '') {
    const record = this.active.get(sandbox.sandboxId);
    if (!record) return null;
    this.active.delete(sandbox.sandboxId);
    let metrics = null;
    try {
      const series = await sandbox.getMetrics();
      if (series?.length) {
        metrics = {
          peakMemMiB: Math.round(Math.max(...series.map((point) => point.memUsed)) / 2 ** 20),
          peakDiskMiB: Math.round(Math.max(...series.map((point) => point.diskUsed)) / 2 ** 20),
          diskTotalMiB: Math.round(series[series.length - 1].diskTotal / 2 ** 20),
        };
      }
    } catch {
      metrics = null;
    }
    try {
      await Sandbox.kill(sandbox.sandboxId, { apiKey: this.apiKey });
    } catch {
      // Its own timeoutMs ends it if the kill call fails.
    }
    // E2B ends a sandbox at its own timeout even if this process slept past it.
    const seconds = Math.min(Date.now() - record.startedAt, record.timeoutMs) / 1000;
    const usage = {
      at: new Date().toISOString(),
      run: this.runId,
      commit: this.commit,
      lane: record.lane,
      sandboxId: sandbox.sandboxId,
      seconds: Math.round(seconds),
      vcpuSeconds: Math.round(seconds * record.cpus),
      gibSeconds: Math.round((seconds * record.memoryMB) / 1024),
      result,
      ...(metrics ?? {}),
    };
    recordUsage(usage);
    return usage;
  }

  async releaseAll(result) {
    this.closed = true;
    await Promise.all(
      [...this.active.values()].map(({ sandbox }) => this.release(sandbox, result)),
    );
  }
}

/** Run a short command and return { exitCode, stdout, stderr } without throwing on a non-zero exit. */
export async function exec(
  sandbox,
  command,
  { apiKey, envs = {}, cwd, timeoutMs = 600_000, user } = {},
) {
  assertNoKey({ command, envs, cwd }, apiKey);
  try {
    const result = await sandbox.commands.run(command, { envs, cwd, timeoutMs, user });
    return { exitCode: result.exitCode, stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    if (error && typeof error === 'object' && 'exitCode' in error) {
      return { exitCode: error.exitCode, stdout: error.stdout ?? '', stderr: error.stderr ?? '' };
    }
    throw error;
  }
}

/**
 * Run one step detached (setsid), so a dropped connection loses nothing: the
 * step writes its log and exit code to files the runner polls.
 */
export async function runDetached(
  sandbox,
  { apiKey, script, file, command, cwd, envs, deadline, onOutput, pollMs = 5000 },
) {
  const base = file.replace(/\.sh$/, '');
  assertNoKey({ script, command, cwd, envs }, apiKey);
  await sandbox.files.write(file, script);
  const launcher = `rm -f ${base}.exit ${base}.log; setsid nice -n 5 bash -c 'echo $$ > ${base}.pid; ${command} > ${base}.log 2>&1 < /dev/null; echo $? > ${base}.exit' > /dev/null 2>&1 < /dev/null &`;
  const started = await exec(sandbox, launcher, { apiKey, envs, cwd, timeoutMs: 60_000 });
  if (started.exitCode !== 0)
    throw new Error(`could not start step: ${started.stderr || started.stdout}`);
  let offset = 0;
  let exitCode = null;
  let timedOut = false;
  for (;;) {
    // A sandbox under full CPU or memory load can miss one request; the step
    // keeps running detached, so only repeated misses end the lane.
    let poll;
    for (let attempt = 1; ; attempt += 1) {
      try {
        poll = await exec(
          sandbox,
          `cat ${base}.exit 2>/dev/null; echo; tail -c +${offset + 1} ${base}.log 2>/dev/null | head -c 1048576 | base64 -w0`,
          { apiKey, timeoutMs: 120_000 },
        );
        break;
      } catch (error) {
        if (attempt >= 6 || Date.now() > deadline) {
          throw new Error(
            `sandbox stopped answering (${error instanceof Error ? error.message : String(error)})`,
          );
        }
        await sleep(attempt * 10_000);
      }
    }
    const newline = poll.stdout.indexOf('\n');
    const status = poll.stdout.slice(0, newline).trim();
    const chunk = Buffer.from(poll.stdout.slice(newline + 1).trim(), 'base64');
    if (chunk.length) {
      offset += chunk.length;
      onOutput(chunk);
    }
    if (status !== '' && chunk.length < 1048576) {
      exitCode = Number(status);
      break;
    }
    if (Date.now() > deadline) {
      timedOut = true;
      await exec(
        sandbox,
        `kill -TERM -- -$(cat ${base}.pid) 2>/dev/null; sleep 5; kill -KILL -- -$(cat ${base}.pid) 2>/dev/null; true`,
        { apiKey, timeoutMs: 60_000 },
      );
      exitCode = 124;
      break;
    }
    if (status === '') await sleep(pollMs);
  }
  return { exitCode, timedOut };
}

export async function readFiles(sandbox, files, apiKey) {
  const script = `node -e 'const fs=require("fs");const out={};for(const f of process.argv.slice(1)){try{out[f]=fs.readFileSync(f,"utf8")}catch{out[f]=""}}process.stdout.write(JSON.stringify(out))' ${files.join(' ')}`;
  const result = await exec(sandbox, script, { apiKey, timeoutMs: 60_000 });
  return JSON.parse(result.stdout || '{}');
}
