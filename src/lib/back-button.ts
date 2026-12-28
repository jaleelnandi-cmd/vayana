/**
 * Lets an overlay take the next press of the phone's back button. The app's own back handler asks
 * here first, and only goes home when nothing is open on top.
 */
let overlay: (() => void) | null = null;

export function claimBack(close: () => void) {
  overlay = close;
  return () => {
    if (overlay === close) overlay = null;
  };
}

export function closeOverlay(): boolean {
  const close = overlay;
  overlay = null;
  close?.();
  return close !== null;
}
