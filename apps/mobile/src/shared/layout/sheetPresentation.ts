import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react';
import { Platform, type DimensionValue, type ViewStyle } from 'react-native';
import type BottomSheet from '@gorhom/bottom-sheet';
import { sheetRadius } from '@/src/ui/theme/tokens';
import { useEscapeKey } from '@/src/features/keyboard-commands';
import { useTabletLayout, type TabletLayout } from '../hooks/useTabletLayout';
import { FORM_COLUMN_MAX_WIDTH, contentColumn } from './contentColumn';

// The width of UIKit's default iPad form sheet, so these cards match the size
// of the system's own form sheets rather than growing with the window.
export const FORM_SHEET_MAX_WIDTH = 540;

// A small action menu is a list of one-line rows, so it keeps the short-form
// width rather than the form sheet's.
export const MENU_CARD_MAX_WIDTH = FORM_COLUMN_MAX_WIDTH;

// The card leaves a band of the dimmed window above and below it, so it reads
// as a card over the app and never as a new full screen.
export const FORM_SHEET_MAX_HEIGHT_FRACTION = 0.7;

// The least room kept between the card and every window edge, which also clears
// the status bar and home indicator of a windowed iPad.
export const FORM_SHEET_WINDOW_MARGIN = 24;

export const FORM_SHEET_ORIENTATIONS: ('portrait' | 'landscape')[] = ['portrait', 'landscape'];

export type SheetLayoutInput = Pick<
  TabletLayout,
  'isTablet' | 'sizeClass' | 'viewportWidth' | 'viewportHeight'
>;

export interface FormSheetGeometry {
  kind: 'form';
  width: number;
  menuWidth: number;
  maxHeight: number;
  margin: number;
  borderRadius: number;
}

export type SheetPresentation = { kind: 'bottom' } | FormSheetGeometry;

const BOTTOM_SHEET: SheetPresentation = { kind: 'bottom' };

/**
 * Apple's iPad convention: a regular-width window gets a form sheet, a card
 * centred over a dim that covers the whole window; a compact window gets the
 * bottom sheet. The app's own size classes decide which is which, so the sheets
 * change with the rest of the shell: a window under the tablet width (Split
 * View, Slide Over, and also a full-screen iPad mini in portrait at 744 pt,
 * which UIKit calls regular) keeps the bottom sheet. An iPhone in landscape is
 * wider than the tablet threshold, so the device has to be a tablet as well or
 * the phone would change too.
 */
export function getSheetPresentation(layout: SheetLayoutInput): SheetPresentation {
  if (!layout.isTablet || layout.sizeClass === 'compact') return BOTTOM_SHEET;
  const width = Math.max(0, layout.viewportWidth);
  const height = Math.max(0, layout.viewportHeight);
  const available = Math.max(0, width - FORM_SHEET_WINDOW_MARGIN * 2);
  return {
    kind: 'form',
    width: Math.min(FORM_SHEET_MAX_WIDTH, available),
    menuWidth: Math.min(MENU_CARD_MAX_WIDTH, available),
    maxHeight: Math.max(
      0,
      Math.min(
        Math.round(height * FORM_SHEET_MAX_HEIGHT_FRACTION),
        height - FORM_SHEET_WINDOW_MARGIN * 2,
      ),
    ),
    margin: FORM_SHEET_WINDOW_MARGIN,
    borderRadius: sheetRadius,
  };
}

export function useSheetPresentation(): SheetPresentation {
  const { isTablet, sizeClass, viewportWidth, viewportHeight } = useTabletLayout();
  return useMemo(
    () => getSheetPresentation({ isTablet, sizeClass, viewportWidth, viewportHeight }),
    [isTablet, sizeClass, viewportHeight, viewportWidth],
  );
}

export interface PickerSheetLayout {
  /** The dimmed area that closes the picker when pressed. */
  backdrop: ViewStyle;
  /** The press-swallowing wrapper around the surface. */
  panel: ViewStyle;
  /** The surface's shape and height limit; the caller adds its colours and padding. */
  surface: ViewStyle;
  supportedOrientations: ('portrait' | 'landscape')[] | undefined;
}

/**
 * Layout for a picker or a short form drawn in a plain Modal: a centred card on
 * a regular-width iPad window, the bottom sheet elsewhere. The bottom branch is
 * the sheet these surfaces always drew, so a phone is unchanged.
 */
export interface PickerSheetOptions {
  radius: number;
  /** A menu-width card for a list, or the form-sheet width for fields and setup. */
  card?: 'menu' | 'form';
  bottomMaxHeight?: DimensionValue;
}

export function pickerSheetLayout(
  presentation: SheetPresentation,
  { radius, card = 'menu', bottomMaxHeight }: PickerSheetOptions,
): PickerSheetLayout {
  if (presentation.kind === 'form') {
    return {
      backdrop: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: presentation.margin,
      },
      panel: { width: card === 'menu' ? presentation.menuWidth : presentation.width },
      surface: { borderRadius: radius, overflow: 'hidden', maxHeight: presentation.maxHeight },
      supportedOrientations: FORM_SHEET_ORIENTATIONS,
    };
  }
  return {
    backdrop: { flex: 1, justifyContent: 'flex-end' },
    panel: contentColumn('reading'),
    surface: {
      borderTopLeftRadius: radius,
      borderTopRightRadius: radius,
      ...(bottomMaxHeight === undefined ? null : { maxHeight: bottomMaxHeight }),
    },
    supportedOrientations: undefined,
  };
}

type FormSheetLaunch = () => void | Promise<void>;

interface FormSheetOptions {
  enabled: boolean;
  /** Receives a BottomSheet-shaped handle while `enabled`, so callers keep opening the sheet the same way. */
  ref: Ref<BottomSheet> | undefined;
  /**
   * The ref the sheet's own callers hold, when it is not `ref`. While the card
   * is shown it gets the card's handle directly, so an opening never goes
   * through the bottom sheet's handle and its state from before the resize.
   */
  forwardedRef?: Ref<BottomSheet> | undefined;
  onOpen?: () => void;
  onClose?: () => void;
}

export interface FormSheetController {
  visible: boolean;
  open: () => void;
  close: () => void;
  /**
   * Hides the card at once and runs `run` only after the modal is gone: UIKit
   * refuses to present a view controller while another is still dismissing,
   * and dismisses whatever a modal presented along with it, so a camera, file
   * picker or another Modal opened over the closing card would never show.
   */
  closeThen: (run: FormSheetLaunch) => void;
  /** Pass to the Modal's onDismiss. */
  onDismiss: () => void;
}

/**
 * Drives a form-sheet Modal for a sheet whose callers hold a BottomSheet ref.
 * A hidden Modal mounts nothing, so the handle lives here, always mounted, and
 * maps snapToIndex/expand to opening and close to closing.
 */
export function useFormSheet({
  enabled,
  ref,
  forwardedRef,
  onOpen,
  onClose,
}: FormSheetOptions): FormSheetController {
  const [visible, setVisible] = useState(false);
  const visibleRef = useRef(false);
  const callbacks = useRef({ onOpen, onClose });
  useEffect(() => {
    callbacks.current = { onOpen, onClose };
  });
  const pending = useRef<FormSheetLaunch | null>(null);

  const open = useCallback(() => {
    if (visibleRef.current) return;
    visibleRef.current = true;
    setVisible(true);
    callbacks.current.onOpen?.();
  }, []);

  const close = useCallback(() => {
    if (!visibleRef.current) return;
    visibleRef.current = false;
    setVisible(false);
    callbacks.current.onClose?.();
  }, []);

  const onDismiss = useCallback(() => {
    const run = pending.current;
    pending.current = null;
    if (run) void run();
  }, []);

  const closeThen = useCallback(
    (run: FormSheetLaunch) => {
      if (pending.current) return;
      if (!visibleRef.current) {
        void run();
        return;
      }
      pending.current = run;
      close();
      // onDismiss is iOS only; an Android dialog is gone once the hide commits.
      if (Platform.OS !== 'ios') setTimeout(onDismiss, 0);
    },
    [close, onDismiss],
  );

  const handle = useMemo(
    (): BottomSheet => ({
      snapToIndex: (index) => (index < 0 ? close() : open()),
      snapToPosition: () => open(),
      expand: () => open(),
      collapse: () => open(),
      close: () => close(),
      forceClose: () => close(),
    }),
    [close, open],
  );
  useImperativeHandle(enabled ? ref : undefined, () => handle, [handle]);
  useImperativeHandle(enabled ? forwardedRef : undefined, () => handle, [handle]);

  const wasEnabled = useRef(enabled);
  useEffect(() => {
    if (wasEnabled.current === enabled) return;
    wasEnabled.current = enabled;
    if (enabled) {
      // A bottom sheet taken out of the tree mid-way calls no onClose of its
      // own, so its open state is reset here or the screen stays marked as
      // covered by a sheet nobody can see.
      callbacks.current.onClose?.();
      return;
    }
    // A window resized to compact while the card is up hands back to the
    // bottom sheet closed, rather than leaving an invisible modal holding the
    // screen. A Modal taken out of the tree never reports its dismissal, so
    // whatever was waiting for it runs now instead of never.
    close();
    onDismiss();
  }, [close, enabled, onDismiss]);

  useEscapeKey(enabled && visible, close, 'close');

  return { visible: enabled && visible, open, close, closeThen, onDismiss };
}
