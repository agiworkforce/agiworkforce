import { create } from 'zustand';
import { persist } from 'zustand/middleware';

const MAX_REPORTED_MESSAGES = 500;

interface ReportedResponsesState {
  messageIds: readonly string[];
  markReported: (messageId: string) => void;
}

/** Answers this account reported from this browser, newest last, so a reload still says so. */
export const useReportedResponsesStore = create<ReportedResponsesState>()(
  persist(
    (set) => ({
      messageIds: [],
      markReported: (messageId) =>
        set((state) =>
          state.messageIds.includes(messageId)
            ? state
            : { messageIds: [...state.messageIds, messageId].slice(-MAX_REPORTED_MESSAGES) },
        ),
    }),
    { name: 'agi-reported-responses', partialize: ({ messageIds }) => ({ messageIds }) },
  ),
);
