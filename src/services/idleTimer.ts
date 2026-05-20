const EVENTS = ['mousemove', 'mousedown', 'click', 'keydown', 'scroll', 'touchstart', 'wheel'];
let timer: ReturnType<typeof setTimeout> | null = null;
let timeoutMs = 0;
let onIdleCallback: (() => void) | null = null;
let listenersAttached = false;

function handleActivity() {
  if (timer) clearTimeout(timer);
  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      onIdleCallback?.();
    }, timeoutMs);
  }
}

function attachListeners() {
  if (listenersAttached) return;
  EVENTS.forEach(ev => window.addEventListener(ev, handleActivity, { passive: true }));
  listenersAttached = true;
}

function detachListeners() {
  if (!listenersAttached) return;
  EVENTS.forEach(ev => window.removeEventListener(ev, handleActivity));
  listenersAttached = false;
}

export function startIdleTimer(minutes: number, onIdle: () => void) {
  stopIdleTimer();
  timeoutMs = minutes * 60 * 1000;
  onIdleCallback = onIdle;
  if (timeoutMs > 0) {
    attachListeners();
    handleActivity();
  }
}

export function stopIdleTimer() {
  if (timer) clearTimeout(timer);
  timer = null;
  timeoutMs = 0;
  onIdleCallback = null;
  detachListeners();
}

export function resetIdleTimer() {
  if (timeoutMs > 0) {
    handleActivity();
  }
}
