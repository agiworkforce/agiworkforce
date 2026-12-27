/**
 * The state of the list for the chat shell: folded or not, and how wide.
 *
 * Theme, notifications and the settings modal have their own owners
 * (`ThemeContext`, `NotificationsSection`, `SettingsModalProvider`); they do
 * not belong here.
 *
 * Every member below must keep a production consumer. That is enforced by
 * `apps/web/__tests__/settings-store-fields-are-consumed.test.ts`, which reads
 * this file and fails on a member nothing references.
 */

import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { SIDEBAR_EXPANDED_WIDTH, clampSidebarWidth } from '@agiworkforce/ui/sidebar-width';

export interface UIState {
  sidebarCollapsed: boolean;

  /** The width the person dragged the list to; folding it keeps the width. */
  sidebarWidth: number;

  /**
   * The Work autonomy disclosure has been dismissed. Deliberately NOT in
   * `partialize` below: the disclosure names what a run may do on its own, so
   * it is owed once per session rather than silenced forever by one click.
   */
  agiWorkAutonomyNoticeDismissed: boolean;
}

export interface UIActions {
  setSidebarCollapsed: (collapsed: boolean) => void;

  setSidebarWidth: (width: number) => void;

  dismissAgiWorkAutonomyNotice: () => void;

  /**
   * Sign-out cleanup verb. Invoked dynamically, `authentication-store.ts`
   * lists this module in `USER_SCOPED_STORE_MODULES` and calls the first
   * matching name in `STORE_RESET_METHODS` on every exported zustand handle,
   * so there is no literal `reset()` call site to grep for.
   */
  reset: () => void;
}

export type UIStore = UIState & UIActions;

const INITIAL_STATE: UIState = {
  sidebarCollapsed: false,
  sidebarWidth: SIDEBAR_EXPANDED_WIDTH,
  agiWorkAutonomyNoticeDismissed: false,
};

const enableDevtools = process.env.NODE_ENV !== 'production';

export const useUIStore = create<UIStore>()(
  devtools(
    persist(
      immer((set, _get) => ({
        ...INITIAL_STATE,

        setSidebarCollapsed: (collapsed: boolean) =>
          set((state) => {
            state.sidebarCollapsed = collapsed;
          }),

        setSidebarWidth: (width: number) =>
          set((state) => {
            state.sidebarWidth = clampSidebarWidth(width);
          }),

        dismissAgiWorkAutonomyNotice: () =>
          set((state) => {
            state.agiWorkAutonomyNoticeDismissed = true;
          }),

        reset: () =>
          set((state) => {
            Object.assign(state, INITIAL_STATE);
          }),
      })),
      {
        name: 'agi-ui-store',
        version: 2,
        migrate: (persisted: unknown) => ({
          sidebarCollapsed:
            typeof (persisted as UIState | undefined)?.sidebarCollapsed === 'boolean'
              ? (persisted as UIState).sidebarCollapsed
              : INITIAL_STATE.sidebarCollapsed,
          sidebarWidth: INITIAL_STATE.sidebarWidth,
          agiWorkAutonomyNoticeDismissed: INITIAL_STATE.agiWorkAutonomyNoticeDismissed,
        }),
        partialize: (state) => ({
          sidebarCollapsed: state.sidebarCollapsed,
          sidebarWidth: state.sidebarWidth,
        }),
      },
    ),
    {
      name: 'UI Store',
      enabled: enableDevtools,
    },
  ),
);
