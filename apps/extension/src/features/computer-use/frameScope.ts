import { BLOCKED_FRAME_MESSAGE } from './blockedFrames';

/**
 * A frame of the page that this extension's own same-origin reader cannot see into: a document from
 * another origin inside the page (an embedded application form, a booking widget). It is read and
 * acted on through its own isolated world, in the debugger session that hosts it: the tab's own
 * session for a frame Chrome keeps in the page's process, a flat child session for an out-of-process
 * frame. `loaderId` stamps the document: a frame that navigated (a form's next step) is another
 * document, and element numbers read from the old one are stale.
 */
export interface FrameRef {
  readonly frameId: string;
  readonly loaderId: string;
  readonly url: string;
  readonly origin: string;
  /** 1 for a frame of the top page, 2 for a frame inside that one, up to {@link MAX_FRAME_DEPTH}. */
  readonly depth: number;
  readonly parentFrameId: string;
  /** The flat debugger session of an out-of-process frame; absent for a frame in the page's process. */
  readonly sessionId?: string;
}

/** How deep frames inside frames are followed. */
export const MAX_FRAME_DEPTH = 3;
/** How many frames one page read starts a reader in. */
export const MAX_FRAMES_PER_READ = 10;

/** What a frame is admitted for: reading its controls and text, or acting in it. */
export type FrameUse = 'read' | 'act';

/**
 * Admits a frame's origin under the same site rules as a top-level page, for the running task.
 * Resolves when the frame may be used; throws, in the rule's own words, when it may not.
 */
export type FrameAdmission = (url: string, use: FrameUse, signal?: AbortSignal) => Promise<void>;

export interface TreeFrame {
  readonly frameId: string;
  readonly loaderId: string;
  readonly url: string;
  readonly origin: string;
  readonly parentFrameId: string;
  readonly depth: number;
}

interface FrameTreeNode {
  frame?: {
    id?: unknown;
    loaderId?: unknown;
    url?: unknown;
    urlFragment?: unknown;
    securityOrigin?: unknown;
  };
  childFrames?: unknown;
}

/**
 * Every frame of a `Page.getFrameTree` answer below its root, with its depth and parent, document
 * order, at most {@link MAX_FRAME_DEPTH} deep. A frame without an id or a loader is left out, and so
 * is everything inside it.
 */
export function framesBelowRoot(tree: unknown, baseDepth = 0): TreeFrame[] {
  const found: TreeFrame[] = [];
  const walk = (node: FrameTreeNode, parentFrameId: string, depth: number): void => {
    if (depth > MAX_FRAME_DEPTH || found.length > 200 || !Array.isArray(node.childFrames)) return;
    for (const child of node.childFrames as FrameTreeNode[]) {
      const frame = child?.frame;
      if (
        !frame ||
        typeof frame.id !== 'string' ||
        !frame.id ||
        typeof frame.loaderId !== 'string' ||
        !frame.loaderId ||
        typeof frame.url !== 'string'
      )
        continue;
      found.push({
        frameId: frame.id,
        loaderId: frame.loaderId,
        url: frame.url,
        origin: typeof frame.securityOrigin === 'string' ? frame.securityOrigin : '',
        parentFrameId,
        depth,
      });
      walk(child, frame.id, depth + 1);
    }
  };
  const root = (tree as { frameTree?: FrameTreeNode } | undefined)?.frameTree;
  const rootId = root?.frame?.id;
  if (root && typeof rootId === 'string') walk(root, rootId, baseDepth + 1);
  return found;
}

/** The frame with this id in a `Page.getFrameTree` answer, root included, with its loader. */
export function frameInTree(
  tree: unknown,
  frameId: string,
): { readonly loaderId: string; readonly url: string } | null {
  const walk = (
    node: FrameTreeNode | undefined,
    depth: number,
  ): { loaderId: string; url: string } | null => {
    if (!node || depth > 12) return null;
    const frame = node.frame;
    if (
      frame?.id === frameId &&
      typeof frame.loaderId === 'string' &&
      typeof frame.url === 'string'
    )
      return { loaderId: frame.loaderId, url: frame.url };
    if (!Array.isArray(node.childFrames)) return null;
    for (const child of node.childFrames as FrameTreeNode[]) {
      const hit = walk(child, depth + 1);
      if (hit) return hit;
    }
    return null;
  };
  return walk((tree as { frameTree?: FrameTreeNode } | undefined)?.frameTree, 0);
}

/** The http(s) origin of an address, or null for any other scheme. */
export function httpOriginOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.origin : null;
  } catch {
    return null;
  }
}

/**
 * A payment processor's own hosted card fields. They are the person's to fill: never read past their
 * labels, never typed into, and the page is handed over as it is for any card field.
 */
const PAYMENT_PROCESSOR_HOST =
  /(^|\.)(stripe\.com|stripe\.network|braintreegateway\.com|braintree-api\.com|adyen\.com|adyenpayments\.com|squareup\.com|squarecdn\.com|checkout\.com|razorpay\.com|authorize\.net|mollie\.com|worldpay\.com|cybersource\.com|paypal\.com|paypalobjects\.com|shopifycs\.com|paddle\.com|klarna\.com|recurly\.com|chargebee\.com|bluesnap\.com|payu\.com|paystack\.co|flutterwave\.com)$/iu;

/** A human-verification challenge: it exists to be completed by a person, so it is never automated. */
const CHALLENGE_HOST =
  /(^|\.)(recaptcha\.net|hcaptcha\.com|challenges\.cloudflare\.com|arkoselabs\.com|funcaptcha\.com|geetest\.com|captcha-delivery\.com|datadome\.co|px-cloud\.net|perimeterx\.net|px-captcha\.com|humansecurity\.com|awswaf\.com)$/iu;

export const PAYMENT_FRAME_MESSAGE =
  'This part of the page is a payment provider’s card form. AGI does not read or type card details; the person fills it in.';
export const CHALLENGE_FRAME_MESSAGE =
  'This part of the page is a human-verification check, which the person completes themselves.';

/** Why a frame is never read or acted on whatever the site rules say, or null. */
export function frameKindRefusal(url: string): string | null {
  let host: string;
  let path: string;
  try {
    const parsed = new URL(url);
    // A fully qualified name ("js.stripe.com.") is the same host.
    host = parsed.hostname.replace(/\.+$/u, '');
    path = parsed.pathname;
  } catch {
    return BLOCKED_FRAME_MESSAGE;
  }
  if (PAYMENT_PROCESSOR_HOST.test(host)) return PAYMENT_FRAME_MESSAGE;
  if (
    CHALLENGE_HOST.test(host) ||
    (/(^|\.)google\.com$/iu.test(host) && /^\/recaptcha\//iu.test(path))
  )
    return CHALLENGE_FRAME_MESSAGE;
  return null;
}
