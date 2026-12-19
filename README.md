# DEAD ENGINE POST — your engine is dead, the thermals are your only throttle: ride 96 rising columns between 24 island airstrips · 48 mail routes, 12 weather fronts, 36 cargoes, 60 stamps

[![make.fun competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Rahullpc/best-flight-game-20261219/rank.svg)](https://make.fun)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Rahullpc/best-flight-game-20261219/reward.svg)](https://make.fun)

A mail-plane flight game with **no throttle at all**, built for
[make.fun](https://make.fun). The engine died over an archipelago at sunset.
Pitch trades speed for height, the glide polar decides the sink, and the
only way up is a **thermal column** — gold glass standing on the sea with
birds spiralling inside it. Between columns you are always coming down, so
every route is a chain of decisions: which thermal, how high to climb before
the long glide, what the cargo weighs, and whether the weather front ahead
has crushed the lift you were counting on.

## How to play

- Open `game/index.html` in desktop Chrome (or `node serve.ts` and visit
  `/game/`). Pick a mode, choose a route on the post chart, fly.
- `A`/`D` or `←`/`→` bank · `W`/`S` or `↑`/`↓` pitch (climb trades speed,
  dive buys it back) · hold the **mouse** to steer toward the pointer ·
  `SHIFT` dive hard · `SPACE` flare for touchdown · `C` chase/cockpit camera ·
  `M` route chart · `P` pause · `B` sound.
- Fly into a gold thermal column to climb; the lift meter and variometer
  beeps tell you how the column feels. Thread the gold rings for bonus pay.
- Land on the destination strip aligned and gentle: greased, firm, hard,
  ground loop or crash — fragile cargo remembers. Too slow and you stall:
  nose down, rebuild speed, live.

## Measured scale (in the data and rules, not marketing)

| Thing | Count |
|---|---|
| Island airstrips | **24** named islands — Kota Kanal, Mercusuar Timur, Gunung Api Kecil, Terasering Padi, … each with its own terrain, runway heading, postmaster and set dressing |
| Thermal columns | **96** — four per island, individual lift (2.1–5.5 m/s), radius, top and drift; some sleep until a sunset front wakes them |
| Mail routes | **48** — every island sends post on a near hop and a long thermal chain, with pay, deadline and 2–4 ring gates |
| Weather fronts | **12** named fronts — storm, rain, fog, crosswind and sunset — moving across the chart, pressing thermals down or feeding them |
| Cargoes | **36** — medicine, live reef fish, a wedding cake, bees, blood plasma on ice… weight raises stall speed, fragility grades the landing |
| Stamps | **60** collectible — 24 island postmarks, 12 front survivors, 12 flying feats, 12 cargo honours |
| Modes | **3** — Campaign (48 routes in order), Free Post, Storm Shift (night, fronts crowd in, pay doubles) |
| Assets | 0 image/audio files — every pixel and sound is procedural, no network requests |

## The physics, honestly

- Glide polar: minimum sink 0.92 m/s at 24 m/s best-glide, worsening with
  speed error, cargo weight and bank load factor.
- Thermal lift is strongest at the core and fades with distance and near
  the column top; rain and storm fronts multiply it down, sunset fronts up.
- Stall speed rises with cargo (15.5 m/s empty, +0.045 per kg); a stall
  drops the nose, spikes the sink, and recovers in the dive.
- Landing grade reads sink rate, touchdown speed and runway alignment.

## Layout

- `game/` — the playable static game (`index.html` + `src/` modules:
  `world.js` archipelago, `routes.js` ledger, `physics.js` glide model,
  `render.js` pseudo-3D chase/cockpit renderer and lit instruments,
  `audio.js` procedural wind/variometer, `main.js` state and input).
- `main.ts` — Node 22 entry that copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`.
- `screenshots/` — four real renders: thermal chase view, cockpit final
  approach, the post chart, and a storm-shift delivery with the stamp wall.
- `serve.ts` — tiny static server for local play-testing.

MIT licensed. The propeller is stopped. The birds know the way up.
