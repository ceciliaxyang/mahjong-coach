// Springs: motion with momentum, instead of a fixed duration and curve. A spring pulls a value towards its target
// and friction (damping) slows it; it starts with whatever speed the value already has (a flick of the finger, or a
// move that was interrupted), so chained moves flow on rather than restarting from a standstill.
//
// spring({ from, to, velocity, stiffness, damping, onUpdate, onDone }) runs one on animation frames and returns
// { stop(), retarget(to), value, velocity }. springEasing(...) samples a spring into a CSS linear() curve, so plain
// CSS transitions can move like a spring too (see --spring and --ease in style.css).

const STEP = 1 / 240;  // fixed physics step (seconds), so the motion is the same at 60 or 120 frames a second

/* Advance a spring by dt seconds. Stiffness and damping are per unit of mass. */
function step(s, dt) {
  for (let t = 0; t < dt; t += STEP) {
    const h = Math.min(STEP, dt - t);
    const a = -s.stiffness * (s.value - s.to) - s.damping * s.velocity;
    s.velocity += a * h;
    s.value += s.velocity * h;
  }
}

export function spring({ from, to, velocity = 0, stiffness = 380, damping = 34, precision = 0.1, onUpdate, onDone }) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const s = { value: from, to, velocity, stiffness, damping, raf: 0, done: false };
  const finish = () => {
    s.done = true; s.value = s.to; s.velocity = 0;
    onUpdate?.(s.value, 0);
    onDone?.(s.value);
  };
  if (reduced) { finish(); return { stop() {}, retarget() {}, get value() { return s.value; }, get velocity() { return 0; } }; }
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);  // a long pause (a hidden tab) doesn't become one huge step
    last = now;
    step(s, dt);
    if (Math.abs(s.value - s.to) < precision && Math.abs(s.velocity) < precision * 10) return finish();
    onUpdate?.(s.value, s.velocity);
    s.raf = requestAnimationFrame(frame);
  };
  s.raf = requestAnimationFrame(frame);
  return {
    stop() { cancelAnimationFrame(s.raf); s.done = true; },
    retarget(to) { s.to = to; },
    get value() { return s.value; },
    get velocity() { return s.velocity; },
  };
}

/* A spring from 0 to 1 as a CSS linear() easing. dampingRatio 1 settles without overshoot; below 1 it overshoots and
   settles back. The curve is stretched so the spring has settled by the end of the transition's duration. */
export function springEasing(dampingRatio = 1, points = 40) {
  const stiffness = 170, damping = 2 * Math.sqrt(stiffness) * dampingRatio;
  const s = { value: 0, to: 1, velocity: 0, stiffness, damping };
  // how long it takes to settle (within 0.1%)
  let settle = 0;
  const probe = { ...s };
  for (let t = 0; t < 5; t += 0.01) { step(probe, 0.01); if (Math.abs(probe.value - 1) > 0.001 || Math.abs(probe.velocity) > 0.01) settle = t + 0.01; }
  const out = [];
  for (let i = 0; i <= points; i++) {
    if (i) step(s, settle / points);
    out.push(i === points ? 1 : +s.value.toFixed(4));
  }
  return `linear(${out.join(", ")})`;
}
