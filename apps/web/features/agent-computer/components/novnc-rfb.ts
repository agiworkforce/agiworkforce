import type { ConnectRfb } from '../lib/agent-computer-controller';

/**
 * Connects noVNC's RFB client to the computer's websocket. The library reads
 * `window` and the canvas at import time, so it is loaded in the browser only,
 * when a view opens. The password goes straight into the client's credentials
 * and is not kept here.
 */
export const connectNoVnc: ConnectRfb = async (target, options) => {
  const { default: RFB } = await import('@novnc/novnc');
  const rfb = new RFB(target, options.url, { credentials: { password: options.password } });
  rfb.viewOnly = options.viewOnly;
  rfb.scaleViewport = true;
  rfb.resizeSession = false;
  rfb.focusOnClick = !options.viewOnly;
  rfb.addEventListener('connect', options.onConnect);
  rfb.addEventListener('disconnect', options.onDisconnect);
  return {
    disconnect: () => {
      rfb.removeEventListener('connect', options.onConnect);
      rfb.removeEventListener('disconnect', options.onDisconnect);
      rfb.disconnect();
    },
    focus: () => rfb.focus({ preventScroll: true }),
  };
};
