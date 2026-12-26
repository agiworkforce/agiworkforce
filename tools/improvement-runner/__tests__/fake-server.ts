import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  RunnerClaimRequestSchema,
  RunnerDeploymentResultSchema,
  RunnerFinishRequestSchema,
  RunnerHeartbeatRequestSchema,
  RunnerHistoryRequestSchema,
  RunnerObservationsRequestSchema,
  RunnerStepRequestSchema,
  RunnerWatchRequestSchema,
  RunnerWatchResponseSchema,
} from '../../../packages/contracts/cloud-contracts/src/improvement.ts';
import type {
  RunnerDeploymentResult,
  RunnerFinishRequest,
  RunnerHistoryEntry,
  RunnerObservationsRequest,
  RunnerStepRequest,
  RunnerTask,
  RunnerWatchResponse,
} from '../src/contract.ts';

export async function readBody(request: IncomingMessage): Promise<unknown> {
  let text = '';
  for await (const chunk of request) text += String(chunk);
  return text === '' ? null : JSON.parse(text);
}

/**
 * The runner API with its real addresses. Every body is held to the contract's own schema, so
 * a runner that drifts from it fails here and not in production.
 */
export interface FakeServer {
  readonly url: string;
  readonly tasks: RunnerTask[];
  watch: RunnerWatchResponse;
  /** The keys a deployment was asked for with. */
  readonly deployLeases: string[];
  /** How many answers to a taken deployment never arrive. */
  lostAnswers: number;
  /** What the next heartbeat is told. */
  heartbeat: { stop: boolean; reason: string | null };
  /** An answer that is not what the runner hopes for: lost lease, busy, gone. */
  heartbeatStatus: number;
  readonly steps: RunnerStepRequest[];
  readonly results: RunnerFinishRequest[];
  readonly spent: number[];
  readonly observations: RunnerObservationsRequest[];
  readonly deployments: RunnerDeploymentResult[];
  readonly history: RunnerHistoryEntry[][];
  readonly rejected: string[];
  close(): Promise<void>;
}

export async function startFakeServer(token: string): Promise<FakeServer> {
  const state: Omit<FakeServer, 'url' | 'close'> = {
    tasks: [],
    watch: { repository: 'acme/shop', fixes: [], waitingForWeb: [], deployment: null },
    deployLeases: [],
    lostAnswers: 0,
    heartbeat: { stop: false, reason: null },
    heartbeatStatus: 200,
    steps: [],
    results: [],
    spent: [],
    observations: [],
    deployments: [],
    history: [],
    rejected: [],
  };

  const answer = (path: string, body: unknown): [number, unknown] => {
    if (path === '/claim') {
      RunnerClaimRequestSchema.parse(body);
      return [200, { task: state.tasks.shift() ?? null }];
    }
    if (path === '/watch') {
      const { deployLease } = RunnerWatchRequestSchema.parse(body);
      const { repository, deployment } = state.watch;
      if (deployLease === null) {
        return [200, RunnerWatchResponseSchema.parse({ ...state.watch, deployment: null })];
      }
      state.deployLeases.push(deployLease);
      if (state.lostAnswers > 0) {
        state.lostAnswers -= 1;
        return [503, null];
      }
      const taken = deployment && { ...deployment, leaseToken: deployLease };
      const answer = { repository, fixes: [], waitingForWeb: [], deployment: taken };
      return [200, RunnerWatchResponseSchema.parse(answer)];
    }
    if (path === '/observations') {
      state.observations.push(RunnerObservationsRequestSchema.parse(body));
      return [200, { accepted: true }];
    }
    if (path === '/history') {
      state.history.push(RunnerHistoryRequestSchema.parse(body).entries);
      return [200, { changed: 0 }];
    }
    if (/^\/tasks\/[^/]+\/heartbeat$/.test(path)) {
      state.spent.push(RunnerHeartbeatRequestSchema.parse(body).spentMicrousd);
      return [state.heartbeatStatus, state.heartbeat];
    }
    if (/^\/tasks\/[^/]+\/steps$/.test(path)) {
      state.steps.push(RunnerStepRequestSchema.parse(body));
      return [200, { stop: false, reason: null }];
    }
    if (/^\/tasks\/[^/]+\/finish$/.test(path)) {
      state.results.push(RunnerFinishRequestSchema.parse(body));
      return [200, { accepted: true, state: 'succeeded' }];
    }
    if (/^\/deployments\/[^/]+$/.test(path)) {
      state.deployments.push(RunnerDeploymentResultSchema.parse(body));
      return [200, { accepted: true, state: 'verified' }];
    }
    return [404, { error: { message: 'Not found' } }];
  };

  const server = createServer((request, response) => {
    void (async () => {
      const send = (status: number, body: unknown) => {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(JSON.stringify(body));
      };
      const body = await readBody(request);
      if (request.headers.authorization !== `Bearer ${token}`) {
        return send(404, { error: { message: 'Not found' } });
      }
      try {
        send(...answer((request.url ?? '').replace('/api/improvement/runner', ''), body));
      } catch (error) {
        state.rejected.push(String(error));
        send(400, { error: { message: 'The body is not valid' } });
      }
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return Object.assign(state, {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  });
}
