import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import {
  ScrollView as NativeScrollView,
  type LayoutChangeEvent,
  type ScrollViewProps,
  type ScrollViewInstance,
} from 'react-native';
import { ScrollView, type NativeGesture } from 'react-native-gesture-handler';

export type RegisterSideScroller = (gesture: NativeGesture) => () => void;

export const SideScrollerRegistry = createContext<RegisterSideScroller | null>(null);

export type SideScrollerProps = Omit<ScrollViewProps, 'horizontal'> & {
  children: ReactNode;
  ref?: Ref<ScrollViewInstance>;
};

/**
 * A sideways scroller inside a chat answer. While its content is wider than
 * its frame, the row's swipe-to-reply waits for it, so a drag that starts on
 * it scrolls it. Outside a swipeable row it is a plain scroller.
 */
export function SideScroller(scrollerProps: SideScrollerProps) {
  const { children, onLayout, onContentSizeChange, ...props } = scrollerProps;
  const register = useContext(SideScrollerRegistry);
  const [scrollGesture, setScrollGesture] = useState<NativeGesture | null>(null);
  const [frameWidth, setFrameWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const overflows = frameWidth > 0 && contentWidth > frameWidth + 1;

  useEffect(
    () => (register && overflows && scrollGesture ? register(scrollGesture) : undefined),
    [register, overflows, scrollGesture],
  );

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      setFrameWidth(event.nativeEvent.layout.width);
      onLayout?.(event);
    },
    [onLayout],
  );
  const handleContentSizeChange = useCallback(
    (width: number, height: number) => {
      setContentWidth(width);
      onContentSizeChange?.(width, height);
    },
    [onContentSizeChange],
  );

  if (!register) return <NativeScrollView horizontal {...scrollerProps} />;

  return (
    <ScrollView
      horizontal
      alwaysBounceHorizontal={false}
      onLayout={handleLayout}
      onContentSizeChange={handleContentSizeChange}
      onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER={setScrollGesture}
      {...props}
    >
      {children}
    </ScrollView>
  );
}
