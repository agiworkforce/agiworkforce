'use client';

import { createContext, useContext } from 'react';

const MAX_ANSWER_FILE_TITLE_CHARS = 80;
const ANSWER_ID_CHARS = 8;
const UNSAFE_FILE_NAME_CHARACTERS = /[\\/:*?"<>|\p{Cc}]+/gu;

export interface ProjectAnswerSave {
  projectName: string;
  save: (answer: { messageId: string; content: string }) => Promise<void>;
}

const ProjectAnswerSaveContext = createContext<ProjectAnswerSave | null>(null);

export const ProjectAnswerSaveProvider = ProjectAnswerSaveContext.Provider;

export function useProjectAnswerSave(): ProjectAnswerSave | null {
  return useContext(ProjectAnswerSaveContext);
}

/**
 * Named for the chat and the answer, so a second answer of the chat is a second
 * source, while an edited answer saved again replaces what it said before.
 */
export function projectAnswerFileName(
  conversationTitle: string | null | undefined,
  messageId: string,
): string {
  const title = (conversationTitle ?? '')
    .replace(UNSAFE_FILE_NAME_CHARACTERS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ANSWER_FILE_TITLE_CHARS)
    .trim();
  const answer = messageId.replace(/[^a-z0-9]/gi, '').slice(-ANSWER_ID_CHARS);
  return title ? `Answer from ${title} (${answer}).md` : `Saved answer (${answer}).md`;
}
