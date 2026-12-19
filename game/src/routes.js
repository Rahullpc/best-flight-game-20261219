// routes.js — the post office ledger of DEAD ENGINE POST.
// 48 mail routes between the 24 island airstrips, 36 cargoes whose weight
// and fragility change how the dead-engine plane glides and lands, 12 named
// weather fronts that move across the chart, and 60 collectible stamps.

import { ISLANDS } from './world.js';
import { mulberry32, hashSeed } from './rng.js';

// name, kg, fragile 0..2, perishable minutes (0 = keeps), note
const CARGO_DEFS = [
  ['Medicine for the lighthouse keeper', 18, 2, 0, 'glass vials, keep level'],
  ['Love letters, tied with string', 4, 0, 0, 'light as gossip'],
  ['Live reef fish in a sloshing tank', 42, 2, 25, 'bank gently or they faint'],
  ['The clock-town mainspring', 26, 1, 0, 'one tick per island'],
  ['Coffee seedlings in wet sacks', 30, 1, 40, 'must not dry out'],
  ['Wedding cake, three tiers', 22, 2, 0, 'the bride is watching'],
  ['Salted eggs for the ferry crew', 16, 2, 0, 'each one signed'],
  ['A violin with a loose bridge', 6, 2, 0, 'it hums in thermals'],
  ['Charts of unmapped reefs', 3, 0, 0, 'do not fold the sea'],
  ['Goat cheese, very ripe', 20, 0, 35, 'the cockpit will know'],
  ['Spare windsock, striped', 8, 0, 0, 'for the strip that lost hers'],
  ['Birthday fireworks', 34, 1, 0, 'keep away from lightning'],
  ['Fresh orchids for a funeral', 9, 2, 30, 'white, and in a hurry'],
  ['The postmaster’s spectacles', 2, 2, 0, 'he cannot read without them'],
  ['Dried spice sacks (clove)', 38, 0, 0, 'smells like money'],
  ['A kitten in a basket', 7, 2, 0, 'named Captain'],
  ['Radio valves in straw', 14, 2, 0, 'the island is off air'],
  ['Sourdough starter, bubbling', 11, 1, 45, 'older than the airstrip'],
  ['Pearl divers’ air hose', 44, 0, 0, 'heavy coil, aft hold'],
  ['Exam papers, sealed', 5, 0, 0, 'no peeking at altitude'],
  ['Mangoes for the observatory', 24, 1, 50, 'astronomers get hungry'],
  ['A wedding dress in tissue', 6, 1, 0, 'the wind must not see it'],
  ['Iron nails for the jetty', 48, 0, 0, 'the heaviest post there is'],
  ['Kite festival banners', 12, 0, 0, 'they want to fly themselves'],
  ['Blood plasma, iced', 19, 2, 20, 'the ice is the deadline'],
  ['Chess set, one pawn missing', 8, 1, 0, 'the rematch is Friday'],
  ['Bees in a travelling hive', 28, 2, 0, 'land soft, land very soft'],
  ['Typewriter ribbons', 4, 0, 0, 'the newspaper waits'],
  ['Sea turtle eggs (rescue)', 15, 2, 0, 'warm, dark, gentle'],
  ['A telescope lens, wrapped', 21, 2, 0, 'one scratch ends astronomy'],
  ['Rice for the terrace village', 46, 0, 0, 'every grain counted'],
  ['Gramophone records', 13, 2, 0, 'waltzes only, by request'],
  ['Storm lanterns, trimmed', 17, 1, 0, 'before the front arrives'],
  ['Baby banana plants', 27, 1, 55, 'green passengers'],
  ['The mayor’s speech (rewritten)', 2, 0, 0, 'third draft, final-final'],
  ['Gold leaf for the temple roof', 10, 2, 0, 'worth more than the plane'],
];

export const CARGOES = CARGO_DEFS.map(([name, kg, fragile, perishable, note], i) => ({
  id: i, name, kg, fragile, perishable, note,
}));

// 12 named fronts. kind drives the rule: crosswind pushes, rain presses
// thermals down, fog hides the strip, storm does all three, sunset is calm
// gold that strengthens every column it touches.
const FRONT_DEFS = [
  ['Front Kala', 'storm', 5200, 9],
  ['Front Sinta', 'rain', 4200, 6],
  ['Front Bara', 'crosswind', 4600, 8],
  ['Front Embun', 'fog', 3800, 3],
  ['Front Jingga', 'sunset', 5000, 2],
  ['Front Petir', 'storm', 4400, 11],
  ['Front Gerimis', 'rain', 3600, 5],
  ['Front Samudra', 'crosswind', 5600, 10],
  ['Front Kabut Pagi', 'fog', 3400, 2],
  ['Front Senja Emas', 'sunset', 4800, 1],
  ['Front Topan Kecil', 'storm', 4000, 12],
  ['Front Angin Lalu', 'crosswind', 3900, 7],
];

export const FRONTS = FRONT_DEFS.map(([name, kind, radius, wind], i) => {
  const rng = mulberry32(hashSeed('front-' + name));
  return {
    id: i, name, kind, radius, wind,
    x: 3000 + rng() * 20000, y: 2500 + rng() * 12500,
    vx: (rng() - 0.5) * 14, vy: (rng() - 0.5) * 9,
    windDir: rng() * Math.PI * 2,
    phase: rng() * Math.PI * 2,
  };
});

// 48 routes: each island sends post to two others — a near hop to a close
// neighbour and a longer chain to a farther island that needs thermal
// planning. Neighbours are picked by real chart distance, so every route is
// glideable: 3–10 km, never a 20 km slog. Pay, deadline and rings scale
// with distance; cargo rotates through all 36.
export const ROUTES = (() => {
  const out = [];
  for (let i = 0; i < 24; i++) {
    const from = ISLANDS[i];
    const byDist = ISLANDS
      .filter((o) => o.id !== i)
      .map((o) => ({ o, d: Math.hypot(o.x - from.x, o.y - from.y) }))
      .sort((a, b) => a.d - b.d);
    for (const pick of [byDist[1], byDist[5]]) {
      const to = pick.o;
      const dx = to.x - from.x, dy = to.y - from.y;
      const dist = Math.round(Math.sqrt(dx * dx + dy * dy));
      const cargo = CARGOES[out.length % 36];
      out.push({
        id: out.length,
        from: from.id, to: to.id, dist,
        cargo: cargo.id,
        pay: Math.round(40 + dist / 90 + cargo.kg * 0.8),
        deadline: Math.round(150 + dist / 38), // seconds of gliding
        rings: dist > 9000 ? 4 : dist > 6000 ? 3 : 2,
        name: `Route ${out.length + 1}`,
      });
    }
  }
  return out;
})();

// 60 stamps: 24 island postmarks, 12 front survivors, 12 craft feats,
// 12 cargo honours. Earned stamps persist in localStorage.
export const STAMPS = (() => {
  const out = [];
  for (const isl of ISLANDS) out.push({ id: out.length, kind: 'island', name: isl.name, hint: `Land at ${isl.name}` });
  for (const f of FRONTS) out.push({ id: out.length, kind: 'front', name: f.name, hint: `Deliver through ${f.name}` });
  const feats = [
    'Greased Landing', 'Dead-Stick Ace', 'Thermal Shepherd', 'Ring Runner',
    'No Thermal Wasted', 'Stall Recovered', 'Night Post', 'Storm Shift Veteran',
    'Feather Touch', 'Long Chain', 'Last Light', 'Perfect Post',
  ];
  for (const name of feats) out.push({ id: out.length, kind: 'feat', name, hint: 'A flying feat' });
  const honours = [
    'Medicine Delivered', 'Cake Intact', 'Fish Still Swimming', 'Bees Unharmed',
    'Plasma On Ice', 'Gold Leaf Safe', 'Kitten Asleep', 'Violin Singing',
    'Eggs Unbroken', 'Lens Unscratched', 'Letters Dry', 'Fireworks Unexploded',
  ];
  for (const name of honours) out.push({ id: out.length, kind: 'cargo', name, hint: 'A cargo honour' });
  return out;
})();

export const MODES = [
  { id: 'campaign', name: 'Campaign', blurb: 'Fly the 48 routes in order, island to island.' },
  { id: 'free', name: 'Free Post', blurb: 'Pick any route on the chart and fly it.' },
  { id: 'storm', name: 'Storm Shift', blurb: 'Night shift: fronts crowd in, thermals sulk, pay doubles.' },
];
