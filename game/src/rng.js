// rng.js — deterministic seeded random for DEAD ENGINE POST.
// Every island, thermal, route and stamp is generated from fixed seeds so the
// archipelago is identical on every load (and in every screenshot).

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
// Frame-rate independent smoothing (camera-systems rule: 1 - exp(-rate*dt)).
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const TAU = Math.PI * 2;

export function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

// Heading convention everywhere: radians, 0 = north (-y on the chart),
// clockwise positive, so compass degrees = heading * 180/pi mod 360.
export function headingVector(h) {
  return { x: Math.sin(h), y: -Math.cos(h) };
}
export function bearingTo(from, to) {
  return Math.atan2(to.x - from.x, -(to.y - from.y));
}
export function compassDeg(h) {
  const d = Math.round((h * 180) / Math.PI) % 360;
  return (d + 360) % 360;
}
export function fmtDeg(h) {
  return String(compassDeg(h)).padStart(3, '0') + '°';
}
