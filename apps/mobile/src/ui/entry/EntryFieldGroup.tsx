import { createContext, useContext, useRef, type ReactNode, type RefObject } from 'react';
import { View, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';
import type { FieldReveal } from '@/src/features/settings/personalization/personalizationFieldReveal';

type GroupRef = RefObject<ViewInstance | null>;

/** How a card scrolls what a person is typing in above the keyboard. */
export const EntryRevealContext = createContext<Pick<
  FieldReveal,
  'focusField' | 'blurField'
> | null>(null);

const EntryFieldGroupContext = createContext<GroupRef | null>(null);

export function useEntryFieldGroup(): GroupRef | null {
  return useContext(EntryFieldGroupContext);
}

/** A field with the button that sends it. An open keyboard never covers either of them. */
export function EntryFieldGroup({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const group = useRef<ViewInstance>(null);
  return (
    <View ref={group} collapsable={false} style={style}>
      <EntryFieldGroupContext.Provider value={group}>{children}</EntryFieldGroupContext.Provider>
    </View>
  );
}
