import { parseMeResponse } from '@agiworkforce/cloud-contracts';
import { isDesktopHost } from '@/features/desktop-host/lib/host';
import { signedOutRedirectUrl } from '@/lib/identity/client';
import {
  endSession,
  SessionNotEndedError,
  type EndSessionOptions,
  type SessionEndingClient,
} from '@/lib/identity/end-session';
import { hasClerkSessionCookie } from '@/lib/clerk-session';
import { requestMe } from './me-request';

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  preferredName?: string;
  workDescription?: string;
  avatar?: string;
  role?: string;
  plan?: string;
  user_metadata?: Record<string, unknown>;
}

export interface AuthResponse {
  user: AuthUser | null;
  error: string | null;
  /**
   * True when `error` describes a failure that says nothing about whether the
   * session is still valid (a rate limit, a server error, a dropped
   * connection) rather than a definitive "not authenticated" answer. Callers
   * that cache the last known user should not erase it for a transient
   * failure.
   */
  transient?: boolean;
  /** The session that was confirmed, and when the server ends it however much it is used. */
  session?: { id: string; endsAt: number };
}

export type LogoutOptions = Pick<EndSessionOptions, 'sessionId' | 'redirectUrl' | 'onEnded'>;

export interface LogoutResult {
  error: string | null;
  cause?: SessionNotEndedError;
}

class AuthService {
  async getCurrentUser(): Promise<AuthResponse> {
    try {
      const response = await requestMe();
      if (!response.ok) {
        if (response.status === 401) return { user: null, error: 'Not authenticated' };
        return {
          user: null,
          error: `Could not confirm the session (HTTP ${response.status}).`,
          transient: true,
        };
      }
      const data = parseMeResponse(await response.json());
      const authUser: AuthUser = {
        id: data.id,
        email: data.email || '',
        name: data.name,
        ...(data.profile?.preferred_name ? { preferredName: data.profile.preferred_name } : {}),
        ...(data.profile?.work_description
          ? { workDescription: data.profile.work_description }
          : {}),
        avatar: data.avatar_url ?? undefined,
        role: 'user',
        plan: data.plan.tier || 'free',
      };
      return {
        user: authUser,
        error: null,
        ...(data.session ? { session: { id: data.session.id, endsAt: data.session.ends_at } } : {}),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { user: null, error: message, transient: true };
    }
  }

  /**
   * Ends the session and moves the page. Without a `redirectUrl` that is the marketing home; the
   * desktop shell would hand that page to the browser and leave its window on the screen the person
   * just signed out of, so there it is the sign-in page.
   */
  async logout({ redirectUrl, ...options }: LogoutOptions = {}): Promise<LogoutResult> {
    try {
      const clerk = this.clerk();
      if (!clerk) {
        if (hasClerkSessionCookie()) throw new SessionNotEndedError();
        return { error: null };
      }
      const destination = signedOutRedirectUrl(redirectUrl, isDesktopHost());
      await endSession(clerk, {
        ...options,
        redirectWithoutSession: true,
        ...(destination === undefined ? {} : { redirectUrl: destination }),
      });
      return { error: null };
    } catch (cause) {
      return {
        error: cause instanceof Error ? cause.message : String(cause),
        ...(cause instanceof SessionNotEndedError ? { cause } : {}),
      };
    }
  }

  isSessionSuperseded(sessionId: string): boolean {
    const active = this.clerk()?.session?.id;
    return typeof active === 'string' && active !== sessionId;
  }

  private clerk(): SessionEndingClient | undefined {
    if (typeof window === 'undefined') return undefined;
    return (window as unknown as Record<string, unknown>)['Clerk'] as
      SessionEndingClient | undefined;
  }
}

export const authService = new AuthService();
