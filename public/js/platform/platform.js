// Platform adapters: the one place where iPhone and Android behave differently.
// When the app is later wrapped natively (Capacitor), swap these for native plugins
// (Haptics, KeepAwake, background audio) and nothing else has to change.

const ua = navigator.userAgent || '';
export const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isAndroid = /Android/i.test(ua);
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
export const platformName = isIOS ? 'ios' : isAndroid ? 'android' : 'desktop';

// ---------- Haptics ----------
// Android: Vibration API. iOS Safari has no Vibration API; on iOS 18+ toggling a
// native switch control produces a system haptic tick, which we use as a fallback.
let iosSwitch = null;
function iosTick() {
  try {
    if (!iosSwitch) {
      const label = document.createElement('label');
      label.setAttribute('aria-hidden', 'true');
      label.style.cssText = 'position:fixed;left:-100px;top:-100px;opacity:0;pointer-events:none';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      label.appendChild(input);
      document.body.appendChild(label);
      iosSwitch = label;
    }
    iosSwitch.click();
  } catch {}
}
const PATTERNS = { tap: [8], tick: [18], target: [60, 80, 60], done: [80, 60, 80, 60, 220], error: [30, 40, 30] };
export function haptic(kind = 'tick') {
  if (navigator.vibrate) { navigator.vibrate(PATTERNS[kind] || PATTERNS.tick); return; }
  if (isIOS) {
    const n = kind === 'target' ? 2 : kind === 'done' ? 3 : 1;
    for (let i = 0; i < n; i++) setTimeout(iosTick, i * 140);
  }
}

// ---------- Chime (works everywhere, and is the main feedback on iPhone) ----------
let chimeCtx = null;
export function chime(kind = 'tick', ctx = null) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const c = ctx || (chimeCtx ||= new AC());
    if (c.state === 'suspended') c.resume();
    const notes = kind === 'done' ? [659.25, 783.99, 987.77] : kind === 'target' ? [659.25, 987.77] : [880];
    const t0 = c.currentTime + 0.02;
    notes.forEach((f, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = f;
      const t = t0 + i * 0.16, vol = kind === 'tick' ? 0.05 : 0.11;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g); g.connect(c.destination);
      o.start(t); o.stop(t + 0.55);
    });
    return 120 + notes.length * 160 + 400; // ms the mic should ignore
  } catch { return 0; }
}

// ---------- Keep the screen awake while listening ----------
// iOS pauses the microphone when the screen locks or the app goes to the background.
let lock = null, wantLock = false;
export async function keepAwake(on) {
  wantLock = on;
  try {
    if (on && 'wakeLock' in navigator && !lock) {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } else if (!on && lock) { await lock.release(); lock = null; }
  } catch { lock = null; }
  return !!lock;
}
export const wakeLockSupported = () => 'wakeLock' in navigator;
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wantLock) keepAwake(true); });

// ---------- Install ----------
let deferredPrompt = null;
const installListeners = new Set();
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; installListeners.forEach((f) => f(true)); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; installListeners.forEach((f) => f(false)); });
export const onInstallAvailable = (f) => { installListeners.add(f); if (deferredPrompt) f(true); };
export const canPromptInstall = () => !!deferredPrompt;
export async function promptInstall() {
  if (!deferredPrompt) return false;
  deferredPrompt.prompt();
  const r = await deferredPrompt.userChoice;
  deferredPrompt = null;
  return r.outcome === 'accepted';
}
