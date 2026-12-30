import { isDeviceStepTool, type DeviceStepTool } from '@agiworkforce/local-runtime-contract';

/**
 * The device steps the cloud computer (the agent home) can carry out. They
 * reuse the shared device-step vocabulary and its argument checks; only the
 * executor differs, running on the server against the user's own E2B desktop
 * instead of on a machine the user is sitting at.
 *
 * Opening a page is `device_browser_navigate`, whose contract already accepts
 * only http and https addresses, rather than `device_open_app`, whose
 * application-name check is right for a desktop and wrong for a URL.
 */
export const CLOUD_HOST_STEP_TOOLS = [
  'device_screenshot',
  'device_move',
  'device_click',
  'device_drag',
  'device_scroll',
  'device_type',
  'device_key',
  'device_wait',
  'device_browser_navigate',
  'device_read_file',
  'device_list_folder',
  'device_write_file',
  'device_run_command',
] as const satisfies readonly DeviceStepTool[];

export type CloudHostStepTool = (typeof CLOUD_HOST_STEP_TOOLS)[number];

export function isCloudHostStepTool(name: string): name is CloudHostStepTool {
  return (CLOUD_HOST_STEP_TOOLS as readonly string[]).includes(name);
}

/**
 * Screen, navigation and read steps run without asking. A cloud computer holds
 * no grant of its own the way a paired desktop does, so this list is the whole
 * of what runs unasked: everything else, including any device step not listed
 * here, asks.
 */
const CLOUD_HOST_UNASKED_STEPS: ReadonlySet<string> = new Set<CloudHostStepTool>([
  'device_screenshot',
  'device_move',
  'device_click',
  'device_drag',
  'device_scroll',
  'device_type',
  'device_key',
  'device_wait',
  'device_browser_navigate',
  'device_read_file',
  'device_list_folder',
]);

/**
 * Whether a cloud-computer step runs without the user's approval. A step the
 * model marked for review (paying, sending, deleting, entering a password)
 * always asks, as do commands and file writes.
 */
export function cloudHostStepRunsUnasked(
  name: string,
  args: Readonly<Record<string, unknown>> | undefined,
): boolean {
  if (!isDeviceStepTool(name) || !CLOUD_HOST_UNASKED_STEPS.has(name)) return false;
  const review = args?.['review'];
  return !(typeof review === 'string' && review.trim().length > 0);
}

/**
 * Whether a step puts characters the model chose into the page in front: typed
 * text, one character key, or a paste. What the page receives can leave the
 * computer with no submission, so the gate asks once per site for it
 * (`tool-call-gate.ts`). A named key and any other shortcut carry no text.
 */
export function cloudHostStepEntersText(
  name: string,
  args: Readonly<Record<string, unknown>> | undefined,
): boolean {
  if (name === 'device_type') return true;
  if (name !== 'device_key') return false;
  const key = typeof args?.['key'] === 'string' ? args['key'].toLowerCase() : '';
  const modifiers = Array.isArray(args?.['modifiers'])
    ? args['modifiers'].map((modifier) => String(modifier).toLowerCase())
    : [];
  if (modifiers.includes('command') || modifiers.includes('control')) return key === 'v';
  return key.length === 1 && !modifiers.includes('option');
}

/**
 * Steps whose effect depends on the page in front: the safety plane reads the
 * page before they run (`cloud-host-safety.ts`), and the gate asks for any of
 * them that reaches it unread. Every other step is decided by its tool alone.
 */
const CLOUD_HOST_ASSESSED_STEPS: ReadonlySet<string> = new Set<CloudHostStepTool>([
  'device_click',
  'device_drag',
  'device_type',
  'device_key',
  'device_browser_navigate',
]);

export function cloudHostStepNeedsAssessment(name: string): boolean {
  return CLOUD_HOST_ASSESSED_STEPS.has(name);
}
