import * as vscode from 'vscode';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { fetchBilledCredits, onDidCompleteManagedRequest } from '../utils/api';
import { t } from '../l10n';
import { formatCreditAmount, formatUnsettledRequests } from './usagePresentation';

const MAX_QUEUED_BILLING_REQUESTS = 200;
const BILLING_SETTLEMENT_BATCH = 10;

export class TokenCounter implements vscode.Disposable {
  private _promptTokens = 0;
  private _completionTokens = 0;
  private _requestCount = 0;
  private _billedCredits = 0;
  private _billedRequests = 0;
  private _unsettledRequests = 0;
  private _queuedBillingRequests: string[] = [];
  private readonly _statusBarItem: vscode.StatusBarItem;

  constructor() {
    this._statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 80);
    this._statusBarItem.command = 'agi-workforce.showTokenBreakdown';
    this._updateDisplay();
  }

  get totalTokens(): number {
    return this._promptTokens + this._completionTokens;
  }

  get promptTokens(): number {
    return this._promptTokens;
  }

  get completionTokens(): number {
    return this._completionTokens;
  }

  get requestCount(): number {
    return this._requestCount;
  }

  get billedCredits(): number {
    return this._billedCredits;
  }

  get billedRequests(): number {
    return this._billedRequests;
  }

  get unsettledRequests(): number {
    return this._unsettledRequests + this._queuedBillingRequests.length;
  }

  recordBilledRequest(credits: number | null): void {
    if (credits === null) {
      this._unsettledRequests += 1;
    } else {
      this._billedCredits += credits;
      this._billedRequests += 1;
    }
    this._updateDisplay();
  }

  queueBillingRequest(requestId: string): void {
    this._queuedBillingRequests.push(requestId);
    const overflow = this._queuedBillingRequests.length - MAX_QUEUED_BILLING_REQUESTS;
    if (overflow > 0) {
      this._queuedBillingRequests.splice(0, overflow);
      this._unsettledRequests += overflow;
    }
    this._updateDisplay();
  }

  async settleBillingRequests(
    secrets: vscode.SecretStorage,
    requestIds: readonly string[],
  ): Promise<(number | null)[]> {
    const results: (number | null)[] = [];
    for (let start = 0; start < requestIds.length; start += BILLING_SETTLEMENT_BATCH) {
      const batch = requestIds.slice(start, start + BILLING_SETTLEMENT_BATCH);
      const settled = await Promise.all(
        batch.map((requestId) => fetchBilledCredits(secrets, requestId)),
      );
      settled.forEach((credits) => this.recordBilledRequest(credits));
      results.push(...settled);
    }
    return results;
  }

  async settleQueuedBilling(secrets: vscode.SecretStorage): Promise<void> {
    await this.settleBillingRequests(secrets, this._queuedBillingRequests.splice(0));
  }

  /**
   * Tokens only. A cost estimate from published rates would state in credits
   * what the plan paid for, which is never shown (owner decision 2026-12-02);
   * only credits that bought or given credits paid are billed below.
   */
  addMeasuredUsage(promptTokens: number, completionTokens: number, managedPlan = false): void {
    // A plan states usage as a percentage, so only turns on the user's own key
    // or a local model count toward the tokens shown; billed credits are kept apart.
    if (managedPlan) return;
    this._promptTokens += promptTokens;
    this._completionTokens += completionTokens;
    this._requestCount += 1;

    this._updateDisplay();
  }

  reset(): void {
    this._promptTokens = 0;
    this._completionTokens = 0;
    this._requestCount = 0;
    this._billedCredits = 0;
    this._billedRequests = 0;
    this._unsettledRequests = 0;
    this._queuedBillingRequests = [];
    this._updateDisplay();
  }

  private _updateDisplay(): void {
    const hasBilling = this._billedCredits > 0 || this.unsettledRequests > 0;
    if (this._requestCount === 0 && !hasBilling) {
      this._statusBarItem.hide();
      return;
    }

    this._statusBarItem.text =
      this._requestCount > 0
        ? `$(pulse) Tokens: ${formatTokenCount(this.totalTokens)}`
        : `$(credit-card) Billed: ${formatBilledCredits(this)}`;
    this._statusBarItem.tooltip =
      `${PRODUCT_NAMES.code} -- Session Token Usage\n` +
      (this._requestCount > 0
        ? `Measured this session on your own key or a local model.\n\n` +
          `Input: ${formatTokenCount(this._promptTokens)}\n` +
          `Output: ${formatTokenCount(this._completionTokens)}\n` +
          `Total: ${formatTokenCount(this.totalTokens)}\n` +
          `Turns: ${this._requestCount}\n`
        : '\n') +
      (hasBilling ? `Billed this session: ${formatBilledCredits(this)}\n` : '') +
      `\n` +
      `Click for detailed breakdown`;
    this._statusBarItem.show();
  }

  dispose(): void {
    this._statusBarItem.dispose();
  }
}

function formatTokenCount(count: number): string {
  if (count < 1_000) return String(count);
  if (count < 1_000_000) return `${(count / 1_000).toFixed(1)}k`;
  return `${(count / 1_000_000).toFixed(2)}M`;
}

let _instance: TokenCounter | undefined;

export function getTokenCounter(): TokenCounter {
  if (_instance === undefined) {
    _instance = new TokenCounter();
  }
  return _instance;
}

export function activateTokenCounter(context: vscode.ExtensionContext): void {
  const counter = getTokenCounter();
  context.subscriptions.push(counter);

  context.subscriptions.push(
    onDidCompleteManagedRequest(({ requestId, billing }) => {
      if (billing === 'deferred') {
        counter.queueBillingRequest(requestId);
        return;
      }
      void fetchBilledCredits(context.secrets, requestId).then((credits) =>
        counter.recordBilledRequest(credits),
      );
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('agi-workforce.resetTokenCounter', () => {
      counter.reset();
      vscode.window.showInformationMessage(`${PRODUCT_NAMES.code}: Token counter reset.`);
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('agi-workforce.showTokenBreakdown', async () => {
      await counter.settleQueuedBilling(context.secrets);
      if (
        counter.requestCount === 0 &&
        counter.billedCredits === 0 &&
        counter.unsettledRequests === 0
      ) {
        vscode.window.showInformationMessage(
          `${PRODUCT_NAMES.code}: No measured token usage yet this session.`,
        );
        return;
      }

      const items: vscode.QuickPickItem[] = [
        ...(counter.requestCount > 0
          ? [
              {
                label: `$(arrow-up) Input Tokens`,
                description: formatTokenCount(counter.promptTokens),
                detail: 'Tokens sent to the model (prompts, context, system messages)',
              },
              {
                label: `$(arrow-down) Output Tokens`,
                description: formatTokenCount(counter.completionTokens),
                detail: 'Tokens generated by the model (completions)',
              },
              {
                label: `$(graph) Total Tokens`,
                description: formatTokenCount(counter.totalTokens),
                detail:
                  'Combined input + output usage this session on your own key or a local model',
              },
            ]
          : []),
        ...(counter.billedCredits > 0 || counter.unsettledRequests > 0
          ? [
              {
                label: `$(credit-card) Billed Credits`,
                description: formatBilledCredits(counter),
                detail:
                  'Credits you bought or were given that AGI Cloud spent this session; usage your plan covers is not shown in credits',
              },
            ]
          : []),
        ...(counter.requestCount > 0
          ? [
              {
                label: `$(request-changes) Turns`,
                description: `${counter.requestCount}`,
                detail: 'Completed turns that reported measured token usage',
              },
            ]
          : []),
        { label: '', kind: vscode.QuickPickItemKind.Separator },
        {
          label: '$(trash) Reset Counter',
          description: 'Clear all session metrics',
        },
      ];

      const picked = await vscode.window.showQuickPick(items, {
        title: `${PRODUCT_NAMES.code} -- Token Usage Breakdown`,
        placeHolder: 'Session token usage details',
      });

      if (picked?.label.includes('Reset Counter')) {
        counter.reset();
        vscode.window.showInformationMessage(`${PRODUCT_NAMES.code}: Token counter reset.`);
      }
    }),
  );
}

export function formatBilledCredits(counter: TokenCounter): string {
  const unsettled = counter.unsettledRequests;
  if (counter.billedCredits <= 0) {
    return unsettled === 0 ? t('billing.noneYet') : formatUnsettledRequests(unsettled);
  }
  const billed = formatCreditAmount(counter.billedCredits);
  return unsettled === 0
    ? billed
    : t('billing.withUnsettled', {
        credits: billed,
        unsettled: formatUnsettledRequests(unsettled),
      });
}
