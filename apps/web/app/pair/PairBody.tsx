import {
  PRODUCT_NAMES,
  REMOTE_CONTROL_COMING_SOON_DETAIL,
  remoteControlReleased,
} from '@agiworkforce/types';
import { Action } from '@/features/site/components/Action';
import { LinkedCard } from '@/features/site/entry/LinkedCard';
import { DESKTOP_END, PHONE_END } from '@/features/site/entry/EndMarks';

export function PairBody() {
  const released = remoteControlReleased();
  return (
    <LinkedCard
      from={DESKTOP_END}
      to={PHONE_END}
      state={released ? 'waiting' : 'apart'}
      labelledBy="agi-pair-title"
    >
      {released ? (
        <>
          <h1 className="s-h2" id="agi-pair-title">
            Start pairing from Desktop.
          </h1>
          <p className="s-copy">
            Open {PRODUCT_NAMES.desktop}, go to Settings, Capabilities, Remote Control, and choose
            Pair a phone. Scan the QR code in the pairing window with Mobile on your phone. Pairing
            links your desktop to the app on your phone, so it cannot be completed in a browser.
          </p>
        </>
      ) : (
        <>
          <h1 className="s-h2" id="agi-pair-title">
            Pairing is coming soon.
          </h1>
          <p className="s-copy">{REMOTE_CONTROL_COMING_SOON_DETAIL}</p>
        </>
      )}
      <Action href="/download" kind="line">
        See mobile availability
      </Action>
    </LinkedCard>
  );
}
