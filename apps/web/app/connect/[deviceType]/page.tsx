'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Arrow } from '@/features/site/components/Action';
import { EntryPage } from '@/features/site/entry/EntryPage';
import { LinkedCard } from '@/features/site/entry/LinkedCard';
import { AGI_END, deviceEnd } from '@/features/site/entry/EndMarks';
import { friendlyDeviceName, isKnownDeviceType } from './connect-client';

function ConnectBody() {
  const params = useParams();

  const raw = params?.['deviceType'];
  const deviceType = (Array.isArray(raw) ? raw[0] : raw) ?? 'device';
  const name = friendlyDeviceName(deviceType);

  if (!isKnownDeviceType(deviceType)) {
    return (
      <LinkedCard
        from={deviceEnd(deviceType)}
        to={AGI_END}
        state="apart"
        labelledBy="agi-connect-unknown-title"
      >
        <h1 className="s-h2" id="agi-connect-unknown-title">
          Unrecognised device.
        </h1>
        <p className="s-copy">
          AGI does not have a sign-in flow for this device type, so there is nothing to approve.
          Start the sign-in again from the app you are trying to connect.
        </p>
        <Link href="/" className="s-btn" data-kind="line">
          Back to home
        </Link>
      </LinkedCard>
    );
  }

  return (
    <LinkedCard
      from={deviceEnd(deviceType)}
      to={AGI_END}
      state="waiting"
      labelledBy="agi-connect-device-title"
    >
      <h1 className="s-h2" id="agi-connect-device-title">
        Finish signing in from {name}.
      </h1>
      <p className="s-copy">
        {name} shows a code when you start signing in. Open the link it gives you, or go to the
        verification page and approve the code you can see on {name} itself. A page that offers to
        approve a device you cannot see the code for is not one to trust.
      </p>
      <Link href="/auth/device" className="s-btn">
        Enter the code from {name}
        <Arrow />
      </Link>
    </LinkedCard>
  );
}

export default function ConnectDevicePage() {
  return (
    <EntryPage>
      <Suspense fallback={null}>
        <ConnectBody />
      </Suspense>
    </EntryPage>
  );
}
