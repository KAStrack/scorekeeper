// Keep the screen on while wanted. The browser drops the lock whenever the
// page is hidden, so it is requested again when the page comes back.
//
// Requests are asynchronous and the app asks on every render, so only one
// request is ever in flight, and a lock that arrives after it stopped being
// wanted is released straight away. Otherwise extra locks could be granted
// that nothing keeps track of, and the screen would stay on after
// "Keep screen on" is turned off or the game ends.
let sentinel = null;
let pending = false;
let wanted = false;

async function acquire() {
  if (!('wakeLock' in navigator) || sentinel || pending || document.visibilityState !== 'visible') return;
  pending = true;
  let lock = null;
  try {
    lock = await navigator.wakeLock.request('screen');
  } catch {
    lock = null;
  } finally {
    pending = false;
  }
  if (!lock) return;
  if (!wanted) { lock.release().catch(() => {}); return; }
  sentinel = lock;
  lock.addEventListener('release', () => { if (sentinel === lock) sentinel = null; });
}

function release() {
  if (sentinel) { sentinel.release().catch(() => {}); sentinel = null; }
}

export function setKeepAwake(on) {
  wanted = on;
  if (on) acquire(); else release();
}

export const wakeLockSupported = () => 'wakeLock' in navigator;

document.addEventListener('visibilitychange', () => {
  if (wanted && document.visibilityState === 'visible') acquire();
});
