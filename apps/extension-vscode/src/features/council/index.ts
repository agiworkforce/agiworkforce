import * as vscode from 'vscode';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { accountRequestSignal } from '../../platform/platformHeaders';
import { getAccountToken, getCloudWebOrigin } from '../../utils/api';
import { createExtensionManagedCloudChat } from '../../utils/managedCloudChat';
import {
  ASK_COUNCIL_COMMAND,
  FOLLOW_COUNCIL_COMMAND,
  askCouncil,
  followLastCouncil,
  type CouncilHost,
} from './askCouncil';
import { CouncilRequestError, createExtensionCouncilApi } from './councilClient';
import { COUNCIL_DOCUMENT_SCHEME, CouncilDocuments } from './councilDocument';

async function offerSignIn(): Promise<void> {
  const choice = await vscode.window.showInformationMessage(
    `${PRODUCT_NAMES.code}: councils run in AGI Cloud. Sign in to use them.`,
    'Sign in',
  );
  if (choice === 'Sign in') await vscode.commands.executeCommand('agi-workforce.signIn');
}

export function registerCouncil(context: vscode.ExtensionContext): vscode.Disposable {
  const { secrets } = context;
  const documents = new CouncilDocuments();
  const chat = async () => {
    const token = await getAccountToken(secrets);
    if (!token) throw new CouncilRequestError('Sign in to AGI Cloud to use a council.', 401);
    return createExtensionManagedCloudChat(token);
  };
  const run = (act: (host: CouncilHost) => Promise<void>) => async (): Promise<void> => {
    if (!(await getAccountToken(secrets))) return offerSignIn();
    await act({
      api: createExtensionCouncilApi(secrets),
      createConversation: async (title) =>
        (await (await chat()).createConversation({ title }, { signal: accountRequestSignal() })).id,
      discardConversation: async (id) =>
        (await chat()).deleteConversation(id, { signal: accountRequestSignal() }),
      documents,
      lastRun: context.workspaceState,
      webOrigin: getCloudWebOrigin(),
    });
  };
  return vscode.Disposable.from(
    documents,
    vscode.workspace.registerTextDocumentContentProvider(COUNCIL_DOCUMENT_SCHEME, documents),
    vscode.commands.registerCommand(ASK_COUNCIL_COMMAND, run(askCouncil)),
    vscode.commands.registerCommand(FOLLOW_COUNCIL_COMMAND, run(followLastCouncil)),
  );
}
