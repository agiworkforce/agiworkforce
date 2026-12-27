'use client';

import { BrandedGreeting } from '@agiworkforce/unified-chat';
import { NewChatWorkspace } from './NewChatWorkspace';

export function GreetingBanner({ showWorkspace = false }: { showWorkspace?: boolean }) {
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <BrandedGreeting />
      {showWorkspace ? <NewChatWorkspace /> : null}
    </div>
  );
}
