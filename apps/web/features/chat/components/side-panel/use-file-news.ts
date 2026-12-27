'use client';

import { useEffect, useState } from 'react';

interface Look {
  conversationId: string | null;
  files: number;
}

/**
 * Whether a file came since the person last looked at the files of this chat.
 * Files of an old chat arrive while it loads, so only an answer that ran while
 * this window was open can bring news.
 */
export function useFileNews({
  conversationId,
  files,
  answering,
  looking,
}: {
  conversationId: string | null;
  files: number;
  answering: boolean;
  looking: boolean;
}): boolean {
  const [look, setLook] = useState<Look>({ conversationId, files });
  const [answered, setAnswered] = useState<string | null>(null);

  useEffect(() => {
    if (answering && conversationId) setAnswered(conversationId);
  }, [answering, conversationId]);

  const seen =
    looking ||
    look.conversationId !== conversationId ||
    answered !== conversationId ||
    files < look.files;
  useEffect(() => {
    if (seen) setLook({ conversationId, files });
  }, [conversationId, files, seen]);

  return !seen && files > look.files;
}
