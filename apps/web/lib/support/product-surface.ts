import type { NextRequest } from 'next/server';
import {
  SUPPORT_PRODUCT_SURFACES,
  type DiagnosticSurface,
  type SupportProductSurface,
} from '@agiworkforce/cloud-contracts/support';

import { readSurfaceHint } from '@/lib/free-chat-surface-policy';

/**
 * Which app a customer wrote from, for the desk's context only (never an access decision).
 * Every reader answers null for a surface it cannot tell, so the desk says Unknown rather
 * than naming the wrong app.
 */

function named(surface: string): SupportProductSurface | null {
  return (SUPPORT_PRODUCT_SURFACES as readonly string[]).includes(surface)
    ? (surface as SupportProductSurface)
    : null;
}

/** The mobile app calls itself `mobile` and states its system separately. */
export function phoneSurface(platform: string | null | undefined): SupportProductSurface | null {
  const system = platform?.trim().toLowerCase() ?? '';
  if (/^(ios|ipados)\b/.test(system)) return 'ios';
  if (/^android\b/.test(system)) return 'android';
  return null;
}

export function productSurfaceOfDiagnostics(
  diagnostics: { surface: DiagnosticSurface; platform: string | null } | null | undefined,
): SupportProductSurface | null {
  if (!diagnostics) return null;
  switch (diagnostics.surface) {
    case 'mobile':
      return phoneSurface(diagnostics.platform);
    case 'extension-chrome':
      return 'chrome';
    case 'extension-vscode':
      return 'vscode';
    default:
      return named(diagnostics.surface);
  }
}

/**
 * The surface a request names in its own header. The mobile app names no system there, so
 * it is read from the networking stack each system's runtime puts in the user agent.
 */
export function productSurfaceOfRequest(request: NextRequest): SupportProductSurface | null {
  const hint = readSurfaceHint(request);
  if (!hint) return null;
  if (hint !== 'mobile') return named(hint);
  const userAgent = request.headers.get('user-agent')?.toLowerCase() ?? '';
  if (userAgent.includes('cfnetwork')) return 'ios';
  if (userAgent.includes('okhttp')) return 'android';
  return null;
}
