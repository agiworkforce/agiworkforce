import { hostedTurnsPhrase } from './quitGuard';

export interface StopOutcome {
  /** Coding turns on this computer, AGI Code's included. */
  turns: number;
  hostedTurns: number;
  /** Told to stop, and not yet said to have stopped by their page or our servers. */
  unconfirmedTurns: number;
  /** Windows whose page never said what it has working: one from before this app, or still loading. */
  uncheckedWindows: number;
  screenHeld: boolean;
}

function title(outcome: StopOutcome): string {
  if (outcome.turns > 0) return 'Agents stopped';
  if (outcome.hostedTurns > 0) return 'Stopped';
  if (outcome.unconfirmedTurns > 0) return 'Still stopping';
  if (outcome.screenHeld) return 'Screen control is yours';
  return outcome.uncheckedWindows > 0 ? 'Check your chats' : 'Nothing to stop';
}

/** What Stop Agents did, in words that claim no more than what is known to have stopped. */
export function stopReport(outcome: StopOutcome): { title: string; body: string } {
  const lines: string[] = [];
  if (outcome.turns > 0) {
    lines.push(`Stopped ${outcome.turns} running ${outcome.turns === 1 ? 'turn' : 'turns'}.`);
  }
  if (outcome.hostedTurns > 0) lines.push(`Stopped ${hostedTurnsPhrase(outcome.hostedTurns)}.`);
  if (outcome.unconfirmedTurns > 0) {
    const one = outcome.unconfirmedTurns === 1;
    lines.push(
      `${hostedTurnsPhrase(outcome.unconfirmedTurns)} ${one ? 'was' : 'were'} told to stop and ${one ? 'has' : 'have'} not confirmed it yet. Check ${one ? 'it' : 'them'} in the app.`,
    );
  }
  if (outcome.uncheckedWindows > 0) {
    lines.push('A window did not say what it has working. Check it, and stop its chat there.');
  } else if (lines.length === 0) {
    lines.push('No agent, chat or task was running in this app.');
  }
  if (outcome.screenHeld) {
    lines.push('Agents cannot control the screen until you choose Hand Back Screen Control.');
  }
  return { title: title(outcome), body: lines.join(' ') };
}
