// The iPhone app (Capacitor, ios/) runs these same files. On the website NATIVE is false and none of this does
// anything. In the app, taps and moves get a haptic: light for picking up a tile, firmer for setting tiles down
// (a discard or a call), and a success buzz when you win.
const C = window.Capacitor;
export const NATIVE = !!(C && C.isNativePlatform && C.isNativePlatform());
const HAPTICS = NATIVE && C.registerPlugin ? C.registerPlugin("Haptics") : null;

export function haptic(kind = "light") {
  if (!HAPTICS) return;
  const p = kind === "win" ? HAPTICS.notification({ type: "SUCCESS" }) : HAPTICS.impact({ style: kind === "firm" ? "MEDIUM" : "LIGHT" });
  p.catch(() => { /* no haptics on this device */ });
}
