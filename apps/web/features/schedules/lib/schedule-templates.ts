import { MANAGED_CLOUD_SCHEDULE_TEMPLATES } from '@agiworkforce/cloud-contracts';
import {
  Bell,
  CalendarCheck,
  CalendarClock,
  FileSearch,
  FileText,
  Inbox,
  Lightbulb,
  type LucideIcon,
} from 'lucide-react';

import type { ScheduleDraft } from '../types';

export interface ScheduleTemplate {
  id: string;
  name: string;
  cadenceLabel: string;
  description: string;
  draft: Partial<ScheduleDraft>;
}

export const MONITOR_PAGE_TEMPLATE_ID = 'monitor-page';

/**
 * A monitor is decided by the server, which reads the page and compares it with
 * the last check, never by the model reading the page. It replaces the shared
 * "Monitor a topic" template here, which asked the model to judge whether
 * anything had changed on every run.
 */
const MONITOR_PAGE_TEMPLATE: ScheduleTemplate = {
  id: MONITOR_PAGE_TEMPLATE_ID,
  name: 'Monitor a page',
  cadenceLabel: 'Every hour',
  description: 'Check a page on a schedule and hear only when it has changed.',
  draft: {
    name: 'Monitor a page',
    prompt:
      'The page I watch has changed. Read it and tell me in a few lines what is new and whether it needs me. What I care about: [replace this with what to look for].',
    recurrence: 'interval',
    intervalValue: '1',
    intervalUnit: 'hours',
    monitor: true,
  },
};

export const SCHEDULE_TEMPLATES: readonly ScheduleTemplate[] = [
  ...MANAGED_CLOUD_SCHEDULE_TEMPLATES.filter((template) => template.id !== 'monitor-topic'),
  MONITOR_PAGE_TEMPLATE,
];

const TEMPLATE_ICONS: Readonly<Record<string, LucideIcon>> = {
  'weekly-review': FileText,
  'meeting-prep': CalendarCheck,
  'inbox-triage': Inbox,
  'content-ideas': Lightbulb,
  'daily-briefing': Bell,
  [MONITOR_PAGE_TEMPLATE_ID]: FileSearch,
};

export function scheduleTemplateIcon(templateId: string): LucideIcon {
  return TEMPLATE_ICONS[templateId] ?? CalendarClock;
}
