import { createContext } from 'react';
import { chatTypography } from '@/src/ui/theme/tokens';
import type { InlineTextMetrics } from '@/src/features/chat/utils/inlineViewPlacement';

// The text an inline formula is set in: chat body text unless a table cell, footnote or heading
// around it provides its own size.
export const InlineTextMetricsContext = createContext<InlineTextMetrics>(chatTypography.body);
