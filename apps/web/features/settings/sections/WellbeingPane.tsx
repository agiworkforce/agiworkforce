'use client';

import { SettingsPart } from '../components/SettingsPart';
import { ReflectSection } from './ReflectSection';
import { TimeFocusSection } from './TimeFocusSection';

/** The Wellbeing page: time and focus, then Reflect. */
export function WellbeingPane({ active }: { active: boolean }) {
  return (
    <div className="flex flex-col gap-8">
      <SettingsPart part="time-focus" divided={false} leading>
        <TimeFocusSection />
      </SettingsPart>
      <SettingsPart part="reflect">
        <ReflectSection active={active} />
      </SettingsPart>
    </div>
  );
}
