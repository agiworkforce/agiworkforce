import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface FakeProduction {
  readonly url: string;
  status: number;
  serve(commit: string): void;
  /** Every other answer names this commit instead, as during a rollout. */
  alternate(commit: string): void;
  close(): Promise<void>;
}

/** `/api/version` of the web app. A deploy command of a test moves it over `POST /serve/<sha>`. */
export async function startFakeProduction(commit: string): Promise<FakeProduction> {
  let serving = commit;
  let other: string | null = null;
  let asked = 0;
  const server = createServer((request, response) => {
    const moved = /^\/serve\/([0-9a-f]{40})$/.exec(request.url ?? '')?.[1];
    if (moved) serving = moved;
    asked += 1;
    response.writeHead(production.status, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ commit: other && asked % 2 === 0 ? other : serving }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const production: FakeProduction = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    status: 200,
    serve(next) {
      serving = next;
      other = null;
    },
    alternate(next) {
      other = next;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
  return production;
}
