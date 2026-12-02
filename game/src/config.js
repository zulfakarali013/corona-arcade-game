// CORONA's tuning table: the field, the colours and every number the world and the renderer
// share. One place to balance the game; nothing here decides anything on its own.

export const FIELD = {
  width: 1280,
  height: 800,
  centerX: 640,
  centerY: 408,
  spawnRadius: 618, // where Umbral Shards gather before they dive
  despawnRadius: 690, // bolts and shards past this are gone
};

export const HEARTH = {
  radius: 34, // the little sun at the centre; shards that touch it cost a heart
  startHearts: 3,
  maxHearts: 6,
};

export const KEEPER = {
  ringRadius: 128, // the corona ring the keeper orbits on
  turnSpeed: 3.6, // radians a second on the keys
  mouseTurnSpeed: 11, // radians a second homing to the mouse angle
  fireInterval: 0.16, // seconds between sunbolts
  boltSpeed: 780,
  boltRadius: 5,
  radius: 13, // the keeper's own hull, for shard collisions
  dashTime: 0.14, // seconds a dash lasts
  dashBoost: 4.6, // turn-speed multiplier while dashing
  dashCooldown: 1.1,
  respawnTime: 1.5,
  invulnerableTime: 2.5,
};

export const BRINK_RADIUS = 205; // kills inside this ring pay the Brink Bonus
export const BRINK_MULTIPLIER = 3;
export const COMBO_WINDOW = 2.6; // seconds without a kill before the combo cools
export const COMBO_PER_TIER = 8; // kills per +1 score multiplier
export const MAX_MULTIPLIER = 5;

export const STEP = 1 / 120; // the fixed simulation step, seconds

export const COLORS = {
  void: '#05060e',
  nebulaA: '#131a3a',
  nebulaB: '#2a1140',
  star: '#cdd8ff',
  hearthCore: '#fff3c4',
  hearthMid: '#ffb347',
  hearthEdge: '#ff7847',
  ring: '#ffd98a',
  brink: '#ffcf6e',
  keeper: '#aef3ff',
  keeperFlame: '#57c8ff',
  bolt: '#ffe9a8',
  heart: '#ffb347',
  text: '#f4ecd8',
  dim: '#8b93b8',
  danger: '#ff5d7a',
  shardRim: '#c9a7ff',
  shardBody: '#241b3d',
  powers: {
    rapid: '#7dffce',
    spread: '#ffd166',
    shield: '#7dd7ff',
    nova: '#ff9df5',
  },
};

// The Umbral Shards. hp in sunbolt hits, speed in px a second toward the Hearth, score at x1.
// `spawn` is the weight the night director draws from once the shard's first night has come.
export const SHARD_TYPES = {
  drifter: { hp: 1, speed: 52, radius: 19, score: 50, fromNight: 1, weight: 10 },
  mite: { hp: 1, speed: 96, radius: 10, score: 25, fromNight: 1, weight: 0 }, // only from splitters and the boss
  dart: { hp: 1, speed: 66, radius: 14, score: 80, fromNight: 2, weight: 6 }, // pauses, then lunges at 340
  weaver: { hp: 2, speed: 58, radius: 17, score: 90, fromNight: 2, weight: 6 }, // spirals as it dives
  splitter: { hp: 3, speed: 40, radius: 26, score: 100, fromNight: 3, weight: 5 }, // bursts into 3 mites
  bulwark: { hp: 6, speed: 30, radius: 29, score: 200, fromNight: 4, weight: 3 }, // slow armour
};

export const BOSS = {
  name: 'THE ECLIPSE',
  radius: 62,
  orbitRadius: 302,
  baseHp: 55,
  hpPerTier: 18,
  score: 2000,
  every: 5, // a boss night every fifth night
};

// Power cores a falling shard can drop: kind, weight, and how long the gift lasts (0 = instant
// or until spent). Colours live in COLORS.powers.
export const POWER_TYPES = {
  rapid: { weight: 36, duration: 10, label: 'RAPID EMBERS' },
  spread: { weight: 33, duration: 10, label: 'TRINE BOLTS' },
  shield: { weight: 19, duration: 0, label: 'AEGIS' },
  nova: { weight: 12, duration: 0, label: 'NOVA' },
};
export const CORE_DROP_CHANCE = 0.13;
