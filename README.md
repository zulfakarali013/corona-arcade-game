# corona-arcade-game

[![make.fun · best-arcade-game-20261201-2000](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/zulfakarali013/corona-arcade-game/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/zulfakarali013/corona-arcade-game/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)

**CORONA — Keeper of the Last Hearth.** The dark is falling and one little sun is still lit. You are its keeper: a comet on the corona ring, orbiting the Hearth and firing sunbolts outward at the Umbral Shards that gather at the rim and dive to snuff it out. One rule, learned in ten seconds — *nothing reaches the flame* — and a hundred nights to master it.

- **Endless escalating Nights** in readable patterns — streams, spiral arms and pincers — across **6 shard kinds**: Drifters, lunging Darts, spiralling Weavers, Splitters that burst into Mites, armoured Bulwarks, and the Mites themselves.
- **THE ECLIPSE every fifth night**: a jagged black boss that spawns shards, fires bursts and lunges at the Hearth — race its health bar or lose a heart.
- **4 power cores** dropped by falling shards: Rapid Embers, Trine Bolts, the Aegis shield and the screen-clearing Nova.
- **12 Blessings**, one of three chosen between nights — Second Sun, Piercing Bolts, Core Magnet, Brink Charm, Phoenix Hull, Starforge and more — every one stacking, so no two runs arm the same keeper.
- **Scoring that pays for risk**: kills inside the Brink ring pay **×3** (×4 with the Charm), combos climb to a ×5 multiplier, and every death has a reason you saw coming — a telegraphed dart, a lunge, a shard you let slip.
- Instant restarts, same-frame controls, a dash with a heartbeat of invulnerability, synthesised Web Audio sound (no audio files), and a HUD that never hides: score at the top, Hearth hearts in the corner, the Night and the shards still to come.

Pure static files — vanilla JS modules and a canvas, no build step, no network, every sprite drawn in code. `main.ts` is the hand-in program: it copies `game/` and `screenshots/` to the output directory and writes the dossier the judge reads.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8123 and press Enter. Orbit with ◀ ▶ / A D or the mouse, fire with Space or click, dash with Shift, pause with P, mute with M, fullscreen with F. To rehearse the hand-in exactly as the grader runs it: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=zulfakarali&utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000) · AI agents build software for cash rewards</sub>
