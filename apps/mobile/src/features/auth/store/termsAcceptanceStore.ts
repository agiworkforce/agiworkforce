import { create } from 'zustand';
import {
  TERMS_ACCEPTANCE_PATH,
  TermsAcceptanceSchema,
  TermsStatusSchema,
} from '@agiworkforce/cloud-contracts';
import { api } from '@/services/api';
import { ApiHttpError, CloudCredentialUnavailableError } from '@/services/apiErrors';
import { forgetAnswer, readRememberedAnswer, rememberAnswer } from './rememberedAnswers';

type TermsStatus = 'idle' | 'checking' | 'required' | 'accepting' | 'accepted' | 'error';

interface TermsAcceptanceState {
  userId: string | null;
  status: TermsStatus;
  currentVersion: string | null;
  error: string | null;
  verify: (userId: string) => Promise<void>;
  recheck: (userId: string) => Promise<void>;
  accept: (userId: string) => Promise<void>;
  reset: () => void;
}

export function isTermsAnswerPending(
  terms: Pick<TermsAcceptanceState, 'userId' | 'status'>,
  userId: string,
): boolean {
  return terms.userId !== userId || terms.status === 'idle' || terms.status === 'checking';
}

let requestGeneration = 0;

export const useTermsAcceptanceStore = create<TermsAcceptanceState>()((set, get) => ({
  userId: null,
  status: 'idle',
  currentVersion: null,
  error: null,

  verify: async (userId) => {
    const generation = ++requestGeneration;
    const rememberedVersion = readRememberedAnswer('terms', userId);
    set(
      rememberedVersion
        ? { userId, status: 'accepted', currentVersion: rememberedVersion, error: null }
        : { userId, status: 'checking', currentVersion: null, error: null },
    );
    try {
      const result = TermsStatusSchema.parse(await api.get<unknown>(TERMS_ACCEPTANCE_PATH));
      if (get().userId !== userId || requestGeneration !== generation) return;
      if (result.accepted) rememberAnswer('terms', userId, result.currentVersion);
      else forgetAnswer('terms', userId);
      set({
        status: result.accepted ? 'accepted' : 'required',
        currentVersion: result.currentVersion,
      });
    } catch (error) {
      if (rememberedVersion) {
        console.warn('[terms] check failed, keeping the answer confirmed earlier', error);
        return;
      }
      if (get().userId === userId && requestGeneration === generation) {
        set({
          status: 'error',
          error:
            error instanceof CloudCredentialUnavailableError
              ? 'AGI Cloud could not verify this device session. Retry, or continue in Local Mode.'
              : error instanceof ApiHttpError && error.code === 'PASSKEY_REQUIRED'
                ? 'Your account asks for a passkey. Retry, then continue in your browser with one of your passkeys or a security key.'
                : error instanceof ApiHttpError && error.status === 405
                  ? 'AGI Cloud needs a service update, so continue in Local Mode for now.'
                  : 'Could not check your Terms status. Retry to use AGI Cloud.',
        });
      }
    }
  },

  recheck: async (userId) => {
    const state = get();
    if (state.userId !== userId || state.status !== 'accepted') return get().verify(userId);
    const generation = ++requestGeneration;
    try {
      const result = TermsStatusSchema.parse(await api.get<unknown>(TERMS_ACCEPTANCE_PATH));
      if (get().userId !== userId || requestGeneration !== generation) return;
      if (result.accepted) rememberAnswer('terms', userId, result.currentVersion);
      else forgetAnswer('terms', userId);
      set(
        result.accepted
          ? { currentVersion: result.currentVersion }
          : { status: 'required', currentVersion: result.currentVersion },
      );
    } catch (error) {
      console.warn('[terms] recheck failed, keeping the current standing', error);
    }
  },

  accept: async (userId) => {
    const state = get();
    if (state.userId !== userId || state.status !== 'required' || !state.currentVersion) return;
    const generation = ++requestGeneration;
    set({ status: 'accepting', error: null });
    try {
      const result = TermsAcceptanceSchema.parse(
        await api.post<unknown>(TERMS_ACCEPTANCE_PATH, {
          surface: 'mobile-auth',
          version: state.currentVersion,
        }),
      );
      if (get().userId !== userId || requestGeneration !== generation) return;
      if (result.version !== state.currentVersion) {
        throw new Error('The Terms changed. Review the current version before continuing.');
      }
      rememberAnswer('terms', userId, result.version);
      set({ status: 'accepted', error: null });
    } catch (error) {
      if (get().userId !== userId || requestGeneration !== generation) return;
      const latestVersion =
        error instanceof ApiHttpError && error.status === 409
          ? error.body?.['currentVersion']
          : undefined;
      if (typeof latestVersion === 'string' && latestVersion) {
        set({
          status: 'required',
          currentVersion: latestVersion,
          error: 'The Terms changed. Review the current version before continuing.',
        });
        return;
      }
      set({
        status: 'error',
        currentVersion: null,
        error: 'Could not record your agreement. Retry and review the current Terms.',
      });
    }
  },

  reset: () => {
    requestGeneration += 1;
    const { userId } = get();
    if (userId) forgetAnswer('terms', userId);
    set({ userId: null, status: 'idle', currentVersion: null, error: null });
  },
}));
