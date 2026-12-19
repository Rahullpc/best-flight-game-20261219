// world.js — the archipelago of DEAD ENGINE POST.
// 24 named island airstrips, each with its own terrain kind, runway, windsock
// and post office; 96 thermal columns (4 per island) with individual lift,
// radius and drift. All generated from fixed seeds: same sky every flight.

import { mulberry32, hashSeed, TAU } from './rng.js';

export const WORLD = { w: 26000, h: 17500 }; // metres of charted sea

// name, terrain kind, postmaster, island radius (m), summit height (m)
const ISLAND_DEFS = [
  ['Kota Kanal', 'canal-city', 'Postmistress Sari', 1500, 60],
  ['Mercusuar Timur', 'lighthouse', 'Keeper Bram', 900, 140],
  ['Gunung Api Kecil', 'volcano', 'Postmaster Raka', 1700, 620],
  ['Terasering Padi', 'terraces', 'Postmistress Wulan', 1600, 220],
  ['Pelabuhan Garam', 'salt-harbor', 'Postmaster Dimas', 1300, 45],
  ['Hutan Pinus Utara', 'pine', 'Postmistress Laksmi', 1500, 310],
  ['Karang Biru', 'coral', 'Postmaster Made', 1100, 35],
  ['Observatorium Bulan', 'observatory', 'Dr. Nadia', 1000, 480],
  ['Desa Nelayan Senja', 'fishing', 'Postmistress Rina', 1200, 55],
  ['Bukit Kincir Angin', 'windmills', 'Postmaster Joris', 1400, 260],
  ['Kebun Kopi Tinggi', 'coffee', 'Postmistress Ayu', 1500, 390],
  ['Rawa Bakau', 'mangrove', 'Postmaster Fajar', 1600, 30],
  ['Kota Jam Tua', 'clock-town', 'Postmistress Marta', 1250, 120],
  ['Padang Rumput Kuda', 'grassland', 'Postmaster Bima', 1700, 90],
  ['Tebing Kapur Putih', 'chalk-cliffs', 'Postmistress Elin', 1300, 280],
  ['Danau Cermin', 'lake', 'Postmaster Yusuf', 1450, 150],
  ['Benteng Pelabuhan', 'fort', 'Postmistress Hana', 1150, 180],
  ['Kebun Rempah', 'spice', 'Postmaster Arif', 1500, 200],
  ['Pulau Kura-Kura', 'turtle', 'Postmistress Dewi', 1350, 110],
  ['Sawah Garam Selatan', 'salt-pans', 'Postmaster Eko', 1550, 25],
  ['Hutan Bambu', 'bamboo', 'Postmistress Intan', 1400, 240],
  ['Kota Tambang Timah', 'mine', 'Postmaster Viktor', 1300, 330],
  ['Tanjung Layar', 'sail-cape', 'Postmistress Laila', 1200, 170],
  ['Puncak Salju Kecil', 'snowcap', 'Postmaster Gede', 1600, 780],
];

const PALETTES = {
  'canal-city': ['#c96f4a', '#e8b04b', '#7fa653'],
  lighthouse: ['#8a9a5b', '#d9c27a', '#b5533c'],
  volcano: ['#5d4a3a', '#8c6a4f', '#3f5a3a'],
  terraces: ['#6fae4e', '#a8c256', '#d9c27a'],
  'salt-harbor': ['#d9c9a3', '#b08968', '#7fa653'],
  pine: ['#2f5d3a', '#47784f', '#8a9a5b'],
  coral: ['#e6d3a3', '#7fc8a9', '#4e9a8f'],
  observatory: ['#6b6f8e', '#9a9ec2', '#4a5d3a'],
  fishing: ['#d9b380', '#b5533c', '#5d8a66'],
  windmills: ['#a8c256', '#d9c27a', '#e8e3d3'],
  coffee: ['#4a6b3a', '#6f9a4e', '#8c5a3a'],
  mangrove: ['#3a6b4f', '#5d8a66', '#2f4a3a'],
  'clock-town': ['#c98a5a', '#e0c084', '#7a5a8e'],
  grassland: ['#b5c25e', '#d9c27a', '#8a9a5b'],
  'chalk-cliffs': ['#e8e3d3', '#c9c2ae', '#7fa653'],
  lake: ['#5d8a66', '#7fc8c9', '#a8c256'],
  fort: ['#9a8a76', '#b5533c', '#6b7a4a'],
  spice: ['#7a4a6b', '#c96f4a', '#6fae4e'],
  turtle: ['#6f9a6b', '#a8c256', '#d9c27a'],
  'salt-pans': ['#ece5d3', '#d9c9a3', '#e8b04b'],
  bamboo: ['#5d9a4e', '#8fc256', '#3a6b3a'],
  mine: ['#7a6a5a', '#a88a6a', '#5d4a3a'],
  'sail-cape': ['#8a9a5b', '#d9c27a', '#4e7a8f'],
  snowcap: ['#6b7a8e', '#e8eef2', '#4a5d3a'],
};

function buildIslands() {
  const rng = mulberry32(hashSeed('dead-engine-post-archipelago'));
  const cols = 6, rows = 4;
  return ISLAND_DEFS.map(([name, kind, postmaster, radius, summit], i) => {
    const col = i % cols, row = Math.floor(i / cols);
    // Stagger rows so the chart reads as an archipelago, not a grid.
    const x = 2600 + col * 4150 + (row % 2 ? 900 : -300) + (rng() - 0.5) * 1400;
    const y = 2400 + row * 4300 + (rng() - 0.5) * 1500;
    const runwayHeading = Math.floor(rng() * 12) * (TAU / 12) + (rng() - 0.5) * 0.2;
    const shape = [];
    const lobes = 14;
    for (let k = 0; k < lobes; k++) {
      const a = (k / lobes) * TAU;
      shape.push({ a, r: radius * (0.72 + rng() * 0.42) });
    }
    // Deterministic set dressing: houses, trees, boats, lamps in local coords.
    const props = [];
    const propRng = mulberry32(hashSeed('props-' + name));
    const houseCount = kind === 'canal-city' || kind === 'clock-town' ? 46 : 22;
    for (let k = 0; k < houseCount; k++) {
      const a = propRng() * TAU, rr = radius * (0.18 + propRng() * 0.55);
      props.push({ t: 'house', x: Math.cos(a) * rr, y: Math.sin(a) * rr * 0.82, s: 26 + propRng() * 30, hue: propRng() });
    }
    for (let k = 0; k < 60; k++) {
      const a = propRng() * TAU, rr = radius * (0.25 + propRng() * 0.62);
      props.push({ t: 'tree', x: Math.cos(a) * rr, y: Math.sin(a) * rr * 0.82, s: 30 + propRng() * 46, hue: propRng() });
    }
    for (let k = 0; k < 7; k++) {
      const a = propRng() * TAU, rr = radius * (1.08 + propRng() * 0.35);
      props.push({ t: 'boat', x: Math.cos(a) * rr, y: Math.sin(a) * rr * 0.82, s: 34 + propRng() * 26, hue: propRng(), a: propRng() * TAU });
    }
    return {
      id: i, name, kind, postmaster, x, y, radius, summit,
      elevation: Math.round(18 + summit * 0.12),
      runwayHeading,
      runwayLength: 620 + Math.round(rng() * 380),
      palette: PALETTES[kind],
      shape, props,
      seed: hashSeed(name),
    };
  });
}

export const ISLANDS = buildIslands();

// 96 thermals: exactly four anchored around every island. Strength, radius
// and wind drift differ per column; a few are "sleeping" until a front passes.
function buildThermals() {
  const out = [];
  for (const isl of ISLANDS) {
    const rng = mulberry32(hashSeed('thermals-' + isl.name));
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + rng() * 1.1;
      const dist = isl.radius * (0.9 + rng() * 1.15);
      out.push({
        id: out.length,
        island: isl.id,
        x: isl.x + Math.cos(a) * dist,
        y: isl.y + Math.sin(a) * dist * 0.85,
        radius: Math.round(300 + rng() * 260),
        strength: Math.round((2.1 + rng() * 3.4) * 10) / 10, // m/s at the core
        top: Math.round(1500 + rng() * 1300), // metres where the column dies
        drift: (rng() - 0.5) * 0.6,
        phase: rng() * TAU,
        birds: 5 + Math.floor(rng() * 6),
        sleeping: rng() < 0.14,
      });
    }
  }
  return out;
}

export const THERMALS = buildThermals();

export function islandById(id) { return ISLANDS[id]; }

// Height of the ground under a point (sea = 0). Smooth cone per island so a
// low glide over a summit is a real decision, not a wall.
export function groundHeight(x, y) {
  let h = 0;
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dy = (y - isl.y) / 0.82;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < isl.radius * 1.15) {
      const t = 1 - d / (isl.radius * 1.15);
      h = Math.max(h, isl.summit * t * t * (3 - 2 * t));
    }
  }
  return h;
}
