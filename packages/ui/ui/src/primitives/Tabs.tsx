'use client';

import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '../cn';

const Tabs = TabsPrimitive.Root;

/** One look for every row of tabs: words, and a grey fill under the chosen one. */
export const TAB_LIST_CLASS = 'inline-flex min-h-10 items-center gap-1 text-muted-foreground';

const TAB_CLASS =
  'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 pointer-coarse:h-11';
const TAB_REST_CLASS = 'text-muted-foreground hover:bg-accent hover:text-foreground';
const TAB_CHOSEN_CLASS = 'bg-[var(--chat-surface-selected)] text-foreground';

export function tabClass(chosen: boolean): string {
  return cn(TAB_CLASS, chosen ? TAB_CHOSEN_CLASS : TAB_REST_CLASS);
}

interface TabsListProps extends React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> {
  ref?: React.Ref<React.ElementRef<typeof TabsPrimitive.List>>;
}

function TabsList({ className, ref, ...props }: TabsListProps) {
  return <TabsPrimitive.List ref={ref} className={cn(TAB_LIST_CLASS, className)} {...props} />;
}
TabsList.displayName = TabsPrimitive.List.displayName;

interface TabsTriggerProps extends React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> {
  ref?: React.Ref<React.ElementRef<typeof TabsPrimitive.Trigger>>;
}

function TabsTrigger({ className, ref, ...props }: TabsTriggerProps) {
  return (
    <TabsPrimitive.Trigger
      ref={ref}
      className={cn(
        TAB_CLASS,
        TAB_REST_CLASS,
        'data-[state=active]:bg-[var(--chat-surface-selected)] data-[state=active]:text-foreground',
        className,
      )}
      {...props}
    />
  );
}
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

interface TabsContentProps extends React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content> {
  ref?: React.Ref<React.ElementRef<typeof TabsPrimitive.Content>>;
}

function TabsContent({ className, ref, ...props }: TabsContentProps) {
  return (
    <TabsPrimitive.Content
      ref={ref}
      className={cn(
        'mt-2 ring-offset-background focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        className,
      )}
      {...props}
    />
  );
}
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
