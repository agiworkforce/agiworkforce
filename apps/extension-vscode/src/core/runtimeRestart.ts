import { PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';
import type { LocalRuntimePool } from '../integrations/localRuntimePool';
import { t, tPlural } from '../l10n';
import { noticeText } from '../platform/noticeText';

type RestartAnswer = 'now' | 'after-replies' | undefined;

const CLI_ANSWER_WAIT_MS = 2_000;

async function withinWait<T>(answer: Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), CLI_ANSWER_WAIT_MS);
  });
  try {
    return await Promise.race([answer, late]);
  } finally {
    clearTimeout(timer);
  }
}

async function whatStillRuns(
  runtimes: LocalRuntimePool,
): Promise<{ replies: number; commands: number | undefined }> {
  const [commands] = await Promise.all([
    withinWait(runtimes.runningBackgroundCommands()),
    withinWait(runtimes.confirmRunningWork()),
  ]);
  return { replies: runtimes.runningReplies(), commands };
}

function commandsStopToo(commands: number | undefined): string {
  if (commands === 0) return '';
  return ` ${
    commands === undefined
      ? t('runtime.unknownCommandsStopToo')
      : tPlural('runtime.commandsStopToo', commands)
  }`;
}

async function askAboutRunningReplies(
  replies: number,
  commands: number | undefined,
): Promise<RestartAnswer> {
  const now = t('runtime.restartNow');
  const later = t('runtime.restartAfterReplies');
  const choice = await vscode.window.showWarningMessage(
    noticeText(
      `${PRODUCT_NAMES.code}: ${tPlural('runtime.stopsReplies', replies)}${commandsStopToo(commands)}`,
    ),
    now,
    later,
  );
  return choice === now ? 'now' : choice === later ? 'after-replies' : undefined;
}

async function mayStopCommands(commands: number): Promise<boolean> {
  const now = t('runtime.restartNow');
  const choice = await vscode.window.showWarningMessage(
    `${PRODUCT_NAMES.code}: ${tPlural('runtime.stopsCommands', commands)}`,
    now,
    t('runtime.notNow'),
  );
  return choice === now;
}

async function tellAboutWait(
  runtimes: LocalRuntimePool,
  whileRepliesRun: 'ask' | 'wait',
): Promise<void> {
  const { replies, commands } = await whatStillRuns(runtimes);
  if (replies === 0 || !runtimes.restartIsWaiting()) return;
  if (whileRepliesRun === 'wait') {
    void vscode.window.showInformationMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: ${tPlural('runtime.waitsForReplies', replies)}${commandsStopToo(commands)}`,
      ),
    );
    return;
  }
  const answer = await askAboutRunningReplies(replies, commands);
  if (answer === 'now' && runtimes.restartIsWaiting()) await runtimes.restartAll();
}

export async function applyRuntimeChange(
  runtimes: LocalRuntimePool,
  whileRepliesRun: 'ask' | 'wait',
): Promise<void> {
  if (!runtimes.hasWork() && runtimes.mayRunBackgroundCommands()) {
    const { commands } = await whatStillRuns(runtimes);
    if (!runtimes.hasWork() && commands !== undefined && commands > 0) {
      if (!(await mayStopCommands(commands))) {
        void vscode.window.showInformationMessage(
          `${PRODUCT_NAMES.code}: ${t('runtime.appliesAtNextStart')}`,
        );
        return;
      }
    }
  }
  if (!runtimes.hasWork()) {
    await runtimes.restartAll();
    return;
  }
  const applied = runtimes.restartWhenIdle();
  void tellAboutWait(runtimes, whileRepliesRun).catch(() => undefined);
  await applied;
}

export async function restartOnRequest(
  runtimes: LocalRuntimePool,
): Promise<{ restartedWorkspaces: number } | undefined> {
  if (!runtimes.hasWork() && !runtimes.mayRunBackgroundCommands()) return runtimes.restartAll();
  const { replies, commands } = await whatStillRuns(runtimes);
  if (replies > 0) {
    const answer = await askAboutRunningReplies(replies, commands);
    if (answer === undefined) return undefined;
    return answer === 'now' ? runtimes.restartAll() : runtimes.restartWhenIdle();
  }
  if (commands !== undefined && commands > 0 && !(await mayStopCommands(commands))) {
    return undefined;
  }
  return runtimes.hasWork() ? runtimes.restartWhenIdle() : runtimes.restartAll();
}
