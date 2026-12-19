// main.js — DEAD ENGINE POST game state, input and loop.
// Your engine is dead; the thermals are your only throttle. Fly 48 mail
// routes between 24 island airstrips, ride 96 thermal columns, thread the
// rings, mind 12 weather fronts and 36 cargoes, collect 60 stamps.

import { ISLANDS, THERMALS, groundHeight } from './world.js';
import { ROUTES, CARGOES, FRONTS, STAMPS } from './routes.js';
import { stepFlight, judgeLanding, routeRings, nearestThermal, thermalLift, sinkRate, frontEffect } from './physics.js';
import { render, UI, W, H } from './render.js';
import { PostAudio } from './audio.js';
import { clamp, bearingTo, wrapAngle } from './rng.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = new PostAudio();

const save = (() => {
  try { return JSON.parse(localStorage.getItem('dead-engine-post') || '{}'); }
  catch { return {}; }
})();

const game = {
  screen: 'title', // title | map | flight | result
  mode: 'campaign',
  camera: 'chase',
  paused: false,
  time: 0,
  selectedRoute: save.campaignIndex || 0,
  campaignIndex: save.campaignIndex || 0,
  stamps: new Set(save.stamps || []),
  banked: save.banked || 0,
  fronts: FRONTS.map((f) => ({ ...f })),
  route: null,
  rings: [],
  routeTime: 0,
  message: '',
  messageUntil: 0,
  result: null,
  nearest: null,
  shot: null,
  flight: freshFlight(),
  stats: { thermalsUsed: new Set(), stallRecovered: false, wasStalled: false, maxAlt: 0 },
};

function freshFlight() {
  return {
    x: ISLANDS[0].x, y: ISLANDS[0].y, alt: 820, heading: 0.8, speed: 25,
    bank: 0, pitchVis: 0, vario: 0, lift: 0, thermal: null, front: null,
    stalled: false, ground: 0, agl: 820, cargoId: 0,
  };
}

function persist() {
  try {
    localStorage.setItem('dead-engine-post', JSON.stringify({
      stamps: [...game.stamps], banked: game.banked, campaignIndex: game.campaignIndex,
    }));
  } catch { /* private mode: the post still flies */ }
}

function say(msg, seconds = 3.2) {
  game.message = msg;
  game.messageUntil = game.time + seconds;
  statusEl.textContent = msg;
}

function awardStamp(id, fresh) {
  if (id >= 0 && id < STAMPS.length && !game.stamps.has(id)) {
    game.stamps.add(id);
    fresh.push(id);
  }
}

function startRoute(routeId) {
  const route = ROUTES[routeId];
  game.route = route;
  game.rings = routeRings(route);
  game.routeTime = 0;
  game.result = null;
  game.paused = false;
  game.stats = { thermalsUsed: new Set(), stallRecovered: false, wasStalled: false, maxAlt: 0 };
  const from = ISLANDS[route.from];
  const firstRing = game.rings[0];
  game.flight = {
    ...freshFlight(),
    x: from.x, y: from.y,
    alt: from.elevation + 680,
    heading: bearingTo(from, firstRing),
    speed: 25.5,
    cargoId: route.cargo,
  };
  if (game.mode === 'storm') {
    // Night shift: drag two fronts onto the route so the sky fights back.
    const to = ISLANDS[route.to];
    game.fronts[0].x = (from.x + to.x) / 2; game.fronts[0].y = (from.y + to.y) / 2;
    game.fronts[5].x = from.x + (to.x - from.x) * 0.72;
    game.fronts[5].y = from.y + (to.y - from.y) * 0.72;
  }
  game.screen = 'flight';
  const cargo = CARGOES[route.cargo];
  say(`Route ${route.id + 1}: ${cargo.name} for ${ISLANDS[route.to].name}. Engine off — find a thermal!`, 4.5);
  audio.ensure();
}

function finishFlight(landing, delivered) {
  const route = game.route;
  const ringsTaken = game.rings.filter((r) => r.taken).length;
  const ringBonus = ringsTaken * 15;
  const timeLeft = Math.max(0, route.deadline - game.routeTime);
  const timeBonus = delivered ? Math.round(timeLeft * 0.35) : 0;
  const altBonus = delivered ? Math.round(clamp(game.flight.alt / 60, 0, 30)) : 0;
  let pay = delivered ? route.pay : 0;
  if (game.mode === 'storm') pay *= 2;
  if (game.routeTime > route.deadline) pay = Math.round(pay * 0.55);
  const damageMul = landing.cargoDamage === 0 ? 1 : landing.cargoDamage === 1 ? 0.75 : 0.4;
  const total = Math.round((pay + ringBonus + timeBonus + altBonus) * (delivered ? damageMul : 0));

  const fresh = [];
  if (delivered) {
    awardStamp(route.to, fresh); // island postmark
    const worst = game.flight.front && game.flight.front.worst;
    if (worst && worst.t > 0.3) awardStamp(24 + worst.front.id, fresh);
    if (landing.grade === 'GREASED') { awardStamp(36, fresh); awardStamp(44, fresh); }
    if (ringsTaken === game.rings.length) awardStamp(39, fresh);
    if (game.stats.thermalsUsed.size >= 3) awardStamp(38, fresh);
    if (game.stats.stallRecovered) awardStamp(41, fresh);
    if (game.mode === 'storm') { awardStamp(42, fresh); awardStamp(43, fresh); }
    if (landing.cargoDamage === 0) {
      const honourByCargo = { 0: 48, 5: 49, 2: 50, 26: 51, 24: 52, 35: 53, 15: 54, 7: 55, 6: 56, 29: 57 };
      if (route.cargo in honourByCargo) awardStamp(honourByCargo[route.cargo], fresh);
    }
    if (total >= 220) awardStamp(47, fresh);
  }
  game.banked += total;
  if (game.mode === 'campaign' && delivered) {
    game.campaignIndex = Math.min(47, game.campaignIndex + 1);
    game.selectedRoute = game.campaignIndex;
  }
  persist();

  const lines = delivered
    ? ['The post arrives on a dead engine. Again. You beautiful glider.',
       'Not a drop spilled. The kettle is already on.',
       'We heard no engine and feared the worst. Then the birds pointed at you.']
    : ['The sea keeps this one. The birds send their regards.',
       'A wet landing. The letters will dry by Thursday.'];
  game.result = {
    routeId: route.id, delivered, grade: landing.grade,
    sinkAtTouch: landing.sinkAtTouch, speedAtTouch: landing.speedAtTouch,
    alignDeg: landing.alignDeg, cargoDamage: landing.cargoDamage,
    pay, ringsTaken, ringsTotal: game.rings.length, ringBonus,
    timeBonus, altBonus, total, newStamps: fresh,
    postmasterLine: lines[route.id % lines.length],
  };
  game.screen = 'result';
  audio.thump(landing.cargoDamage > 0);
  if (delivered) { audio.fanfare(); if (fresh.length) audio.stamp(); }
  statusEl.textContent = delivered
    ? `Post delivered. Landing ${landing.grade}. Total ${total}.`
    : `Post lost. Landing ${landing.grade}.`;
}

// --- input ------------------------------------------------------------------
const keys = new Set();
let pointer = null;

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  audio.ensure();
  if (game.screen === 'title') {
    if (k === '1') game.mode = 'campaign';
    if (k === '2') game.mode = 'free';
    if (k === '3') game.mode = 'storm';
    if (k === 'enter') { game.screen = 'map'; audio.click(); }
  } else if (game.screen === 'map') {
    if (k === 'arrowdown' || k === 's') game.selectedRoute = Math.min(47, game.selectedRoute + 1);
    if (k === 'arrowup' || k === 'w') game.selectedRoute = Math.max(0, game.selectedRoute - 1);
    if (k === 'enter') startRoute(game.selectedRoute);
    if (k === 'escape') game.screen = 'title';
  } else if (game.screen === 'flight') {
    if (k === 'c') { game.camera = game.camera === 'chase' ? 'cockpit' : 'chase'; say(game.camera === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.6); }
    if (k === 'm') game.screen = 'map';
    if (k === 'p' || k === 'escape') game.paused = !game.paused;
    if (k === 'b') { audio.muted = !audio.muted; say(audio.muted ? 'Sound off' : 'Sound on', 1.6); }
  } else if (game.screen === 'result') {
    if (k === 'enter' || k === 'escape') game.screen = 'map';
  }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * W,
    y: ((e.clientY - rect.top) / rect.height) * H,
  };
}
canvas.addEventListener('pointerdown', (e) => {
  audio.ensure();
  const p = canvasPos(e);
  pointer = p;
  if (game.screen === 'title') {
    for (const b of UI.modeButtons) {
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        game.mode = b.id;
        game.screen = 'map';
        audio.click();
        return;
      }
    }
  } else if (game.screen === 'map') {
    const { x, y, w, rowH, rows } = UI.mapList;
    const start = clamp(game.selectedRoute - 5, 0, 48 - rows);
    for (let i = 0; i < rows; i++) {
      const ry = y + i * rowH;
      if (p.x >= x && p.x <= x + w && p.y >= ry && p.y <= ry + rowH - 5) {
        const id = start + i;
        if (id === game.selectedRoute) startRoute(id);
        else { game.selectedRoute = id; audio.click(); }
        return;
      }
    }
    const b = UI.startButton;
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) startRoute(game.selectedRoute);
  } else if (game.screen === 'result') {
    const b = UI.resultButton;
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) game.screen = 'map';
  }
});
canvas.addEventListener('pointermove', (e) => { if (pointer) pointer = canvasPos(e); });
addEventListener('pointerup', () => { pointer = null; });

function readInput() {
  let bank = 0, pitch = 0;
  if (keys.has('a') || keys.has('arrowleft')) bank -= 1;
  if (keys.has('d') || keys.has('arrowright')) bank += 1;
  if (keys.has('w') || keys.has('arrowup')) pitch += 1;
  if (keys.has('s') || keys.has('arrowdown')) pitch -= 1;
  if (keys.has('shift')) pitch = -1.4;
  if (pointer && game.screen === 'flight') {
    bank = clamp((pointer.x - W / 2) / 340, -1, 1);
    pitch = clamp((H / 2 - pointer.y) / 260, -1, 1);
  }
  return { bank, pitch, flare: keys.has(' ') };
}

// --- simulation -------------------------------------------------------------
function update(dt) {
  game.time += dt;
  for (const fr of game.fronts) {
    fr.x += fr.vx * dt; fr.y += fr.vy * dt;
    if (fr.x < 1500 || fr.x > 24500) fr.vx *= -1;
    if (fr.y < 1200 || fr.y > 16300) fr.vy *= -1;
  }
  if (game.screen === 'title') {
    // Slow scenic glide behind the title.
    const f = game.flight;
    f.heading += Math.sin(game.time * 0.11) * 0.05 * dt;
    f.x += Math.sin(f.heading) * 9 * dt;
    f.y += -Math.cos(f.heading) * 9 * dt;
    f.bank = Math.sin(game.time * 0.11) * 0.24;
    f.vario = Math.sin(game.time * 0.4) * 1.6;
    return;
  }
  if (game.screen !== 'flight' || game.paused || game.shot) return;

  game.routeTime += dt;
  const f = game.flight;
  const wasStalled = f.stalled;
  stepFlight(f, readInput(), dt, { fronts: game.fronts, stormShift: game.mode === 'storm' });
  if (wasStalled && !f.stalled) game.stats.stallRecovered = true;
  if (f.thermal) game.stats.thermalsUsed.add(f.thermal.id);
  game.stats.maxAlt = Math.max(game.stats.maxAlt, f.alt);
  game.nearest = nearestThermal(f.x, f.y, f.alt);
  audio.update(dt, f);

  for (const ring of game.rings) {
    if (ring.taken) continue;
    const d = Math.hypot(ring.x - f.x, ring.y - f.y);
    if (d < ring.radius && Math.abs(ring.alt - f.alt) < 130) {
      ring.taken = true;
      say(`Ring threaded! +15 · ${game.rings.filter((r) => r.taken).length}/${game.rings.length}`, 2.6);
      audio.ring();
    }
  }

  // Touchdown: destination strip, wrong island, terrain, or the sea.
  const dest = ISLANDS[game.route.to];
  const landing = judgeLanding(f, dest);
  if (landing) { finishFlight(landing, landing.grade !== 'CRASH'); return; }
  for (const isl of ISLANDS) {
    if (isl.id === dest.id) continue;
    const wrong = judgeLanding(f, isl);
    if (wrong) {
      say(`That is ${isl.name}, not ${dest.name}!`, 3);
      finishFlight({ ...wrong, grade: 'WRONG STRIP' }, false);
      return;
    }
  }
  if (f.agl <= 0 && f.ground > 25) {
    finishFlight({ grade: 'TERRAIN', score: 0, cargoDamage: 2, alignDeg: 90, sinkAtTouch: Math.round(f.vario * 10) / 10, speedAtTouch: Math.round(f.speed * 1.944) }, false);
  } else if (f.alt <= 3) {
    finishFlight({ grade: 'DITCHED', score: 0, cargoDamage: 2, alignDeg: 0, sinkAtTouch: Math.round(f.vario * 10) / 10, speedAtTouch: Math.round(f.speed * 1.944) }, false);
  }
}

// --- staged screenshot states (?shot=cover|cockpit|map|storm) ---------------
function stageShot(name) {
  game.shot = name;
  game.stamps = new Set([0, 1, 2, 3, 5, 8, 11, 14, 18, 21, 24, 29, 36, 38, 39, 48, 54]);
  game.banked = 1480;
  if (name === 'map') {
    game.screen = 'map';
    game.selectedRoute = 0;
    game.mode = 'campaign';
    return;
  }
  const route = ROUTES[0]; // Kota Kanal -> Hutan Pinus Utara, medicine aboard
  game.route = route;
  game.rings = routeRings(route);
  game.routeTime = 96;
  const f = game.flight;
  f.cargoId = route.cargo;

  if (name === 'cover') {
    // Entering a strong thermal with the gold ring beyond it and the
    // archipelago spread below: the hook in one frame.
    const ring = game.rings[0];
    const candidates = THERMALS
      .filter((th) => !th.sleeping && th.strength >= 4.2)
      .map((th) => ({ th, d: Math.hypot(th.x - ring.x, th.y - ring.y) }))
      .sort((a, b) => a.d - b.d);
    const th = candidates[0].th;
    const back = bearingTo(ring, th);
    f.x = th.x + Math.sin(back) * th.radius * 0.52;
    f.y = th.y - Math.cos(back) * th.radius * 0.52;
    f.alt = Math.max(560, ring.alt - 120);
    f.heading = bearingTo(f, ring);
    f.speed = 24.5;
    f.bank = 0.22;
    const fx = frontEffect(f.x, f.y, game.fronts, false);
    const lift = thermalLift(f.x, f.y, f.alt, fx.liftMul);
    f.lift = lift.lift; f.thermal = lift.thermal; f.front = fx;
    f.vario = lift.lift - sinkRate(f.speed, f.bank, CARGOES[f.cargoId].kg);
    f.ground = groundHeight(f.x, f.y);
    f.agl = f.alt - f.ground;
    game.nearest = nearestThermal(f.x, f.y, f.alt);
    game.screen = 'flight';
    game.camera = 'chase';
  } else if (name === 'cockpit') {
    const dest = ISLANDS[route.to];
    const back = dest.runwayHeading + Math.PI;
    f.x = dest.x + Math.sin(back) * 1500;
    f.y = dest.y - Math.cos(back) * 1500;
    f.alt = dest.elevation + 215;
    f.heading = dest.runwayHeading;
    f.speed = 25;
    f.bank = 0.06;
    f.vario = -1.4;
    f.front = frontEffect(f.x, f.y, game.fronts, false);
    f.ground = groundHeight(f.x, f.y);
    f.agl = f.alt - f.ground;
    game.nearest = nearestThermal(f.x, f.y, f.alt);
    game.screen = 'flight';
    game.camera = 'cockpit';
    say(`Final approach ${dest.name} — SPACE to flare`, 99);
  } else if (name === 'storm') {
    game.mode = 'storm';
    const dest = ISLANDS[route.to];
    f.x = dest.x - 900; f.y = dest.y + 700;
    f.alt = dest.elevation + 420;
    f.heading = bearingTo(f, dest);
    f.speed = 27; f.bank = -0.3; f.vario = -2.2;
    // Park a storm front on top of the plane for the rain.
    game.fronts[0].x = f.x; game.fronts[0].y = f.y;
    f.front = frontEffect(f.x, f.y, game.fronts, true);
    game.nearest = nearestThermal(f.x, f.y, f.alt);
    game.rings.forEach((r) => { r.taken = true; });
    game.result = {
      routeId: route.id, delivered: true, grade: 'GREASED',
      sinkAtTouch: -0.8, speedAtTouch: 49, alignDeg: 6, cargoDamage: 0,
      pay: route.pay * 2, ringsTaken: game.rings.length, ringsTotal: game.rings.length,
      ringBonus: game.rings.length * 15, timeBonus: 42, altBonus: 18,
      total: route.pay * 2 + game.rings.length * 15 + 60,
      newStamps: [5, 24, 36],
      postmasterLine: 'Through Front Kala, on a dead engine. The medicine is dry.',
    };
    game.screen = 'result';
    game.camera = 'chase';
  }
}

const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) stageShot(shotParam);
else {
  // Title backdrop: glide over the canal city toward a thermal.
  game.route = ROUTES[0];
  game.rings = routeRings(ROUTES[0]);
  game.flight.x = ISLANDS[0].x - 2600;
  game.flight.y = ISLANDS[0].y + 1500;
  game.flight.alt = 760;
  game.flight.heading = bearingTo(game.flight, ISLANDS[0]);
}

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  update(dt);
  render(ctx, game);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Hooks for the headless playtest harness (not used by players).
window.__game = game;
window.__startRoute = startRoute;
window.__ready = true;
void wrapAngle;
