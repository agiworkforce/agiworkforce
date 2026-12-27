import { EventEmitter } from 'node:events';
import * as https from 'https';
import { beforeEach, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import type { LocalRuntimePool } from '../integrations/localRuntimePool';
import { setActiveCloudProject } from '../features/projects/activeProject';
import { ExtensionContext } from './__mocks__/vscode';

vi.mock('https', () => ({ request: vi.fn() }));

const SESSION = 'agiWorkforce.sharedAccountSession';
const PROJECT = { id: 'project-a', name: 'Roadmap', instructions: 'Confidential roadmap of A.' };
const PEOPLE = {
  a: { token: 'a-token', id: 'a-id', email: 'a@example.com' },
  b: { token: 'b-token', id: 'b-id', email: 'b@example.com' },
};

/** The server and the agent on this computer, as one person after another uses them. */
const computer = { accepted: new Set<string>(), agent: PEOPLE.a };

function answerFromTheServer(): void {
  vi.mocked(https.request).mockImplementation(((
    options: { headers: Record<string, string> },
    respond: (response: EventEmitter) => void,
  ) => {
    const request = Object.assign(new EventEmitter(), {
      setTimeout: () => undefined,
      destroy: () => undefined,
      write: () => undefined,
      end: () => {
        const person = Object.values(PEOPLE).find(
          ({ token }) =>
            options.headers['Authorization'] === `Bearer ${token}` && computer.accepted.has(token),
        );
        const response = Object.assign(new EventEmitter(), {
          statusCode: person === undefined ? 401 : 200,
          headers: {},
        });
        respond(response);
        const body = person === undefined ? {} : { id: person.id, email: person.email };
        response.emit('data', Buffer.from(JSON.stringify(body)));
        response.emit('end');
      },
    });
    return request;
  }) as never);
}

function secretsOf(entries: Record<string, string> = {}): vscode.SecretStorage {
  const store = new Map(Object.entries(entries));
  return {
    get: async (key: string) => store.get(key),
    store: async (key: string, value: string) => void store.set(key, value),
    delete: async (key: string) => void store.delete(key),
    onDidChange: () => ({ dispose: () => undefined }),
  } as unknown as vscode.SecretStorage;
}

/** The extension as a newly opened window loads it: the same storage, nothing in memory. */
async function openWindow(context: ExtensionContext, secrets: vscode.SecretStorage) {
  vi.resetModules();
  const [api, access, turns, { CliCapabilityAdapter }, { workspace, Uri }] = await Promise.all([
    import('../utils/api'),
    import('../features/surfaces/accountAccess'),
    import('../features/surfaces/turnAccountContext'),
    import('../features/surfaces/cliCapabilities'),
    import('vscode'),
  ]);
  Object.assign(workspace, {
    workspaceFolders: [{ name: 'workspace', index: 0, uri: Uri.file('/workspace') }],
  });
  api.shareAccountCredentialFrom(async () => ({ token: computer.agent.token }));
  access.keepAccountComparisonsIn(context.globalState as unknown as vscode.Memento);
  const adapter = new CliCapabilityAdapter({
    forWorkspace: () => ({
      accountStatus: async () => ({ signedIn: true, email: computer.agent.email }),
    }),
  } as unknown as LocalRuntimePool);
  return {
    api,
    presence: () => access.resolveAccountPresence(secrets, adapter),
    projectOfNextTurn: async () =>
      (await turns.resolveTurnAccountContext(context.workspaceState, secrets, adapter)).project,
  };
}

function signOutAndInAsB(): void {
  computer.accepted.delete(PEOPLE.a.token);
  computer.agent = PEOPLE.b;
}

beforeEach(() => {
  computer.accepted = new Set([PEOPLE.a.token, PEOPLE.b.token]);
  computer.agent = PEOPLE.a;
  answerFromTheServer();
});

it('follows the agent to another account after a refusal and a reload', async () => {
  const context = new ExtensionContext();
  const secrets = secretsOf();
  const before = await openWindow(context, secrets);
  expect(await before.api.getAccountToken(secrets)).toBe(PEOPLE.a.token);
  await setActiveCloudProject(context.workspaceState, PROJECT);
  expect(await before.projectOfNextTurn()).toEqual(PROJECT);

  signOutAndInAsB();
  expect(await before.api.fetchAccountIdentity(secrets)).toBeUndefined();
  expect(await secrets.get(SESSION)).not.toContain(PEOPLE.a.token);

  const after = await openWindow(context, secrets);
  expect(await after.projectOfNextTurn()).toBeUndefined();
  expect(await after.api.resolveAccountSessionOwner(secrets)).toBe('cli:b-id');
  expect(await after.presence()).toEqual({ signedIn: true, source: 'extension' });
});

it.each([
  ['refused before the reload', ''],
  ['refused while it is compared', PEOPLE.a.token],
])(
  'takes nothing of a session kept without its email that is %s, whatever was settled before',
  async (_when, token) => {
    const context = new ExtensionContext();
    const secrets = secretsOf({ [SESSION]: JSON.stringify({ ownerId: 'a-id', token }) });
    await context.globalState.update('agiWorkforce.accountComparison', { owner: 'cli:a-id' });
    await setActiveCloudProject(context.workspaceState, PROJECT);
    signOutAndInAsB();

    const window = await openWindow(context, secrets);
    expect(await window.projectOfNextTurn()).toBeUndefined();
    expect(await window.projectOfNextTurn()).toBeUndefined();
  },
);
