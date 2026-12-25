export function installTouchGuard(root: HTMLElement): () => void {
  const preventDefault = (e: Event) => {
    e.preventDefault();
  };

  let lastTouchEnd = 0;
  const preventDoubleTapZoom = (e: TouchEvent) => {
    const now = Date.now();
    if (now - lastTouchEnd <= 280) {
      e.preventDefault();
    }
    lastTouchEnd = now;
  };

  root.addEventListener('contextmenu', preventDefault);
  root.addEventListener('gesturestart', preventDefault);
  root.addEventListener('touchend', preventDoubleTapZoom, { passive: false });

  return () => {
    root.removeEventListener('contextmenu', preventDefault);
    root.removeEventListener('gesturestart', preventDefault);
    root.removeEventListener('touchend', preventDoubleTapZoom);
  };
}
