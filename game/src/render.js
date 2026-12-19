// render.js — canvas renderer for DEAD ENGINE POST.
// A pseudo-3D chase/cockpit view: the archipelago is projected from chart
// coordinates, thermal columns stand up as gold cylinders with birds spiralling
// inside them, and a lit instrument panel is always in frame. Everything is
// drawn with paths — no image assets, no network.

import { ISLANDS, THERMALS, WORLD } from './world.js';
import { ROUTES, CARGOES, STAMPS, MODES } from './routes.js';
import { clamp, lerp, mulberry32, hashSeed, fmtDeg, TAU, wrapAngle, bearingTo } from './rng.js';

export const W = 1280, H = 720;
const FOCAL = 640;

const CLOUDS = (() => {
  const rng = mulberry32(hashSeed('post-clouds'));
  return Array.from({ length: 170 }, () => ({
    x: rng() * WORLD.w, y: rng() * WORLD.h,
    alt: 1500 + rng() * 900, s: 170 + rng() * 380, drift: 2 + rng() * 5,
  }));
})();

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 700, font = 'Georgia, serif') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function plate(ctx, x, y, w, h, fill = 'rgba(16,20,38,0.78)') {
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = 'rgba(242,176,75,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
}

// --- projection -------------------------------------------------------------
function makeCamera(game) {
  const f = game.flight;
  const chase = game.camera === 'chase';
  return {
    x: f.x, y: f.y,
    alt: f.alt + (chase ? 26 : 3),
    heading: f.heading,
    horizon: (chase ? 318 : 330) - f.pitchVis * 110,
    vx: Math.sin(f.heading), vy: -Math.cos(f.heading),
    rx: Math.cos(f.heading), ry: Math.sin(f.heading),
  };
}

function project(cam, x, y, alt) {
  const dx = x - cam.x, dy = y - cam.y;
  const fwd = dx * cam.vx + dy * cam.vy;
  if (fwd < 40) return null;
  const right = dx * cam.rx + dy * cam.ry;
  return {
    x: W / 2 + (right / fwd) * FOCAL,
    y: cam.horizon - ((alt - cam.alt) / fwd) * FOCAL,
    fwd, scale: FOCAL / fwd,
  };
}

// --- sky, sea, clouds -------------------------------------------------------
function drawSkySea(ctx, game, cam) {
  const storm = game.mode === 'storm' || game.shot === 'storm';
  const sky = ctx.createLinearGradient(0, 0, 0, cam.horizon + 40);
  if (storm) {
    sky.addColorStop(0, '#0d1526'); sky.addColorStop(0.55, '#27354f'); sky.addColorStop(1, '#5a5a68');
  } else {
    sky.addColorStop(0, '#2b3a67'); sky.addColorStop(0.42, '#7a4a7e');
    sky.addColorStop(0.74, '#e2703a'); sky.addColorStop(1, '#f7c65c');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(-400, -400, W + 800, cam.horizon + 440);

  // Sun low over the sea, ahead-left; in storm shift it is a drowned disc.
  const sunX = W * 0.36, sunY = cam.horizon - 46;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 300);
  glow.addColorStop(0, storm ? 'rgba(200,205,220,0.35)' : 'rgba(255,214,120,0.85)');
  glow.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 320, sunY - 320, 640, 640);
  ctx.beginPath(); ctx.arc(sunX, sunY, storm ? 30 : 44, 0, TAU);
  ctx.fillStyle = storm ? '#c9cede' : '#ffe3a1'; ctx.fill();

  // Stars up top at dusk.
  if (!storm) {
    const rng = mulberry32(77);
    ctx.fillStyle = 'rgba(255,244,214,0.8)';
    for (let i = 0; i < 70; i++) {
      const sx = rng() * W, sy = rng() * cam.horizon * 0.42;
      ctx.fillRect(sx, sy, rng() < 0.2 ? 2.4 : 1.4, 1.4);
    }
  }

  const sea = ctx.createLinearGradient(0, cam.horizon, 0, H + 300);
  if (storm) { sea.addColorStop(0, '#31435c'); sea.addColorStop(1, '#16283e'); }
  else { sea.addColorStop(0, '#c96a4a'); sea.addColorStop(0.16, '#3d7d8c'); sea.addColorStop(1, '#17455e'); }
  ctx.fillStyle = sea;
  ctx.fillRect(-400, cam.horizon, W + 800, H - cam.horizon + 400);

  // Sun glitter path + moving wave dashes on the water.
  const t = game.time;
  for (let i = 0; i < 90; i++) {
    const rng = mulberry32(i * 31 + 7);
    const row = rng();
    const y = cam.horizon + 8 + row * row * (H - cam.horizon);
    const spread = 30 + row * 330;
    const x = sunX + (rng() - 0.5) * 2 * spread + Math.sin(t * 0.7 + i) * 6;
    const len = 8 + row * 46 * rng();
    ctx.strokeStyle = storm ? 'rgba(190,205,225,0.25)' : `rgba(255,196,96,${0.16 + row * 0.4})`;
    ctx.lineWidth = 1 + row * 2.4;
    ctx.beginPath(); ctx.moveTo(x - len / 2, y); ctx.lineTo(x + len / 2, y); ctx.stroke();
  }
  for (let i = 0; i < 60; i++) {
    const rng = mulberry32(i * 53 + 3);
    const row = rng();
    const y = cam.horizon + 14 + row * row * (H - cam.horizon - 60);
    const x = rng() * W;
    ctx.strokeStyle = 'rgba(220,240,245,0.18)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 14 + row * 40, y); ctx.stroke();
  }
}

function drawClouds(ctx, game, cam) {
  const storm = game.mode === 'storm' || game.shot === 'storm';
  const items = [];
  for (const c of CLOUDS) {
    const x = c.x + game.time * c.drift % 900;
    const p = project(cam, x, c.y, c.alt);
    if (p && p.fwd < 15000) items.push({ c, p });
  }
  items.sort((a, b) => b.p.fwd - a.p.fwd);
  for (const { c, p } of items) {
    const s = c.s * p.scale;
    if (s < 6 || p.x < -s * 2 || p.x > W + s * 2) continue;
    const base = storm ? 'rgba(52,64,88,0.92)' : 'rgba(250,214,190,0.82)';
    const shade = storm ? 'rgba(30,40,60,0.95)' : 'rgba(214,120,110,0.75)';
    ctx.fillStyle = shade;
    for (const [ox, oy, r] of [[-0.55, 0.12, 0.42], [0, -0.08, 0.58], [0.55, 0.1, 0.45], [0.2, 0.22, 0.5]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * s, p.y + oy * s * 0.5 + s * 0.06, r * s, r * s * 0.42, 0, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = base;
    for (const [ox, oy, r] of [[-0.55, 0.02, 0.42], [0, -0.2, 0.58], [0.55, 0, 0.45]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * s, p.y + oy * s * 0.5, r * s, r * s * 0.42, 0, 0, TAU);
      ctx.fill();
    }
  }
}

// --- islands ----------------------------------------------------------------
function islandPolygon(ctx, cam, isl, shrink, alt) {
  let started = false;
  ctx.beginPath();
  for (const pt of isl.shape) {
    const x = isl.x + Math.cos(pt.a) * pt.r * shrink;
    const y = isl.y + Math.sin(pt.a) * pt.r * shrink * 0.82;
    const p = project(cam, x, y, alt);
    if (!p) { started = false; continue; }
    if (!started) { ctx.moveTo(p.x, p.y); started = true; }
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  return started;
}

function drawLandmark(ctx, isl, p, s, time) {
  // One recognisable silhouette per terrain kind, planted at the summit.
  ctx.save();
  ctx.translate(p.x, p.y);
  const u = Math.max(2, s);
  if (isl.kind === 'lighthouse') {
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#f2ead8' : '#c0392b';
      const wTop = u * (0.16 - i * 0.012), wBot = u * (0.19 - i * 0.012);
      ctx.beginPath();
      ctx.moveTo(-wBot, -i * u * 0.22); ctx.lineTo(wBot, -i * u * 0.22);
      ctx.lineTo(wTop, -(i + 1) * u * 0.22); ctx.lineTo(-wTop, -(i + 1) * u * 0.22);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#2b2b3a'; ctx.fillRect(-u * 0.13, -u * 1.32, u * 0.26, u * 0.22);
    const beam = 0.5 + 0.5 * Math.sin(time * 0.9 + isl.id);
    ctx.fillStyle = `rgba(255,230,150,${0.25 + beam * 0.4})`;
    ctx.beginPath(); ctx.arc(0, -u * 1.21, u * 0.1, 0, TAU); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -u * 1.21);
    ctx.lineTo(u * 2.6, -u * 1.55 + beam * u * 0.5);
    ctx.lineTo(u * 2.6, -u * 0.85 + beam * u * 0.5);
    ctx.closePath(); ctx.fillStyle = 'rgba(255,230,150,0.13)'; ctx.fill();
  } else if (isl.kind === 'volcano' || isl.kind === 'snowcap') {
    ctx.fillStyle = isl.kind === 'snowcap' ? '#eef3f7' : '#4a382c';
    ctx.beginPath();
    ctx.moveTo(-u * 0.34, -u * 0.72); ctx.lineTo(u * 0.34, -u * 0.72);
    ctx.lineTo(u * 0.12, -u * 1.05); ctx.lineTo(-u * 0.12, -u * 1.05);
    ctx.closePath(); ctx.fill();
    if (isl.kind === 'volcano') {
      ctx.fillStyle = 'rgba(240,240,240,0.75)';
      for (let i = 0; i < 4; i++) {
        const yy = -u * (1.15 + i * 0.3), xx = Math.sin(time * 0.6 + i * 1.7) * u * 0.14 + i * u * 0.12;
        ctx.beginPath(); ctx.ellipse(xx, yy, u * (0.16 + i * 0.09), u * 0.11, 0, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = '#e2703a';
      ctx.beginPath(); ctx.ellipse(0, -u * 1.04, u * 0.11, u * 0.035, 0, 0, TAU); ctx.fill();
    }
  } else if (isl.kind === 'windmills') {
    for (const ox of [-0.8, 0, 0.8]) {
      ctx.strokeStyle = '#f2ead8'; ctx.lineWidth = Math.max(1.4, u * 0.05);
      ctx.beginPath(); ctx.moveTo(ox * u, 0); ctx.lineTo(ox * u, -u * 0.85); ctx.stroke();
      const a0 = time * 1.6 + ox * 2;
      for (let b = 0; b < 4; b++) {
        const a = a0 + (b * TAU) / 4;
        ctx.beginPath();
        ctx.moveTo(ox * u, -u * 0.85);
        ctx.lineTo(ox * u + Math.cos(a) * u * 0.42, -u * 0.85 + Math.sin(a) * u * 0.42);
        ctx.stroke();
      }
    }
  } else if (isl.kind === 'clock-town') {
    ctx.fillStyle = '#e0c084'; ctx.fillRect(-u * 0.16, -u * 1.15, u * 0.32, u * 1.15);
    ctx.fillStyle = '#7a4a3a';
    ctx.beginPath(); ctx.moveTo(-u * 0.24, -u * 1.15); ctx.lineTo(0, -u * 1.5); ctx.lineTo(u * 0.24, -u * 1.15); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff6dd'; ctx.beginPath(); ctx.arc(0, -u * 0.92, u * 0.13, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#2b2b3a'; ctx.lineWidth = Math.max(1, u * 0.025);
    ctx.beginPath(); ctx.moveTo(0, -u * 0.92); ctx.lineTo(u * 0.07, -u * 0.98);
    ctx.moveTo(0, -u * 0.92); ctx.lineTo(-u * 0.03, -u * 1.03); ctx.stroke();
  } else if (isl.kind === 'observatory') {
    ctx.fillStyle = '#dfe3ee'; ctx.fillRect(-u * 0.3, -u * 0.5, u * 0.6, u * 0.5);
    ctx.beginPath(); ctx.arc(0, -u * 0.5, u * 0.32, Math.PI, 0); ctx.fillStyle = '#9a9ec2'; ctx.fill();
    ctx.strokeStyle = '#2b2b3a'; ctx.lineWidth = Math.max(1.4, u * 0.05);
    ctx.beginPath(); ctx.moveTo(0, -u * 0.72); ctx.lineTo(u * 0.55, -u * 1.12); ctx.stroke();
  } else if (isl.kind === 'canal-city') {
    for (let i = -2; i <= 2; i++) {
      ctx.fillStyle = ['#c96f4a', '#e8b04b', '#b5533c', '#e0c084', '#c98a5a'][i + 2];
      const hh = u * (0.55 + ((i * 37) % 3) * 0.16);
      ctx.fillRect(i * u * 0.34 - u * 0.14, -hh, u * 0.28, hh);
      ctx.fillStyle = '#5d3a2e';
      ctx.beginPath();
      ctx.moveTo(i * u * 0.34 - u * 0.18, -hh); ctx.lineTo(i * u * 0.34, -hh - u * 0.2);
      ctx.lineTo(i * u * 0.34 + u * 0.18, -hh); ctx.closePath(); ctx.fill();
    }
  } else if (isl.kind === 'fort') {
    ctx.fillStyle = '#9a8a76'; ctx.fillRect(-u * 0.7, -u * 0.55, u * 1.4, u * 0.55);
    for (const ox of [-0.62, 0.62]) {
      ctx.fillRect(ox * u - u * 0.13, -u * 0.95, u * 0.26, u * 0.95);
      ctx.fillStyle = '#b5533c';
      ctx.beginPath(); ctx.moveTo(ox * u - u * 0.18, -u * 0.95); ctx.lineTo(ox * u, -u * 1.25); ctx.lineTo(ox * u + u * 0.18, -u * 0.95); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#9a8a76';
    }
  } else if (isl.kind === 'terraces') {
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = i % 2 ? '#a8c256' : '#6fae4e';
      ctx.lineWidth = Math.max(1.6, u * 0.07);
      ctx.beginPath();
      ctx.ellipse(0, -i * u * 0.16, u * (0.95 - i * 0.2), u * (0.3 - i * 0.05), 0, Math.PI * 0.05, Math.PI * 0.95);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawIslands(ctx, game, cam) {
  const items = [];
  for (const isl of ISLANDS) {
    const p = project(cam, isl.x, isl.y, 0);
    if (p && p.fwd < 19000) items.push({ isl, p });
  }
  items.sort((a, b) => b.p.fwd - a.p.fwd);
  const dest = game.route ? game.route.to : -1;
  for (const { isl, p } of items) {
    const s = isl.radius * p.scale;
    if (p.x < -s * 1.6 || p.x > W + s * 1.6) continue;
    // Foam ring, sand, then two greens for depth.
    if (islandPolygon(ctx, cam, isl, 1.07, 0)) { ctx.fillStyle = 'rgba(240,248,245,0.55)'; ctx.fill(); }
    if (islandPolygon(ctx, cam, isl, 1.0, 2)) { ctx.fillStyle = '#e6d3a3'; ctx.fill(); }
    if (islandPolygon(ctx, cam, isl, 0.86, isl.summit * 0.16)) { ctx.fillStyle = isl.palette[2]; ctx.fill(); }
    if (islandPolygon(ctx, cam, isl, 0.58, isl.summit * 0.42)) { ctx.fillStyle = isl.palette[1]; ctx.fill(); }

    // Summit cone.
    const peak = project(cam, isl.x, isl.y, isl.summit);
    if (peak && isl.summit > 120) {
      const bw = s * 0.62;
      ctx.beginPath();
      ctx.moveTo(p.x - bw, p.y - isl.summit * 0.1 * p.scale);
      ctx.lineTo(peak.x, peak.y);
      ctx.lineTo(p.x + bw, p.y - isl.summit * 0.1 * p.scale);
      ctx.closePath();
      ctx.fillStyle = isl.palette[0]; ctx.fill();
      ctx.beginPath();
      ctx.moveTo(peak.x, peak.y);
      ctx.lineTo(p.x + bw, p.y - isl.summit * 0.1 * p.scale);
      ctx.lineTo(p.x, p.y - isl.summit * 0.16 * p.scale);
      ctx.closePath();
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fill();
    }

    // Set dressing when close enough to read.
    if (p.fwd < 9500) {
      for (const prop of isl.props) {
        const pp = project(cam, isl.x + prop.x, isl.y + prop.y, isl.summit * 0.18);
        if (!pp) continue;
        const ps = prop.s * pp.scale;
        if (ps < 1.6) continue;
        if (prop.t === 'house') {
          ctx.fillStyle = ['#f2e3c8', '#e8b04b', '#d98a6a', '#c9d6c0'][Math.floor(prop.hue * 4)];
          ctx.fillRect(pp.x - ps * 0.5, pp.y - ps * 0.55, ps, ps * 0.55);
          ctx.fillStyle = '#8a4a34';
          ctx.beginPath();
          ctx.moveTo(pp.x - ps * 0.62, pp.y - ps * 0.55);
          ctx.lineTo(pp.x, pp.y - ps * 1.05);
          ctx.lineTo(pp.x + ps * 0.62, pp.y - ps * 0.55);
          ctx.closePath(); ctx.fill();
          if (ps > 7) { ctx.fillStyle = '#ffd98a'; ctx.fillRect(pp.x - ps * 0.14, pp.y - ps * 0.4, ps * 0.28, ps * 0.3); }
        } else if (prop.t === 'tree') {
          ctx.strokeStyle = '#5d4630'; ctx.lineWidth = Math.max(1, ps * 0.09);
          ctx.beginPath(); ctx.moveTo(pp.x, pp.y); ctx.lineTo(pp.x, pp.y - ps * 0.6); ctx.stroke();
          ctx.fillStyle = prop.hue < 0.5 ? '#2f6b3a' : '#4e8a4a';
          ctx.beginPath(); ctx.ellipse(pp.x, pp.y - ps * 0.85, ps * 0.42, ps * 0.5, 0, 0, TAU); ctx.fill();
        } else {
          // Boat with a sail on the water.
          ctx.fillStyle = '#7a4a34';
          ctx.beginPath();
          ctx.moveTo(pp.x - ps * 0.7, pp.y); ctx.lineTo(pp.x + ps * 0.7, pp.y);
          ctx.lineTo(pp.x + ps * 0.4, pp.y + ps * 0.28); ctx.lineTo(pp.x - ps * 0.4, pp.y + ps * 0.28);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#f7efdd';
          ctx.beginPath();
          ctx.moveTo(pp.x, pp.y - ps * 1.25); ctx.lineTo(pp.x, pp.y - ps * 0.05);
          ctx.lineTo(pp.x + ps * 0.62, pp.y - ps * 0.05); ctx.closePath(); ctx.fill();
        }
      }
    }

    // Runway strip with threshold stripes and centreline.
    const rh = isl.runwayHeading, rl = isl.runwayLength / 2, rw = 46;
    const dirx = Math.sin(rh), diry = -Math.cos(rh);
    const perpx = Math.cos(rh), perpy = Math.sin(rh);
    const corners = [[-rl, -rw], [rl, -rw], [rl, rw], [-rl, rw]].map(([a, b]) =>
      project(cam, isl.x + dirx * a + perpx * b, isl.y + diry * a + perpy * b, isl.elevation + 4));
    if (corners.every(Boolean)) {
      ctx.beginPath();
      corners.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
      ctx.closePath();
      ctx.fillStyle = '#4a4a52'; ctx.fill();
      ctx.strokeStyle = '#f2ead8'; ctx.lineWidth = Math.max(1, 3 * p.scale); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,246,221,0.9)';
      ctx.setLineDash([Math.max(3, 26 * p.scale), Math.max(3, 20 * p.scale)]);
      ctx.lineWidth = Math.max(1, 5 * p.scale);
      const a = project(cam, isl.x - dirx * rl * 0.9, isl.y - diry * rl * 0.9, isl.elevation + 5);
      const b = project(cam, isl.x + dirx * rl * 0.9, isl.y + diry * rl * 0.9, isl.elevation + 5);
      if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      ctx.setLineDash([]);
    }

    const summitP = project(cam, isl.x, isl.y, isl.summit * 0.92);
    if (summitP && p.fwd < 13000) drawLandmark(ctx, isl, summitP, clamp(s * 0.34, 4, 120), game.time);

    // Destination beacon + name board.
    if (isl.id === dest) {
      const top = project(cam, isl.x, isl.y, isl.elevation + 950);
      if (top) {
        const grad = ctx.createLinearGradient(0, top.y, 0, p.y);
        grad.addColorStop(0, 'rgba(255,214,110,0)');
        grad.addColorStop(1, 'rgba(255,214,110,0.4)');
        ctx.fillStyle = grad;
        const bw = Math.max(8, 90 * p.scale);
        ctx.fillRect(top.x - bw / 2, top.y, bw, p.y - top.y);
      }
    }
    if (p.fwd < 11000 && s > 26 && p.x > 130 && p.x < W - 130) {
      const labelY = p.y + s * 0.34;
      const label = isl.name.toUpperCase();
      ctx.font = `700 ${clamp(s * 0.13, 11, 21)}px Georgia, serif`;
      const tw = ctx.measureText(label).width;
      plate(ctx, p.x - tw / 2 - 9, labelY - 13, tw + 18, 26, isl.id === dest ? 'rgba(122,74,20,0.88)' : 'rgba(16,20,38,0.66)');
      text(ctx, label, p.x, labelY + 1, clamp(s * 0.13, 11, 21), isl.id === dest ? '#ffe3a1' : '#f2ead8', 'center');
    }
  }
}

// --- thermals: the whole game, drawn loud -----------------------------------
function drawThermals(ctx, game, cam) {
  const items = [];
  for (const th of THERMALS) {
    const p = project(cam, th.x, th.y, 0);
    if (p && p.fwd < 13500) items.push({ th, p });
  }
  items.sort((a, b) => b.p.fwd - a.p.fwd);
  const t = game.time;
  for (const { th, p } of items) {
    const top = project(cam, th.x, th.y, th.top);
    if (!top) continue;
    const halfW = clamp(th.radius * p.scale, 3, 340);
    if (p.x < -halfW * 2 || p.x > W + halfW * 2) continue;
    const sleeping = th.sleeping;
    const alpha = sleeping ? 0.10 : clamp(1.15 - p.fwd / 13000, 0.22, 0.95);
    // Column body: gold glass with a bright core.
    const grad = ctx.createLinearGradient(p.x - halfW, 0, p.x + halfW, 0);
    grad.addColorStop(0, `rgba(255,190,80,${0.02 * alpha})`);
    grad.addColorStop(0.5, `rgba(255,205,100,${0.46 * alpha})`);
    grad.addColorStop(1, `rgba(255,190,80,${0.02 * alpha})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(p.x - halfW, p.y);
    ctx.quadraticCurveTo(p.x - halfW * 0.72, (p.y + top.y) / 2, top.x - halfW * 0.55, top.y);
    ctx.lineTo(top.x + halfW * 0.55, top.y);
    ctx.quadraticCurveTo(p.x + halfW * 0.72, (p.y + top.y) / 2, p.x + halfW, p.y);
    ctx.closePath(); ctx.fill();
    // Spiral ribbons winding up the column.
    ctx.strokeStyle = `rgba(255,226,150,${0.75 * alpha})`;
    ctx.lineWidth = clamp(halfW * 0.045, 1, 4);
    for (let ribbon = 0; ribbon < 1; ribbon++) {
      ctx.beginPath();
      const steps = 26;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const ang = th.phase + ribbon * Math.PI + u * TAU * 2.2 - t * 0.9;
        const x = lerp(p.x, top.x, u) + Math.cos(ang) * halfW * (0.82 - u * 0.3);
        const y = lerp(p.y, top.y, u) + Math.sin(ang) * halfW * 0.10;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Rising leaves and dust.
    ctx.fillStyle = `rgba(255,240,190,${0.9 * alpha})`;
    for (let i = 0; i < 14; i++) {
      const u = ((t * 0.14 + i / 14 + th.phase) % 1);
      const ang = th.phase + u * TAU * 2.2 - t * 0.9 + i;
      const x = lerp(p.x, top.x, u) + Math.cos(ang) * halfW * 0.6;
      const y = lerp(p.y, top.y, u);
      const r = clamp(halfW * 0.035, 1, 4.5);
      ctx.beginPath(); ctx.ellipse(x, y, r * 1.6, r, ang, 0, TAU); ctx.fill();
    }
    // Birds: the sign every glider pilot reads. Dark silhouettes, flapping,
    // circling at several heights inside the lift.
    if (!sleeping && p.fwd < 9000) {
      ctx.strokeStyle = 'rgba(24,22,34,0.92)';
      ctx.lineCap = 'round';
      for (let i = 0; i < th.birds; i++) {
        const u = 0.18 + (i / th.birds) * 0.68;
        const ang = th.phase + i * 1.35 + t * (0.55 + th.strength * 0.06);
        const bx = lerp(p.x, top.x, u) + Math.cos(ang) * halfW * 0.62;
        const by = lerp(p.y, top.y, u) + Math.sin(ang) * halfW * 0.12;
        const bs = clamp(halfW * 0.24, 4, 34);
        const flap = Math.sin(t * 7 + i * 2.1) * bs * 0.38;
        ctx.lineWidth = clamp(bs * 0.14, 1.2, 3.4);
        ctx.beginPath();
        ctx.moveTo(bx - bs, by - flap);
        ctx.quadraticCurveTo(bx - bs * 0.4, by + bs * 0.22, bx, by);
        ctx.quadraticCurveTo(bx + bs * 0.4, by + bs * 0.22, bx + bs, by - flap);
        ctx.stroke();
      }
    }
    // Lift label on the near columns.
    if (p.fwd < 3400 && halfW > 34) {
      const label = sleeping ? 'SLEEPING' : `+${th.strength.toFixed(1)} m/s`;
      const ly = lerp(p.y, top.y, 0.52);
      plate(ctx, p.x - 52, ly - 14, 104, 28, sleeping ? 'rgba(40,44,64,0.8)' : 'rgba(122,74,20,0.88)');
      text(ctx, label, p.x, ly + 1, 16, sleeping ? '#aab4cc' : '#ffe9b0', 'center', 800, 'Verdana, sans-serif');
    }
    // Base ring on the sea/island where the column roots.
    ctx.strokeStyle = `rgba(255,214,110,${0.55 * alpha})`;
    ctx.lineWidth = clamp(halfW * 0.05, 1, 5);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, halfW, halfW * 0.2, 0, 0, TAU);
    ctx.stroke();
  }
}

function drawRings(ctx, game, cam) {
  if (!game.rings) return;
  game.rings.forEach((ring, i) => {
    if (ring.taken) return;
    const p = project(cam, ring.x, ring.y, ring.alt);
    if (!p || p.fwd > 14000) return;
    const r = clamp(ring.radius * p.scale, 6, 330);
    const next = game.rings.findIndex((x) => !x.taken) === i;
    const pulse = 1 + Math.sin(game.time * 3 + i) * 0.04;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.strokeStyle = next ? '#ffd24b' : 'rgba(255,210,75,0.55)';
    ctx.lineWidth = clamp(r * 0.09, 2, 15);
    ctx.beginPath(); ctx.ellipse(0, 0, r * pulse, r * 0.92 * pulse, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,246,221,0.9)';
    ctx.lineWidth = clamp(r * 0.03, 1, 5);
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.86 * pulse, r * 0.79 * pulse, 0, 0, TAU); ctx.stroke();
    // Chevrons pointing through the gate.
    ctx.fillStyle = next ? '#ffd24b' : 'rgba(255,210,75,0.6)';
    for (const sgn of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sgn * r * 1.14, -r * 0.18);
      ctx.lineTo(sgn * r * 1.34, 0);
      ctx.lineTo(sgn * r * 1.14, r * 0.18);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    if (r > 34) {
      plate(ctx, p.x - 62, p.y - r - 34, 124, 27, 'rgba(122,74,20,0.88)');
      text(ctx, `RING ${i + 1} · ${ring.alt} m`, p.x, p.y - r - 20, 15, '#ffe9b0', 'center', 800, 'Verdana, sans-serif');
    }
  });
}

// Rain, fog and lightning from whichever front the plane is inside.
function drawWeather(ctx, game) {
  const fx = game.flight.front;
  if (!fx) return;
  if (fx.fog > 0.05) {
    ctx.fillStyle = `rgba(205,214,226,${fx.fog * 0.42})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (fx.rain > 0.05) {
    ctx.strokeStyle = `rgba(200,222,245,${0.25 + fx.rain * 0.45})`;
    ctx.lineWidth = 1.6;
    const t = game.time;
    ctx.beginPath();
    for (let i = 0; i < 130; i++) {
      const rng = mulberry32(i * 97 + Math.floor(t * 9) * 13);
      const x = rng() * (W + 160) - 80;
      const y = rng() * H;
      const len = 16 + fx.rain * 30;
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * 0.32, y + len);
    }
    ctx.stroke();
    // Lightning: a deterministic flicker inside storm fronts.
    if (fx.worst && fx.worst.front.kind === 'storm') {
      const cyc = (t * 0.23 + fx.worst.front.phase) % 1;
      if (cyc < 0.03) {
        ctx.fillStyle = 'rgba(235,240,255,0.5)';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
        let lx = W * (0.25 + fx.worst.front.phase * 0.08), ly = 0;
        ctx.beginPath(); ctx.moveTo(lx, ly);
        const rng = mulberry32(Math.floor(t * 4) + 5);
        while (ly < 380) { lx += (rng() - 0.5) * 70; ly += 44 + rng() * 40; ctx.lineTo(lx, ly); }
        ctx.stroke();
      }
    }
  }
}

// --- the mail plane ---------------------------------------------------------
// Rear three-quarter chase view of a red high-wing mail plane. The propeller
// is stopped dead at an angle — the hook, visible in the silhouette.
function drawPlane(ctx, game) {
  const f = game.flight;
  const bob = Math.sin(game.time * 1.7) * 5;
  ctx.save();
  ctx.translate(W / 2, 438 + bob - f.pitchVis * 26);
  ctx.rotate(f.bank * 0.62);
  const s = 0.82;
  ctx.scale(s, s);

  // Soft shadow blob far below is skipped (altitude); instead a warm rim.
  // Main wing (behind fuselage top), slight dihedral, cream tips.
  const wing = (sgn) => {
    ctx.beginPath();
    ctx.moveTo(sgn * 26, -58);
    ctx.lineTo(sgn * 258, -82);
    ctx.quadraticCurveTo(sgn * 274, -84, sgn * 268, -66);
    ctx.lineTo(sgn * 244, -44);
    ctx.lineTo(sgn * 30, -30);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -110, 0, -26);
    g.addColorStop(0, '#d94f3d'); g.addColorStop(1, '#a83226');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(60,18,12,0.55)'; ctx.lineWidth = 2; ctx.stroke();
    // Cream tip + aileron line + roundel.
    ctx.fillStyle = '#f2e3c8';
    ctx.beginPath();
    ctx.moveTo(sgn * 218, -96); ctx.lineTo(sgn * 258, -82);
    ctx.quadraticCurveTo(sgn * 274, -84, sgn * 268, -66);
    ctx.lineTo(sgn * 244, -44); ctx.lineTo(sgn * 214, -68);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(60,18,12,0.4)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(sgn * 120, -56); ctx.lineTo(sgn * 236, -52); ctx.stroke();
    ctx.fillStyle = '#f7c65c';
    ctx.beginPath(); ctx.ellipse(sgn * 198, -60, 15, 7.5, sgn * -0.06, 0, TAU); ctx.fill();
    ctx.fillStyle = '#a83226';
    ctx.beginPath(); ctx.ellipse(sgn * 198, -60, 8, 4, sgn * -0.06, 0, TAU); ctx.fill();
    // Struts down to the fuselage.
    ctx.strokeStyle = '#6e241a'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(sgn * 118, -50); ctx.lineTo(sgn * 30, 6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sgn * 150, -54); ctx.lineTo(sgn * 34, -2); ctx.stroke();
  };
  wing(-1); wing(1);

  // Tailplane.
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sgn * 14, 96);
    ctx.lineTo(sgn * 118, 74);
    ctx.quadraticCurveTo(sgn * 128, 74, sgn * 124, 90);
    ctx.lineTo(sgn * 104, 108);
    ctx.lineTo(sgn * 16, 118);
    ctx.closePath();
    ctx.fillStyle = '#c24334'; ctx.fill();
    ctx.strokeStyle = 'rgba(60,18,12,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#f2e3c8';
    ctx.fillRect(sgn > 0 ? 96 : -122, 78, 24, 26);
  }

  // Fuselage: fat at the cockpit, tapering to the tail cone toward camera.
  const body = ctx.createLinearGradient(-52, 0, 52, 0);
  body.addColorStop(0, '#8e2a1e'); body.addColorStop(0.32, '#d94f3d');
  body.addColorStop(0.55, '#e86a52'); body.addColorStop(1, '#8e2a1e');
  ctx.beginPath();
  ctx.moveTo(0, -118);                       // nose top (far)
  ctx.quadraticCurveTo(40, -104, 46, -58);   // right shoulder
  ctx.quadraticCurveTo(50, 6, 34, 66);
  ctx.quadraticCurveTo(24, 104, 0, 122);     // tail cone tip (near)
  ctx.quadraticCurveTo(-24, 104, -34, 66);
  ctx.quadraticCurveTo(-50, 6, -46, -58);
  ctx.quadraticCurveTo(-40, -104, 0, -118);
  ctx.closePath();
  ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = 'rgba(60,18,12,0.6)'; ctx.lineWidth = 2.4; ctx.stroke();

  // Cream cheatline + POST lettering along the flank.
  ctx.strokeStyle = '#f2e3c8'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(-44, -18); ctx.quadraticCurveTo(0, -6, 44, -18); ctx.stroke();
  text(ctx, 'P O S T', -128, -58, 26, '#ffe9b0', 'center', 900, 'Georgia, serif');
  text(ctx, 'P O S T', 128, -58, 26, '#ffe9b0', 'center', 900, 'Georgia, serif');
  text(ctx, 'PK-POST', 0, 108, 12, 'rgba(255,233,176,0.9)', 'center', 700, 'Verdana, sans-serif');

  // Vertical fin rising from the tail cone, cream flash + stamp roundel.
  ctx.beginPath();
  ctx.moveTo(-7, 116);
  ctx.quadraticCurveTo(-10, 34, -4, -6);
  ctx.quadraticCurveTo(0, -22, 10, -14);
  ctx.quadraticCurveTo(16, 40, 12, 116);
  ctx.closePath();
  ctx.fillStyle = '#c24334'; ctx.fill();
  ctx.strokeStyle = 'rgba(60,18,12,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#f2e3c8';
  ctx.beginPath(); ctx.ellipse(2, 34, 8.5, 17, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#a83226';
  ctx.beginPath(); ctx.ellipse(2, 34, 4.6, 10, 0, 0, TAU); ctx.fill();
  // Rudder hinge + trim tab.
  ctx.strokeStyle = 'rgba(60,18,12,0.45)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(11, 8); ctx.lineTo(12, 112); ctx.stroke();

  // Cockpit canopy with pilot silhouette and scarf.
  ctx.beginPath();
  ctx.ellipse(0, -66, 27, 30, 0, Math.PI, 0);
  ctx.quadraticCurveTo(27, -44, 0, -42);
  ctx.quadraticCurveTo(-27, -44, -27, -66);
  ctx.closePath();
  const glass = ctx.createLinearGradient(-27, -96, 27, -42);
  glass.addColorStop(0, '#7fb2c9'); glass.addColorStop(0.5, '#3d6a8a'); glass.addColorStop(1, '#223e55');
  ctx.fillStyle = glass; ctx.fill();
  ctx.strokeStyle = '#5d2a1e'; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = 'rgba(30,20,16,0.85)'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(0, -96); ctx.lineTo(0, -44);
  ctx.moveTo(-26, -66); ctx.quadraticCurveTo(0, -56, 26, -66); ctx.stroke();
  ctx.fillStyle = '#2e2018';
  ctx.beginPath(); ctx.arc(0, -64, 10.5, 0, TAU); ctx.fill(); // pilot head
  ctx.fillStyle = '#7a4a2e';
  ctx.beginPath(); ctx.ellipse(0, -74, 12, 6, 0, Math.PI, 0); ctx.fill(); // leather cap
  ctx.strokeStyle = '#f2e3c8'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  const scarfWave = Math.sin(game.time * 6) * 5;
  ctx.beginPath();
  ctx.moveTo(8, -58);
  ctx.quadraticCurveTo(30, -50 + scarfWave, 44, -38 + scarfWave * 1.6);
  ctx.stroke();

  // Engine cowling + the DEAD propeller, stopped at a diagonal.
  ctx.beginPath(); ctx.ellipse(0, -112, 30, 17, 0, 0, TAU);
  ctx.fillStyle = '#7a2a1e'; ctx.fill();
  ctx.strokeStyle = 'rgba(40,14,10,0.7)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.save();
  ctx.translate(0, -118);
  ctx.rotate(0.72); // stopped mid-turn, forever
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(sgn * 16, -34, sgn * 12, -84);
    ctx.quadraticCurveTo(sgn * 6, -98, 0, -90);
    ctx.quadraticCurveTo(sgn * -8, -40, 0, 0);
    ctx.closePath();
    ctx.fillStyle = '#4a3220'; ctx.fill();
    ctx.fillStyle = '#f2e3c8';
    ctx.beginPath(); ctx.ellipse(sgn * 8, -80, 6.5, 12, sgn * 0.12, 0, TAU); ctx.fill();
  }
  ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.fillStyle = '#2b2b3a'; ctx.fill();
  ctx.restore();
  // Soot streak from the exhaust: the engine died loudly.
  ctx.strokeStyle = 'rgba(30,26,24,0.5)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(24, -96); ctx.quadraticCurveTo(42, -58, 44, -22); ctx.stroke();

  // Mail sacks strapped behind the cockpit + a parcel tube.
  for (const [mx, my, mr] of [[-30, -6, 17], [30, -6, 17]]) {
    ctx.beginPath(); ctx.ellipse(mx, my, mr, mr * 0.86, 0, 0, TAU);
    ctx.fillStyle = '#c9b18a'; ctx.fill();
    ctx.strokeStyle = '#8a6f4a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = '#7a4a2e'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(mx - mr, my); ctx.lineTo(mx + mr, my); ctx.stroke();
    text(ctx, '✉', mx, my - mr * 0.42, 15, '#7a4a2e', 'center', 700, 'Verdana, sans-serif');
  }

  // Fixed landing gear with spats.
  for (const sgn of [-1, 1]) {
    ctx.strokeStyle = '#5d2a1e'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(sgn * 30, 26); ctx.lineTo(sgn * 62, 76); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(sgn * 66, 88, 15, 21, sgn * 0.16, 0, TAU);
    ctx.fillStyle = '#2b2b3a'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(sgn * 66, 88, 7, 10, sgn * 0.16, 0, TAU);
    ctx.fillStyle = '#c9c2ae'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(sgn * 62, 66, 13, 17, sgn * 0.2, 0, TAU);
    ctx.fillStyle = '#c24334'; ctx.fill();
  }
  ctx.restore();

  // Wingtip streamers showing the airflow (and the bank).
  ctx.save();
  ctx.translate(W / 2, 438 + bob - f.pitchVis * 26);
  ctx.rotate(f.bank * 0.62);
  ctx.scale(0.82, 0.82);
  for (const sgn of [-1, 1]) {
    ctx.strokeStyle = sgn < 0 ? 'rgba(255,90,80,0.85)' : 'rgba(110,230,160,0.85)';
    ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sgn * 268, -70);
    for (let i = 1; i <= 4; i++) {
      ctx.lineTo(sgn * (268 + i * 7), -70 + i * 13 + Math.sin(game.time * 9 + i * 1.8 + sgn) * 5);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// --- instruments ------------------------------------------------------------
function gauge(ctx, x, y, r, label, valueText, frac, opts = {}) {
  const { min = 0, max = 1, dangerFrom = null, ticks = 9, needleColor = '#ffd98a' } = opts;
  ctx.beginPath(); ctx.arc(x, y, r + 5, 0, TAU);
  ctx.fillStyle = '#3a2e22'; ctx.fill();
  ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 2.4; ctx.stroke();
  const face = ctx.createRadialGradient(x, y - r * 0.3, r * 0.2, x, y, r);
  face.addColorStop(0, '#2e3448'); face.addColorStop(1, '#141a2c');
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = face; ctx.fill();
  // Lit arc.
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  ctx.strokeStyle = 'rgba(255,217,138,0.28)'; ctx.lineWidth = r * 0.1;
  ctx.beginPath(); ctx.arc(x, y, r * 0.84, a0, a1); ctx.stroke();
  if (dangerFrom !== null) {
    ctx.strokeStyle = 'rgba(255,92,80,0.85)';
    ctx.beginPath(); ctx.arc(x, y, r * 0.84, a0 + (a1 - a0) * dangerFrom, a1); ctx.stroke();
  }
  for (let i = 0; i < ticks; i++) {
    const a = a0 + ((a1 - a0) * i) / (ticks - 1);
    const inner = i % 2 === 0 ? r * 0.68 : r * 0.76;
    ctx.strokeStyle = '#f2ead8'; ctx.lineWidth = i % 2 === 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
    ctx.lineTo(x + Math.cos(a) * r * 0.88, y + Math.sin(a) * r * 0.88);
    ctx.stroke();
  }
  const na = a0 + (a1 - a0) * clamp(frac, 0, 1);
  ctx.strokeStyle = needleColor; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(na) * r * 0.18, y - Math.sin(na) * r * 0.18);
  ctx.lineTo(x + Math.cos(na) * r * 0.78, y + Math.sin(na) * r * 0.78);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r * 0.11, 0, TAU); ctx.fillStyle = '#c9a45c'; ctx.fill();
  text(ctx, label, x, y + r * 0.44, Math.max(9.5, r * 0.27), '#c9d4ea', 'center', 800, 'Verdana, sans-serif');
  if (valueText) text(ctx, valueText, x, y + r * 0.76, Math.max(11, r * 0.34), '#ffe9b0', 'center', 800, 'Verdana, sans-serif');
  void min; void max;
}

function instrumentPanel(ctx, game, big) {
  const f = game.flight;
  const y = big ? H - 118 : H - 74;
  const r = big ? 62 : 46;
  const panelH = big ? 238 : 150;
  const grad = ctx.createLinearGradient(0, H - panelH, 0, H);
  grad.addColorStop(0, 'rgba(46,34,26,0.96)');
  grad.addColorStop(1, 'rgba(26,19,15,0.98)');
  rr(ctx, big ? 90 : 250, H - panelH + 8, big ? W - 180 : W - 500, panelH, 18);
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 2; ctx.stroke();
  const cx = W / 2;
  const gap = big ? 168 : 132;
  const knots = f.speed * 1.944;
  gauge(ctx, cx - gap * 2, y, r, 'ALT m', `${Math.round(f.alt)}`, f.alt / 3000, { ticks: 11 });
  gauge(ctx, cx - gap, y, r, 'SPEED kt', `${Math.round(knots)}`, knots / 110, { dangerFrom: 0.82 });
  // Compass card: a rotating rose, heading at the top.
  const compX = cx, compY = y;
  ctx.beginPath(); ctx.arc(compX, compY, r + 5, 0, TAU);
  ctx.fillStyle = '#3a2e22'; ctx.fill();
  ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.beginPath(); ctx.arc(compX, compY, r, 0, TAU); ctx.fillStyle = '#141a2c'; ctx.fill();
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  dirs.forEach((d, i) => {
    const a = -Math.PI / 2 + (i * TAU) / 8 - f.heading;
    text(ctx, d, compX + Math.cos(a) * r * 0.62, compY + Math.sin(a) * r * 0.62,
      d.length === 1 ? r * 0.34 : r * 0.23, d === 'N' ? '#ff8a7a' : '#f2ead8', 'center', 900, 'Verdana, sans-serif');
  });
  ctx.fillStyle = '#ffd24b';
  ctx.beginPath();
  ctx.moveTo(compX - 7, compY - r - 2); ctx.lineTo(compX + 7, compY - r - 2); ctx.lineTo(compX, compY - r + 11);
  ctx.closePath(); ctx.fill();
  text(ctx, fmtDeg(f.heading), compX, compY + r * 0.8, Math.max(11, r * 0.36), '#ffe9b0', 'center', 800, 'Verdana, sans-serif');
  // Variometer: -5..+5 m/s, green above zero.
  gauge(ctx, cx + gap, y, r, 'VARIO m/s', `${f.vario >= 0 ? '+' : ''}${f.vario.toFixed(1)}`,
    (f.vario + 5) / 10, { needleColor: f.vario > 0.3 ? '#7fe8a8' : '#ffd98a' });
  // Slip ball + bank.
  const slipX = cx + gap * 2;
  ctx.beginPath(); ctx.arc(slipX, y, r + 5, 0, TAU);
  ctx.fillStyle = '#3a2e22'; ctx.fill();
  ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.beginPath(); ctx.arc(slipX, y, r, 0, TAU);
  const skyG = ctx.createLinearGradient(0, y - r, 0, y + r);
  skyG.addColorStop(0, '#3d6a96'); skyG.addColorStop(0.52, '#8fc3dd');
  skyG.addColorStop(0.54, '#8a6a44'); skyG.addColorStop(1, '#5d4630');
  ctx.fillStyle = skyG; ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(slipX, y, r, 0, TAU); ctx.clip();
  ctx.translate(slipX, y + f.pitchVis * r * 0.3);
  ctx.rotate(-f.bank);
  ctx.fillStyle = 'rgba(20,26,44,0.25)';
  ctx.fillRect(-r, 0, r * 2, r);
  ctx.strokeStyle = '#f2ead8'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(-r * 0.3, 0); ctx.moveTo(r * 0.3, 0); ctx.lineTo(r, 0); ctx.stroke();
  ctx.restore();
  // Fixed plane symbol.
  ctx.strokeStyle = '#ffd24b'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(slipX - r * 0.5, y); ctx.lineTo(slipX - r * 0.14, y);
  ctx.lineTo(slipX, y + r * 0.14); ctx.lineTo(slipX + r * 0.14, y); ctx.lineTo(slipX + r * 0.5, y);
  ctx.stroke();
  text(ctx, 'ATTITUDE', slipX, y + r * 0.44, Math.max(10, r * 0.3), '#ffffff', 'center', 800, 'Verdana, sans-serif');
  text(ctx, `${Math.round((f.bank * 180) / Math.PI)}°`, slipX, y + r * 0.76, Math.max(11, r * 0.36), '#ffe9b0', 'center', 800, 'Verdana, sans-serif');
}

// --- HUD --------------------------------------------------------------------
function compassTape(ctx, game) {
  const f = game.flight;
  const x0 = W / 2 - 210, w = 420, y = 82;
  plate(ctx, x0, y, w, 34, 'rgba(16,20,38,0.72)');
  const degPerPx = 0.32;
  const centerDeg = ((f.heading * 180) / Math.PI % 360 + 360) % 360;
  for (let d = -80; d <= 80; d += 10) {
    const deg = Math.round((centerDeg + d) / 10) * 10;
    const off = (deg - centerDeg + 540) % 360 - 180;
    const x = W / 2 + off / degPerPx;
    if (x < x0 + 14 || x > x0 + w - 14) continue;
    const norm = ((deg % 360) + 360) % 360;
    const label = norm === 0 ? 'N' : norm === 90 ? 'E' : norm === 180 ? 'S' : norm === 270 ? 'W' : String(norm / 10);
    text(ctx, label, x, y + 17, label.length === 1 ? 17 : 13,
      label === 'N' ? '#ff8a7a' : '#f2ead8', 'center', 800, 'Verdana, sans-serif');
    ctx.strokeStyle = 'rgba(242,234,216,0.6)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x, y + 27); ctx.lineTo(x, y + 33); ctx.stroke();
  }
  // Destination bug on the tape.
  if (game.route) {
    const dest = ISLANDS[game.route.to];
    const rel = wrapAngle(bearingTo(f, dest) - f.heading);
    const x = clamp(W / 2 + ((rel * 180) / Math.PI) / degPerPx, x0 + 16, x0 + w - 16);
    ctx.fillStyle = '#ffd24b';
    ctx.beginPath();
    ctx.moveTo(x - 8, y + 2); ctx.lineTo(x + 8, y + 2); ctx.lineTo(x, y + 13);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#ffd24b';
  ctx.fillRect(W / 2 - 1.5, y + 2, 3, 30);
}

function drawHUD(ctx, game) {
  const f = game.flight;
  compassTape(ctx, game);

  // Route banner.
  if (game.route) {
    const from = ISLANDS[game.route.from], to = ISLANDS[game.route.to];
    const cargo = CARGOES[game.route.cargo];
    const banner = `ROUTE ${game.route.id + 1} · ${from.name.toUpperCase()} → ${to.name.toUpperCase()}`;
    ctx.font = '800 21px Georgia, serif';
    const tw = ctx.measureText(banner).width;
    plate(ctx, W / 2 - tw / 2 - 18, 12, tw + 36, 58, 'rgba(16,20,38,0.8)');
    text(ctx, banner, W / 2, 32, 21, '#ffe9b0', 'center', 800);
    text(ctx, `cargo: ${cargo.name.toLowerCase()} · ${cargo.kg} kg${cargo.fragile === 2 ? ' · FRAGILE' : ''}`,
      W / 2, 56, 15, '#c9d4ea', 'center', 600, 'Verdana, sans-serif');
  }

  // Big ALT / SPD / HDG plates, top-left.
  const plates = [
    ['ALT', `${Math.round(f.alt)} m`],
    ['SPD', `${Math.round(f.speed * 1.944)} kt`],
    ['HDG', fmtDeg(f.heading)],
  ];
  plates.forEach(([label, value], i) => {
    const x = 18 + i * 138;
    plate(ctx, x, 14, 128, 58);
    text(ctx, label, x + 64, 32, 14, '#9fb4d8', 'center', 800, 'Verdana, sans-serif');
    text(ctx, value, x + 64, 56, 24, '#ffffff', 'center', 900, 'Verdana, sans-serif');
  });
  // AGL + ground warning under the plates.
  plate(ctx, 18, 80, 128, 40, f.agl < 160 ? 'rgba(122,32,24,0.88)' : 'rgba(16,20,38,0.72)');
  text(ctx, `AGL ${Math.max(0, Math.round(f.agl))} m`, 82, 100, 16, f.agl < 160 ? '#ffd9d2' : '#c9d4ea', 'center', 800, 'Verdana, sans-serif');

  // Lift meter, top-right: the throttle gauge of a dead engine.
  const mx = W - 196, my = 14;
  plate(ctx, mx, my, 178, 168);
  text(ctx, 'THERMAL LIFT', mx + 89, my + 20, 14, '#9fb4d8', 'center', 800, 'Verdana, sans-serif');
  const barX = mx + 34, barY = my + 38, barH = 92, barW = 26;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  rr(ctx, barX, barY, barW, barH, 6); ctx.fill();
  const frac = clamp((f.vario + 4) / 9, 0, 1);
  const grad = ctx.createLinearGradient(0, barY + barH, 0, barY);
  grad.addColorStop(0, '#c0392b'); grad.addColorStop(0.45, '#e8b04b'); grad.addColorStop(1, '#7fe8a8');
  ctx.fillStyle = grad;
  const fillH = barH * frac;
  rr(ctx, barX, barY + barH - fillH, barW, fillH, 6); ctx.fill();
  // Zero line.
  const zeroY = barY + barH * (1 - 4 / 9);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(barX - 5, zeroY); ctx.lineTo(barX + barW + 5, zeroY); ctx.stroke();
  text(ctx, `${f.vario >= 0 ? '+' : ''}${f.vario.toFixed(1)}`, mx + 112, my + 66, 30,
    f.vario > 0.3 ? '#7fe8a8' : f.vario < -2 ? '#ff9a8a' : '#ffffff', 'center', 900, 'Verdana, sans-serif');
  text(ctx, 'm/s', mx + 112, my + 92, 14, '#9fb4d8', 'center', 700, 'Verdana, sans-serif');
  const state = f.thermal ? 'IN THERMAL ▲' : f.stalled ? 'STALL!' : 'GLIDING ▼';
  text(ctx, state, mx + 89, my + 148, 16,
    f.thermal ? '#7fe8a8' : f.stalled ? '#ff8a7a' : '#e8b04b', 'center', 900, 'Verdana, sans-serif');

  // Nearest thermal pointer + destination distance, under the meter.
  if (game.nearest) {
    const th = game.nearest.thermal;
    const rel = wrapAngle(bearingTo(f, th) - f.heading);
    plate(ctx, mx, my + 178, 178, 64);
    text(ctx, 'NEAREST THERMAL', mx + 89, my + 196, 12.5, '#9fb4d8', 'center', 800, 'Verdana, sans-serif');
    ctx.save();
    ctx.translate(mx + 34, my + 224);
    ctx.rotate(rel);
    ctx.fillStyle = '#ffd24b';
    ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(8, 8); ctx.lineTo(0, 3); ctx.lineTo(-8, 8); ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, `${(game.nearest.dist / 1000).toFixed(1)} km · +${th.strength.toFixed(1)}`,
      mx + 104, my + 224, 16, '#ffe9b0', 'center', 800, 'Verdana, sans-serif');
  }

  // Timer, pay and score, bottom-left above the panel.
  if (game.route) {
    const left = Math.max(0, game.route.deadline - game.routeTime);
    const mm = Math.floor(left / 60), ss = Math.floor(left % 60);
    plate(ctx, 18, H - 176, 212, 92);
    text(ctx, 'POST DUE IN', 124, H - 156, 13, '#9fb4d8', 'center', 800, 'Verdana, sans-serif');
    text(ctx, `${mm}:${String(ss).padStart(2, '0')}`, 124, H - 128, 32,
      left < 30 ? '#ff9a8a' : '#ffffff', 'center', 900, 'Verdana, sans-serif');
    text(ctx, `pay ${game.route.pay} · rings ${game.rings.filter((r) => r.taken).length}/${game.rings.length}`,
      124, H - 100, 14.5, '#ffe9b0', 'center', 700, 'Verdana, sans-serif');
    // Route progress.
    const dest = ISLANDS[game.route.to];
    const dNow = Math.hypot(dest.x - f.x, dest.y - f.y);
    const prog = clamp(1 - dNow / game.route.dist, 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    rr(ctx, 34, H - 92, 180, 9, 4); ctx.fill();
    ctx.fillStyle = '#ffd24b';
    rr(ctx, 34, H - 92, 180 * prog, 9, 4); ctx.fill();
  }

  if (game.camera === 'chase') drawMinimap(ctx, game);

  // Centre messages: stall, ring, front warnings.
  if (f.stalled && Math.floor(game.time * 2.4) % 2 === 0) {
    plate(ctx, W / 2 - 150, 132, 300, 46, 'rgba(150,32,24,0.92)');
    text(ctx, '⚠ STALL — NOSE DOWN', W / 2, 156, 21, '#ffffff', 'center', 900, 'Verdana, sans-serif');
  } else if (game.message && game.time < game.messageUntil) {
    ctx.font = '800 20px Verdana, sans-serif';
    const tw = ctx.measureText(game.message).width;
    plate(ctx, W / 2 - tw / 2 - 20, 132, tw + 40, 46, 'rgba(16,20,38,0.85)');
    text(ctx, game.message, W / 2, 156, 20, '#ffe9b0', 'center', 800, 'Verdana, sans-serif');
  }
  if (f.front && f.front.worst && f.front.worst.t > 0.25) {
    const fr = f.front.worst.front;
    plate(ctx, 18, 130, 262, 44, 'rgba(38,44,72,0.85)');
    text(ctx, `${fr.name} · ${fr.kind.toUpperCase()}`, 149, 152, 16, '#c9d4ea', 'center', 800, 'Verdana, sans-serif');
  }
}

function drawMinimap(ctx, game) {
  const x = W - 232, y = H - 300, w = 214, h = 150;
  plate(ctx, x, y, w, h, 'rgba(13,26,44,0.82)');
  text(ctx, 'CHART · 24 STRIPS', x + w / 2, y + 16, 12, '#9fb4d8', 'center', 800, 'Verdana, sans-serif');
  const sx = (wx) => x + 10 + (wx / WORLD.w) * (w - 20);
  const sy = (wy) => y + 28 + (wy / WORLD.h) * (h - 38);
  for (const th of THERMALS) {
    ctx.fillStyle = th.sleeping ? 'rgba(150,160,190,0.5)' : 'rgba(255,210,75,0.75)';
    ctx.beginPath(); ctx.arc(sx(th.x), sy(th.y), 1.7, 0, TAU); ctx.fill();
  }
  for (const isl of ISLANDS) {
    const isDest = game.route && isl.id === game.route.to;
    ctx.fillStyle = isDest ? '#ffd24b' : '#8fc3a8';
    ctx.beginPath(); ctx.arc(sx(isl.x), sy(isl.y), isDest ? 4.6 : 3, 0, TAU); ctx.fill();
  }
  if (game.route) {
    const dest = ISLANDS[game.route.to];
    ctx.strokeStyle = 'rgba(255,210,75,0.8)'; ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(sx(game.flight.x), sy(game.flight.y)); ctx.lineTo(sx(dest.x), sy(dest.y)); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.save();
  ctx.translate(sx(game.flight.x), sy(game.flight.y));
  ctx.rotate(game.flight.heading);
  ctx.fillStyle = '#ff6a52';
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 2.5); ctx.lineTo(-5.5, 6); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawCockpitFrame(ctx, game) {
  // Windshield pillars, glareshield, nose and the stopped propeller.
  ctx.fillStyle = '#241a14';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(150, 0); ctx.lineTo(215, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, 0); ctx.lineTo(W - 150, 0); ctx.lineTo(W - 215, H); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, W, 46);
  ctx.fillStyle = '#3a2a1e';
  ctx.fillRect(0, 40, W, 8);
  // Nose cowling bottom-centre with dead prop blades across the glass.
  ctx.beginPath();
  ctx.ellipse(W / 2, H - 196, 150, 74, 0, Math.PI, 0);
  ctx.fillStyle = '#a83226'; ctx.fill();
  ctx.strokeStyle = 'rgba(60,18,12,0.6)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.save();
  ctx.translate(W / 2, H - 258);
  ctx.rotate(1.15);
  for (const sgn of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(sgn * 17, -56, sgn * 11, -132);
    ctx.quadraticCurveTo(sgn * 4, -146, 0, -136);
    ctx.quadraticCurveTo(sgn * -9, -80, 0, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(52,36,22,0.96)'; ctx.fill();
    ctx.fillStyle = '#f2e3c8';
    ctx.beginPath(); ctx.ellipse(sgn * 7, -122, 7, 16, sgn * 0.1, 0, TAU); ctx.fill();
  }
  ctx.beginPath(); ctx.arc(0, 0, 17, 0, TAU); ctx.fillStyle = '#2b2b3a'; ctx.fill();
  ctx.restore();
  // Placard every pilot of this airline reads daily.
  plate(ctx, W / 2 - 268, H - 330, 210, 64, 'rgba(122,32,24,0.94)');
  text(ctx, 'ENGINE: DEAD', W / 2 - 163, H - 310, 19, '#ffffff', 'center', 900, 'Verdana, sans-serif');
  text(ctx, 'thermals only!', W / 2 - 163, H - 286, 15, '#ffd9d2', 'center', 700, 'Verdana, sans-serif');
  // Yoke.
  ctx.strokeStyle = '#1c1410'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(W / 2, H - 60); ctx.lineTo(W / 2, H - 138); ctx.stroke();
  ctx.save();
  ctx.translate(W / 2, H - 142);
  ctx.rotate(game.flight.bank * 0.8);
  ctx.beginPath(); ctx.moveTo(-86, 12); ctx.quadraticCurveTo(0, -26, 86, 12); ctx.stroke();
  ctx.restore();
  // Mail sack on the right seat.
  ctx.beginPath(); ctx.ellipse(W - 268, H - 196, 52, 44, 0.1, 0, TAU);
  ctx.fillStyle = '#c9b18a'; ctx.fill();
  ctx.strokeStyle = '#8a6f4a'; ctx.lineWidth = 2.4; ctx.stroke();
  text(ctx, '✉ POST', W - 268, H - 196, 17, '#7a4a2e', 'center', 900, 'Verdana, sans-serif');
}

// --- screens ----------------------------------------------------------------
export const UI = {
  modeButtons: MODES.map((m, i) => ({ id: m.id, x: 64, y: 452 + i * 62, w: 430, h: 52 })),
  mapList: { x: 872, y: 118, w: 372, rowH: 40, rows: 11 },
  startButton: { x: 872, y: 596, w: 372, h: 62 },
  resultButton: { x: 96, y: 596, w: 340, h: 58 },
};

function drawTitle(ctx, game) {
  const grad = ctx.createLinearGradient(0, 0, 560, 0);
  grad.addColorStop(0, 'rgba(13,18,36,0.88)');
  grad.addColorStop(1, 'rgba(13,18,36,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 720, H);
  text(ctx, 'DEAD ENGINE', 64, 104, 72, '#ffffff', 'left', 900);
  text(ctx, 'POST', 64, 172, 72, '#ffd24b', 'left', 900);
  text(ctx, 'Your engine is dead. The thermals', 66, 226, 25, '#f2ead8', 'left', 700);
  text(ctx, 'are your only throttle.', 66, 258, 25, '#f2ead8', 'left', 700);
  text(ctx, 'Ride the gold columns where the birds circle,', 66, 298, 18, '#c9d4ea', 'left', 600, 'Verdana, sans-serif');
  text(ctx, 'glide down between them, and land the post.', 66, 324, 18, '#c9d4ea', 'left', 600, 'Verdana, sans-serif');
  const stats = [
    ['24', 'island airstrips'], ['96', 'thermal columns'], ['48', 'mail routes'],
    ['12', 'weather fronts'], ['36', 'cargoes'], ['60', 'stamps'],
  ];
  stats.forEach(([n, label], i) => {
    const x = 64 + (i % 3) * 152, y = 356 + Math.floor(i / 3) * 46;
    text(ctx, n, x, y, 27, '#ffd24b', 'left', 900, 'Verdana, sans-serif');
    text(ctx, label, x + 44, y + 2, 14.5, '#e8ecf6', 'left', 600, 'Verdana, sans-serif');
  });
  UI.modeButtons.forEach((b, i) => {
    const active = game.mode === b.id;
    rr(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.fillStyle = active ? 'rgba(168,50,38,0.94)' : 'rgba(16,20,38,0.8)';
    ctx.fill();
    ctx.strokeStyle = active ? '#ffd24b' : 'rgba(201,212,234,0.5)';
    ctx.lineWidth = active ? 2.6 : 1.4; ctx.stroke();
    text(ctx, `${i + 1}  ${MODES[i].name}`, b.x + 22, b.y + 20, 20, '#ffffff', 'left', 900);
    text(ctx, MODES[i].blurb, b.x + 22, b.y + 40, 13.5, '#e8dcc8', 'left', 600, 'Verdana, sans-serif');
  });
  text(ctx, `Stamps collected: ${game.stamps.size}/60 · Total pay banked: ${game.banked}`,
    64, 664, 16, '#ffe9b0', 'left', 700, 'Verdana, sans-serif');
  text(ctx, 'ENTER or click a mode to open the chart · A/D bank · W/S pitch · SHIFT dive · SPACE flare · C camera · M chart · P pause',
    64, 694, 13.5, '#aebad2', 'left', 600, 'Verdana, sans-serif');
}

function drawMap(ctx, game) {
  ctx.fillStyle = '#12263e';
  ctx.fillRect(0, 0, W, H);
  // Chart sea with graticule.
  const cx0 = 36, cy0 = 84, cw = 800, ch = 600;
  const sea = ctx.createLinearGradient(0, cy0, 0, cy0 + ch);
  sea.addColorStop(0, '#1d4258'); sea.addColorStop(1, '#14304a');
  rr(ctx, cx0, cy0, cw, ch, 16); ctx.fillStyle = sea; ctx.fill();
  ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 2; ctx.stroke();
  ctx.save();
  rr(ctx, cx0, cy0, cw, ch, 16); ctx.clip();
  ctx.strokeStyle = 'rgba(160,195,220,0.16)'; ctx.lineWidth = 1;
  for (let i = 1; i < 8; i++) {
    ctx.beginPath(); ctx.moveTo(cx0 + (cw / 8) * i, cy0); ctx.lineTo(cx0 + (cw / 8) * i, cy0 + ch); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx0, cy0 + (ch / 6) * i); ctx.lineTo(cx0 + cw, cy0 + (ch / 6) * i); ctx.stroke();
  }
  const sx = (wx) => cx0 + 26 + (wx / WORLD.w) * (cw - 52);
  const sy = (wy) => cy0 + 26 + (wy / WORLD.h) * (ch - 52);
  // Fronts as swirling discs.
  for (const fr of game.fronts) {
    const fx = sx(fr.x), fy = sy(fr.y);
    const fr2 = (fr.radius / WORLD.w) * cw * 0.58;
    ctx.fillStyle = fr.kind === 'storm' ? 'rgba(90,70,140,0.26)'
      : fr.kind === 'sunset' ? 'rgba(255,176,75,0.22)'
      : fr.kind === 'fog' ? 'rgba(205,214,226,0.22)' : 'rgba(110,160,210,0.22)';
    ctx.beginPath(); ctx.arc(fx, fy, fr2, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(240,244,255,0.55)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let a = 0; a < TAU * 2.2; a += 0.22) {
      const r = (a / (TAU * 2.2)) * fr2;
      const x = fx + Math.cos(a + game.time * 0.24 + fr.phase) * r;
      const y = fy + Math.sin(a + game.time * 0.24 + fr.phase) * r * 0.72;
      if (a === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    text(ctx, fr.name, fx, fy, 12.5, '#eef2fb', 'center', 800, 'Verdana, sans-serif');
  }
  // All 48 routes faint, the selected one in gold.
  ctx.lineWidth = 1.2;
  for (const route of ROUTES) {
    if (route.id === game.selectedRoute) continue;
    const a = ISLANDS[route.from], b = ISLANDS[route.to];
    ctx.strokeStyle = 'rgba(255,233,176,0.15)';
    ctx.beginPath(); ctx.moveTo(sx(a.x), sy(a.y)); ctx.lineTo(sx(b.x), sy(b.y)); ctx.stroke();
  }
  const sel = ROUTES[game.selectedRoute];
  const sa = ISLANDS[sel.from], sb = ISLANDS[sel.to];
  ctx.strokeStyle = '#ffd24b'; ctx.lineWidth = 3.4; ctx.setLineDash([11, 7]);
  ctx.beginPath(); ctx.moveTo(sx(sa.x), sy(sa.y)); ctx.lineTo(sx(sb.x), sy(sb.y)); ctx.stroke();
  ctx.setLineDash([]);
  // Thermals: 96 gold dots.
  for (const th of THERMALS) {
    ctx.fillStyle = th.sleeping ? 'rgba(160,170,200,0.65)' : 'rgba(255,210,75,0.9)';
    ctx.beginPath(); ctx.arc(sx(th.x), sy(th.y), 2.6, 0, TAU); ctx.fill();
  }
  // Islands with names and runway ticks.
  for (const isl of ISLANDS) {
    const x = sx(isl.x), y = sy(isl.y);
    const r = 10 + isl.radius / 110;
    ctx.fillStyle = isl.palette[2];
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.74, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = isl.palette[1];
    ctx.beginPath(); ctx.ellipse(x, y - r * 0.16, r * 0.62, r * 0.44, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#f2ead8'; ctx.lineWidth = 2.2;
    const dx = Math.sin(isl.runwayHeading) * r * 0.8, dy = -Math.cos(isl.runwayHeading) * r * 0.8;
    ctx.beginPath(); ctx.moveTo(x - dx, y - dy); ctx.lineTo(x + dx, y + dy); ctx.stroke();
    if (isl.id === sel.from || isl.id === sel.to) {
      ctx.strokeStyle = '#ffd24b'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.ellipse(x, y, r + 5, (r + 5) * 0.74, 0, 0, TAU); ctx.stroke();
    }
    text(ctx, isl.name, x, y + r + 11, 12.5, '#f2ead8', 'center', 700, 'Verdana, sans-serif');
  }
  ctx.restore();

  text(ctx, 'THE POST CHART', 36, 40, 34, '#ffffff', 'left', 900);
  text(ctx, '24 island airstrips · 96 thermals (gold dots) · 12 weather fronts · 48 routes',
    38, 68, 16, '#c9d4ea', 'left', 600, 'Verdana, sans-serif');
  // Compass rose.
  ctx.save();
  ctx.translate(792, 128);
  ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.lineTo(Math.sin(a) * 28, -Math.cos(a) * 28); ctx.stroke();
  }
  text(ctx, 'N', 0, -40, 16, '#ff8a7a', 'center', 900, 'Verdana, sans-serif');
  ctx.restore();

  // Route ledger, right side.
  const { x: lx, y: ly, w: lw, rowH, rows } = UI.mapList;
  text(ctx, `MAIL ROUTES · ${MODES.find((m) => m.id === game.mode).name.toUpperCase()}`,
    lx, 40, 21, '#ffe9b0', 'left', 900);
  text(ctx, '↑↓ or click to choose · ENTER flies', lx, 68, 14.5, '#c9d4ea', 'left', 600, 'Verdana, sans-serif');
  const start = clamp(game.selectedRoute - 5, 0, 48 - rows);
  for (let i = 0; i < rows; i++) {
    const route = ROUTES[start + i];
    const y = ly + i * rowH;
    const active = route.id === game.selectedRoute;
    rr(ctx, lx, y, lw, rowH - 5, 8);
    ctx.fillStyle = active ? 'rgba(168,50,38,0.95)' : 'rgba(255,255,255,0.07)';
    ctx.fill();
    if (active) { ctx.strokeStyle = '#ffd24b'; ctx.lineWidth = 2; ctx.stroke(); }
    const from = ISLANDS[route.from], to = ISLANDS[route.to];
    text(ctx, `${route.id + 1}. ${from.name} → ${to.name}`, lx + 14, y + 13, 15.5, '#ffffff', 'left', 800, 'Verdana, sans-serif');
    text(ctx, `${(route.dist / 1000).toFixed(1)} km · ${CARGOES[route.cargo].name.slice(0, 34)} · pay ${route.pay}`,
      lx + 14, y + 29, 12.5, active ? '#ffe9b0' : '#aebad2', 'left', 600, 'Verdana, sans-serif');
  }
  const cargo = CARGOES[sel.cargo];
  text(ctx, `Cargo: ${cargo.name.slice(0, 38)} — ${cargo.kg} kg.`,
    lx + 2, 578, 14, '#e8ecf6', 'left', 600, 'Verdana, sans-serif');
  const b = UI.startButton;
  rr(ctx, b.x, b.y, b.w, b.h, 13);
  ctx.fillStyle = '#a83226'; ctx.fill();
  ctx.strokeStyle = '#ffd24b'; ctx.lineWidth = 2.6; ctx.stroke();
  text(ctx, `✈  FLY ROUTE ${sel.id + 1} — ENGINE OFF`, b.x + b.w / 2, b.y + b.h / 2 + 1, 21, '#ffffff', 'center', 900, 'Verdana, sans-serif');
  text(ctx, `Stamps ${game.stamps.size}/60 · banked ${game.banked} · ESC title`,
    lx, 690, 14.5, '#aebad2', 'left', 600, 'Verdana, sans-serif');
}

function drawStampWall(ctx, game, x, y, w) {
  text(ctx, `STAMP WALL · ${game.stamps.size}/60`, x, y, 17, '#ffe9b0', 'left', 900, 'Verdana, sans-serif');
  const cols = 10, cell = (w - (cols - 1) * 6) / cols;
  STAMPS.forEach((stamp, i) => {
    const sx = x + (i % cols) * (cell + 6);
    const sy = y + 20 + Math.floor(i / cols) * (cell + 6);
    const earned = game.stamps.has(stamp.id);
    rr(ctx, sx, sy, cell, cell, 5);
    ctx.fillStyle = earned
      ? ['#c96f4a', '#5d7a9e', '#a83226', '#6f9a4e'][['island', 'front', 'feat', 'cargo'].indexOf(stamp.kind)]
      : 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.strokeStyle = earned ? '#ffe9b0' : 'rgba(255,255,255,0.28)';
    ctx.setLineDash([3, 3]); ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]);
    text(ctx, earned ? '✉' : '·', sx + cell / 2, sy + cell / 2 + 1, cell * 0.52,
      earned ? '#fff6dd' : 'rgba(255,255,255,0.4)', 'center', 700, 'Verdana, sans-serif');
  });
  return y + 20 + 6 * (cell + 6);
}

function drawResult(ctx, game) {
  const r = game.result;
  ctx.fillStyle = 'rgba(10,14,28,0.45)';
  ctx.fillRect(0, 0, W, H);
  plate(ctx, 72, 64, 560, 510, 'rgba(16,20,38,0.92)');
  const route = ROUTES[r.routeId];
  text(ctx, r.delivered ? 'POST DELIVERED' : 'POST LOST', 104, 112, 40,
    r.delivered ? '#7fe8a8' : '#ff9a8a', 'left', 900);
  text(ctx, `Route ${route.id + 1} · ${ISLANDS[route.from].name} → ${ISLANDS[route.to].name}`,
    104, 150, 18, '#e8ecf6', 'left', 700, 'Verdana, sans-serif');
  text(ctx, `Landing: ${r.grade} · sink ${r.sinkAtTouch} m/s · ${r.speedAtTouch} kt · alignment ${r.alignDeg}°`,
    104, 182, 16, '#c9d4ea', 'left', 600, 'Verdana, sans-serif');
  const lines = [
    ['Route pay', r.pay],
    ['Rings threaded', `${r.ringsTaken}/${r.ringsTotal}  (+${r.ringBonus})`],
    ['Time bonus', `+${r.timeBonus}`],
    ['Altitude to spare', `+${r.altBonus}`],
    ['Cargo condition', r.cargoDamage === 0 ? 'perfect' : r.cargoDamage === 1 ? 'dented (−25%)' : 'ruined (−60%)'],
    ['TOTAL', r.total],
  ];
  lines.forEach(([label, value], i) => {
    const y = 226 + i * 34;
    const last = i === lines.length - 1;
    if (last) { ctx.strokeStyle = '#c9a45c'; ctx.beginPath(); ctx.moveTo(104, y - 18); ctx.lineTo(600, y - 18); ctx.stroke(); }
    text(ctx, label, 104, y, last ? 21 : 17, last ? '#ffd24b' : '#e8ecf6', 'left', last ? 900 : 600, 'Verdana, sans-serif');
    text(ctx, String(value), 600, y, last ? 24 : 17, last ? '#ffd24b' : '#ffffff', 'right', 900, 'Verdana, sans-serif');
  });
  if (r.newStamps.length) {
    text(ctx, `New stamps: ${r.newStamps.map((id) => STAMPS[id].name).join(' · ')}`,
      104, 452, 15.5, '#ffe9b0', 'left', 700, 'Verdana, sans-serif');
  }
  text(ctx, `“${r.postmasterLine}”`, 104, 492, 16.5, '#c9d4ea', 'left', 600);
  text(ctx, `— ${ISLANDS[route.to].postmaster}, ${ISLANDS[route.to].name}`, 104, 520, 14.5, '#8fa2c4', 'left', 600, 'Verdana, sans-serif');
  const b = UI.resultButton;
  rr(ctx, b.x, b.y, b.w, b.h, 12);
  ctx.fillStyle = '#a83226'; ctx.fill();
  ctx.strokeStyle = '#ffd24b'; ctx.lineWidth = 2.4; ctx.stroke();
  text(ctx, 'ENTER · BACK TO THE CHART', b.x + b.w / 2, b.y + b.h / 2 + 1, 18, '#ffffff', 'center', 900, 'Verdana, sans-serif');
  plate(ctx, 680, 64, 528, 510, 'rgba(16,20,38,0.92)');
  drawStampWall(ctx, game, 712, 104, 464);
  text(ctx, '24 island postmarks · 12 front survivors', 712, 500, 15, '#c9d4ea', 'left', 600, 'Verdana, sans-serif');
  text(ctx, '12 flying feats · 12 cargo honours', 712, 526, 15, '#c9d4ea', 'left', 600, 'Verdana, sans-serif');
}

function drawOverlay(ctx, game) {
  if (game.paused) {
    ctx.fillStyle = 'rgba(10,14,28,0.62)';
    ctx.fillRect(0, 0, W, H);
    plate(ctx, W / 2 - 300, 190, 600, 330, 'rgba(16,20,38,0.95)');
    text(ctx, 'PAUSED — ENGINE STILL DEAD', W / 2, 240, 30, '#ffffff', 'center', 900);
    const rows = [
      ['A / D or ← →', 'bank into the turn'],
      ['W / S or ↑ ↓', 'pitch: climb trades speed, dive buys it'],
      ['Mouse', 'hold and steer toward the pointer'],
      ['SHIFT', 'dive hard'],
      ['SPACE', 'flare for touchdown'],
      ['C', 'chase / cockpit camera'],
      ['M', 'route chart'],
      ['P', 'pause'],
    ];
    rows.forEach(([k, v], i) => {
      text(ctx, k, W / 2 - 260, 292 + i * 27, 16, '#ffd24b', 'left', 800, 'Verdana, sans-serif');
      text(ctx, v, W / 2 - 60, 292 + i * 27, 16, '#e8ecf6', 'left', 600, 'Verdana, sans-serif');
    });
  }
}

// --- main entry -------------------------------------------------------------
export function render(ctx, game) {
  ctx.clearRect(0, 0, W, H);
  if (game.screen === 'map') {
    drawMap(ctx, game);
    return;
  }
  const cam = makeCamera(game);
  // World layer rolls with the bank; HUD and panel stay level.
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-game.flight.bank * 0.5);
  ctx.translate(-W / 2, -H / 2);
  drawSkySea(ctx, game, cam);
  drawClouds(ctx, game, cam);
  drawIslands(ctx, game, cam);
  drawThermals(ctx, game, cam);
  drawRings(ctx, game, cam);
  ctx.restore();

  drawWeather(ctx, game);

  if (game.screen === 'title') {
    drawPlane(ctx, game);
    drawTitle(ctx, game);
    return;
  }
  if (game.screen === 'result') {
    drawPlane(ctx, game);
  } else if (game.camera === 'cockpit') {
    drawCockpitFrame(ctx, game);
    instrumentPanel(ctx, game, true);
  } else {
    drawPlane(ctx, game);
    instrumentPanel(ctx, game, false);
  }
  if (game.screen === 'flight') drawHUD(ctx, game);
  if (game.screen === 'result') drawResult(ctx, game);
  drawOverlay(ctx, game);
}
