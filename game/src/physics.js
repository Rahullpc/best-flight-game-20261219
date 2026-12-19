// physics.js — dead-engine glide physics for DEAD ENGINE POST.
// No throttle exists: pitch trades speed for height, the polar curve decides
// the sink, and the only way up is a thermal column. Pure functions over a
// plain state object so the same code is unit-tested headlessly.

import { THERMALS, ISLANDS, groundHeight } from './world.js';
import { FRONTS, CARGOES } from './routes.js';
import { clamp, wrapAngle, headingVector } from './rng.js';

export const PLANE = {
  bestGlideSpeed: 24,   // m/s, flattest glide
  minSink: 0.92,        // m/s at best glide, empty
  stallSpeed: 15.5,     // m/s, empty; cargo raises it
  maxSpeed: 52,
  turnRate: 0.62,       // rad/s at full bank, best glide
};

export function stallSpeedFor(cargoKg) {
  return PLANE.stallSpeed + cargoKg * 0.045;
}

// Sink rate from the glide polar: a parabola around best-glide speed,
// worsened by cargo weight and by the load factor of a banked turn.
export function sinkRate(speed, bank, cargoKg) {
  const dv = speed - PLANE.bestGlideSpeed;
  const polar = PLANE.minSink + dv * dv * 0.0038 + (speed > 40 ? (speed - 40) * 0.05 : 0);
  const load = 1 / Math.max(0.45, Math.cos(bank));
  return polar * (1 + cargoKg * 0.004) * (0.72 + 0.28 * load * load);
}

// How much a front presses on the sky at a point: rain and storm crush
// thermals, a sunset front feeds them. Returns lift multiplier + wind.
export function frontEffect(x, y, fronts, stormShift) {
  let liftMul = 1, windX = 0, windY = 0, fog = 0, rain = 0, worst = null;
  for (const f of fronts) {
    const dx = x - f.x, dy = y - f.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > f.radius) continue;
    const t = 1 - d / f.radius; // 1 at the heart of the front
    const power = stormShift ? 1.45 : 1;
    if (f.kind === 'rain') { liftMul *= 1 - 0.45 * t * power; rain = Math.max(rain, t); }
    if (f.kind === 'storm') { liftMul *= 1 - 0.62 * t * power; rain = Math.max(rain, t); fog = Math.max(fog, t * 0.5); }
    if (f.kind === 'fog') { fog = Math.max(fog, t); liftMul *= 1 - 0.2 * t; }
    if (f.kind === 'sunset') { liftMul *= 1 + 0.35 * t; }
    if (f.kind === 'crosswind' || f.kind === 'storm') {
      windX += Math.sin(f.windDir) * f.wind * t * power;
      windY += -Math.cos(f.windDir) * f.wind * t * power;
    }
    if (!worst || t > worst.t) worst = { front: f, t };
  }
  return { liftMul: clamp(liftMul, 0.15, 1.6), windX, windY, fog, rain, worst };
}

// Lift at a point: strongest thermal wins, shaped by distance to its core
// and fading near the column top. Sleeping columns give nothing until a
// front's edge wakes them (liftMul above 1 from a sunset front).
export function thermalLift(x, y, alt, liftMul) {
  let best = 0, bestThermal = null;
  for (const th of THERMALS) {
    const dx = x - th.x, dy = y - th.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > th.radius * th.radius) continue;
    if (alt > th.top) continue;
    if (th.sleeping && liftMul <= 1.02) continue;
    const core = 1 - d2 / (th.radius * th.radius);
    const topFade = clamp((th.top - alt) / 350, 0, 1);
    const lift = th.strength * core * topFade * liftMul;
    if (lift > best) { best = lift; bestThermal = th; }
  }
  return { lift: best, thermal: bestThermal };
}

export function nearestThermal(x, y, alt) {
  let best = null, bestScore = Infinity;
  for (const th of THERMALS) {
    if (th.sleeping) continue;
    const dx = x - th.x, dy = y - th.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    const score = d - th.strength * 220;
    if (score < bestScore) { bestScore = score; best = { thermal: th, dist: d }; }
  }
  return best;
}

// One physics step. input: {bank -1..1, pitch -1..1 (1 = nose up), flare bool}
export function stepFlight(s, input, dt, env) {
  const cargo = CARGOES[s.cargoId] || { kg: 0 };
  const stall = stallSpeedFor(cargo.kg);

  // Bank eases toward the stick; turn rate grows with bank, shrinks with speed.
  const targetBank = clamp(input.bank, -1, 1) * 0.85;
  s.bank += (targetBank - s.bank) * Math.min(1, dt * 3.2);
  const turn = Math.sin(s.bank) * PLANE.turnRate * (PLANE.bestGlideSpeed / Math.max(14, s.speed));
  s.heading = wrapAngle(s.heading + turn * dt);

  // Pitch sets the speed the glide settles to; the plane chases it, trading
  // height for speed and back. Flare bleeds speed for the touchdown.
  let targetSpeed = PLANE.bestGlideSpeed - clamp(input.pitch, -1, 1) * 9;
  if (input.flare) targetSpeed = Math.min(targetSpeed, stall + 2.5);
  const accel = (targetSpeed - s.speed) * 0.55;
  s.speed = clamp(s.speed + accel * dt, 8, PLANE.maxSpeed);
  s.pitchVis += ((clamp(input.pitch, -1, 1) * 0.5 + (s.stalled ? -0.7 : 0)) - s.pitchVis) * Math.min(1, dt * 4);

  // Stall: too slow, the nose drops, sink spikes, speed rebuilds in the dive.
  s.stalled = s.speed < stall;
  let sink = sinkRate(s.speed, s.bank, cargo.kg);
  if (s.stalled) {
    sink += (stall - s.speed) * 0.55;
    s.speed += (stall - s.speed) * dt * 1.4; // nose-down recovery
  }

  const fx = frontEffect(s.x, s.y, env.fronts, env.stormShift);
  const th = thermalLift(s.x, s.y, s.alt, fx.liftMul);
  s.lift = th.lift;
  s.thermal = th.thermal;
  s.front = fx;
  s.vario = th.lift - sink;
  // Pitching up converts speed into a brief climb; diving pays it back.
  const zoom = clamp((PLANE.bestGlideSpeed - s.speed) * 0.06, -1.2, 1.4) * Math.max(0, input.pitch);
  s.alt += (s.vario + zoom) * dt;

  const v = headingVector(s.heading);
  s.x += (v.x * s.speed + fx.windX) * dt;
  s.y += (v.y * s.speed + fx.windY) * dt;
  s.ground = groundHeight(s.x, s.y);
  s.agl = s.alt - s.ground;
  return s;
}

// Judge a touchdown on an island strip. Returns null while still airborne
// over the island, else {grade, score, cargoDamage, reason}.
export function judgeLanding(s, island) {
  const dx = s.x - island.x, dy = s.y - island.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const overIsland = dist < island.radius * 0.95;
  if (!overIsland || s.agl > 6) return null;
  const align = Math.abs(wrapAngle(s.heading - island.runwayHeading));
  const align2 = Math.min(align, Math.abs(Math.PI - align)); // either direction
  const cargo = CARGOES[s.cargoId] || { kg: 0, fragile: 0 };
  let grade, score, damage = 0;
  if (s.vario < -5.2 || s.speed > 44) {
    grade = 'CRASH'; score = 0; damage = 2;
  } else if (align2 > 1.15 && s.speed > 30) {
    grade = 'GROUND LOOP'; score = 15; damage = 1;
  } else if (s.vario > -1.1 && align2 < 0.35 && s.speed < 30) {
    grade = 'GREASED'; score = 100;
  } else if (s.vario > -2.4 && align2 < 0.7) {
    grade = 'FIRM'; score = 70; damage = cargo.fragile === 2 ? 1 : 0;
  } else {
    grade = 'HARD'; score = 38; damage = cargo.fragile >= 1 ? 1 : 0;
  }
  return {
    grade, score, cargoDamage: damage,
    alignDeg: Math.round((align2 * 180) / Math.PI),
    sinkAtTouch: Math.round(s.vario * 10) / 10,
    speedAtTouch: Math.round(s.speed * 1.944),
  };
}

// Ring gates strung along a route: pass through for time and points.
export function routeRings(route) {
  const from = ISLANDS[route.from], to = ISLANDS[route.to];
  const rings = [];
  for (let i = 0; i < route.rings; i++) {
    const t = (i + 1) / (route.rings + 1);
    // Rings bow off the straight line so the pilot must plan a thermal chain.
    const bow = Math.sin(t * Math.PI) * 1400 * (route.id % 2 ? 1 : -1);
    const dx = to.x - from.x, dy = to.y - from.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    rings.push({
      x: from.x + dx * t + (-dy / len) * bow,
      y: from.y + dy * t + (dx / len) * bow,
      alt: 520 + Math.round(Math.sin(t * Math.PI) * 480),
      radius: 150,
      taken: false,
    });
  }
  return rings;
}
