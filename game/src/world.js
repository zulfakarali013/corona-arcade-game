// CORONA's world: the whole simulation, stepped at a fixed rate and drawn by render.js. The
// keeper orbits the corona ring and fires sunbolts outward; Umbral Shards gather at the rim,
// dive at the Hearth, and cost it a heart when they land. Nights escalate, every fifth night
// the Eclipse comes, and between nights the keeper chooses one of three Blessings. The world
// never draws or plays sound: it reports what happened on `events` for main.js to route.

import {
  BOSS, BRINK_MULTIPLIER, BRINK_RADIUS, COLORS, COMBO_PER_TIER, COMBO_WINDOW, CORE_DROP_CHANCE,
  FIELD, HEARTH, KEEPER, MAX_MULTIPLIER, POWER_TYPES, SHARD_TYPES,
} from './config.js';
import { makeRandom, pickWeighted, range, wrapAngle } from './random.js';

export const MODE_TITLE = 'title';
export const MODE_PLAY = 'play';
export const MODE_BLESS = 'bless';
export const MODE_OVER = 'over';

// The twelve Blessings, drawn three at a time between nights. Every one stacks; the pool is
// deep enough that a long run keeps finding new combinations.
export const BLESSINGS = [
  { id: 'heart', name: 'SECOND SUN', blurb: '+1 Hearth heart, now and for good' },
  { id: 'swift', name: 'SWIFT EMBERS', blurb: 'Sunbolts fly 14% faster, stacking' },
  { id: 'pierce', name: 'PIERCING BOLTS', blurb: 'Sunbolts pass through +1 shard' },
  { id: 'heavy', name: 'HEAVY BOLTS', blurb: 'Sunbolts deal +1 damage' },
  { id: 'magnet', name: 'CORE MAGNET', blurb: 'Power cores drift to your keeper' },
  { id: 'dash', name: 'QUICK CORONA', blurb: 'Dash recharges 30% sooner' },
  { id: 'guard', name: 'COMBO WARD', blurb: 'Once a night, a Hearth hit keeps your combo' },
  { id: 'brink', name: 'BRINK CHARM', blurb: 'Brink Bonus pays x4 instead of x3' },
  { id: 'hull', name: 'PHOENIX HULL', blurb: 'Keeper returns in 0.6s, cloaked longer' },
  { id: 'wind', name: 'SOLAR WIND', blurb: 'Sunbolts +25% speed and size' },
  { id: 'starforge', name: 'STARFORGE', blurb: 'Every score pays +12% more' },
  { id: 'aegis', name: 'AEGIS RENEWAL', blurb: 'An Aegis now, and at each boss night' },
];

const TAU = Math.PI * 2;

/** Polar to screen: the arena is a circle, so everything lives by angle and radius. */
export function polar(angle, radius) {
  return { x: FIELD.centerX + Math.cos(angle) * radius, y: FIELD.centerY + Math.sin(angle) * radius };
}

export class World {
  constructor(seed = 1) {
    this.random = makeRandom(seed);
    this.events = [];
    this.best = 0;
    this.time = 0;
    this.freeze = 0; // hit-stop seconds left; main.js holds the world still while it runs down
    this.reset();
  }

  /** Back to the title screen, run state cleared. The best score is kept. */
  reset() {
    this.mode = MODE_TITLE;
    this.score = 0;
    this.hearts = HEARTH.startHearts;
    this.maxHearts = HEARTH.startHearts;
    this.night = 1;
    this.combo = 0;
    this.comboTimer = 0;
    this.kills = 0;
    this.brinkKills = 0;
    this.blessings = {};
    this.blessingChoices = [];
    this.shieldUp = false;
    this.guardReady = false;
    this.power = null;
    this.bolts = [];
    this.shards = [];
    this.cores = [];
    this.boss = null;
    this.bossPending = 0;
    this.spawnQueue = [];
    this.spawnLeft = 0;
    this.spawnTimer = 0;
    this.fireTimer = 0;
    this.over = null;
    this.keeper = {
      angle: -Math.PI / 2, alive: true, respawnTimer: 0, invulnerableTimer: 0,
      dashTimer: 0, dashCooldown: 0, dashDirection: 1,
    };
  }

  /** Begin a run: night 1, a fresh Hearth, the keeper on its ring. */
  startRun() {
    const best = this.best;
    this.reset();
    this.best = best;
    this.mode = MODE_PLAY;
    this.startNight();
  }

  get isBossNight() {
    return this.night % BOSS.every === 0;
  }

  get multiplier() {
    return Math.min(MAX_MULTIPLIER, 1 + Math.floor(this.combo / COMBO_PER_TIER));
  }

  /** Shards still to come this night: queued, gathering and diving, plus the boss. */
  get shardsLeft() {
    return this.spawnLeft + this.spawnQueue.length + this.shards.length + (this.boss ? 1 : 0);
  }

  blessingCount(id) {
    return this.blessings[id] ?? 0;
  }

  startNight() {
    const night = this.night;
    this.spawnLeft = this.isBossNight ? 6 : 7 + night * 4;
    this.spawnTimer = 0.9;
    this.spawnQueue = [];
    this.guardReady = this.blessingCount('guard') > 0;
    if (this.isBossNight) {
      this.bossPending = 1.4;
      if (this.blessingCount('aegis') > 0) this.shieldUp = true;
      this.events.push({ type: 'bossWarn' });
    }
  }

  /** The control the keeper is under this step: keys, mouse angle, fire and dash. */
  step(dt, control) {
    this.time += dt;
    if (this.mode !== MODE_PLAY) return;
    this.stepKeeper(dt, control);
    this.stepSpawning(dt);
    this.stepBoss(dt);
    this.stepShards(dt);
    this.stepBolts(dt);
    this.stepCores(dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
    if (this.power && this.power.duration > 0) {
      this.power.t -= dt;
      if (this.power.t <= 0) this.power = null;
    }
    this.checkNightEnd();
  }

  stepKeeper(dt, control) {
    const keeper = this.keeper;
    if (!keeper.alive) {
      keeper.respawnTimer -= dt;
      if (keeper.respawnTimer <= 0) {
        keeper.alive = true;
        keeper.invulnerableTimer = KEEPER.invulnerableTime + this.blessingCount('hull') * 0.75;
      }
      return;
    }
    if (keeper.invulnerableTimer > 0) keeper.invulnerableTimer -= dt;
    if (keeper.dashCooldown > 0) keeper.dashCooldown -= dt;

    let turn = control.move * KEEPER.turnSpeed;
    if (control.mouseAngle !== null && control.mouseAngle !== undefined) {
      const diff = wrapAngle(control.mouseAngle - keeper.angle);
      turn = Math.max(-KEEPER.mouseTurnSpeed, Math.min(KEEPER.mouseTurnSpeed, diff * 14));
      if (Math.abs(diff) < 0.004) turn = 0;
    }
    if (keeper.dashTimer > 0) {
      keeper.dashTimer -= dt;
      turn = keeper.dashDirection * KEEPER.turnSpeed * KEEPER.dashBoost;
    } else if (control.dash && keeper.dashCooldown <= 0) {
      keeper.dashTimer = KEEPER.dashTime;
      keeper.dashCooldown = KEEPER.dashCooldown * Math.pow(0.7, this.blessingCount('dash'));
      keeper.dashDirection = turn !== 0 ? Math.sign(turn) : 1;
      this.events.push({ type: 'dash' });
    }
    keeper.angle = wrapAngle(keeper.angle + turn * dt);

    this.fireTimer -= dt;
    if (control.fire && this.fireTimer <= 0) {
      this.fireTimer = KEEPER.fireInterval * Math.pow(0.86, this.blessingCount('swift'))
        * (this.power?.kind === 'rapid' ? 0.55 : 1);
      this.fireBolt(keeper.angle);
      if (this.power?.kind === 'spread') {
        this.fireBolt(keeper.angle - 0.085);
        this.fireBolt(keeper.angle + 0.085);
      }
      this.events.push({ type: 'shoot' });
    }
  }

  fireBolt(angle) {
    this.bolts.push({
      angle,
      radius: KEEPER.ringRadius + 10,
      speed: KEEPER.boltSpeed * (1 + 0.25 * this.blessingCount('wind')),
      size: KEEPER.boltRadius + 2 * this.blessingCount('wind'),
      damage: 1 + this.blessingCount('heavy'),
      pierce: this.blessingCount('pierce'),
    });
  }

  stepSpawning(dt) {
    for (let i = this.spawnQueue.length - 1; i >= 0; i -= 1) {
      const item = this.spawnQueue[i];
      item.delay -= dt;
      if (item.delay <= 0) {
        this.spawnQueue.splice(i, 1);
        this.addShard(item.kind, item.angle);
      }
    }
    if (this.spawnLeft <= 0) return;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    const night = this.night;
    this.spawnTimer = Math.max(0.5, 1.35 - 0.07 * night) * range(this.random, 0.75, 1.2);
    const roll = this.random();
    const baseAngle = range(this.random, 0, TAU);
    if (roll < 0.22) {
      // A stream: a fistful of shards at one bearing, a breath apart.
      const count = Math.min(this.spawnLeft, 3 + Math.floor(this.random() * 3));
      for (let i = 0; i < count; i += 1) this.queueShard(this.drawKind(), baseAngle + range(this.random, -0.07, 0.07), i * 0.3);
      this.spawnLeft -= count;
    } else if (roll < 0.4) {
      // A spiral arm: shards that follow one another round the rim.
      const count = Math.min(this.spawnLeft, 4 + Math.floor(this.random() * 3));
      for (let i = 0; i < count; i += 1) this.queueShard(this.drawKind(), baseAngle + i * 0.42, i * 0.22);
      this.spawnLeft -= count;
    } else if (roll < 0.52) {
      // A pincer: two bearings at once, opposite one another.
      this.queueShard(this.drawKind(), baseAngle, 0);
      this.queueShard(this.drawKind(), baseAngle + Math.PI, 0.15);
      this.spawnLeft -= Math.min(2, this.spawnLeft);
    } else {
      this.queueShard(this.drawKind(), baseAngle, 0);
      this.spawnLeft -= 1;
    }
  }

  queueShard(kind, angle, delay) {
    this.spawnQueue.push({ kind, angle: wrapAngle(angle), delay });
  }

  /** The next shard kind for this night, drawn by weight from those whose night has come. */
  drawKind() {
    const weights = {};
    for (const [kind, spec] of Object.entries(SHARD_TYPES)) {
      if (spec.weight > 0 && this.night >= spec.fromNight) weights[kind] = spec.weight;
    }
    return pickWeighted(this.random, weights) ?? 'drifter';
  }

  addShard(kind, angle, radius = FIELD.spawnRadius) {
    const spec = SHARD_TYPES[kind];
    this.shards.push({
      kind,
      angle,
      radius,
      hp: spec.hp,
      maxHp: spec.hp,
      speed: spec.speed * (1 + 0.045 * (this.night - 1)) * range(this.random, 0.9, 1.1),
      size: spec.radius,
      phase: range(this.random, 0, TAU),
      spin: range(this.random, -1.4, 1.4),
      state: 'warn',
      stateTimer: 0.55,
      fresh: true, // a shard cannot hurt or be hurt on the step it appears
    });
  }

  stepShards(dt) {
    const keeper = this.keeper;
    for (let i = this.shards.length - 1; i >= 0; i -= 1) {
      const shard = this.shards[i];
      shard.fresh = false;
      if (shard.state === 'warn') {
        shard.stateTimer -= dt;
        if (shard.stateTimer <= 0) shard.state = 'dive';
        continue;
      }
      if (shard.kind === 'weaver') shard.angle = wrapAngle(shard.angle + Math.sin(this.time * 2.1 + shard.phase) * 0.5 * dt);
      if (shard.kind === 'dart') {
        if (shard.state === 'dive' && shard.radius <= 392) { shard.state = 'aim'; shard.stateTimer = 0.45; }
        else if (shard.state === 'aim') {
          shard.stateTimer -= dt;
          if (shard.stateTimer <= 0) shard.state = 'lunge';
        }
      }
      const speed = shard.state === 'lunge' ? 345 : shard.state === 'aim' ? 0 : shard.speed;
      shard.radius -= speed * dt;

      // The Hearth takes the hit: a heart, the combo, and a freeze you can feel.
      if (shard.radius <= HEARTH.radius + shard.size * 0.55) {
        this.shards.splice(i, 1);
        this.hitHearth(shard);
        continue;
      }
      // The keeper takes the hit: the shard dies with it, the keeper returns cloaked.
      if (keeper.alive && keeper.invulnerableTimer <= 0 && keeper.dashTimer <= 0) {
        const along = Math.abs(wrapAngle(shard.angle - keeper.angle)) * KEEPER.ringRadius;
        if (along < KEEPER.radius + shard.size && Math.abs(shard.radius - KEEPER.ringRadius) < KEEPER.radius + shard.size) {
          this.shards.splice(i, 1);
          const pos = polar(shard.angle, shard.radius);
          this.events.push({ type: 'explosion', x: pos.x, y: pos.y, big: false });
          this.events.push({ type: 'shipDown' });
          keeper.alive = false;
          keeper.respawnTimer = this.blessingCount('hull') > 0 ? 0.6 : KEEPER.respawnTime;
        }
      }
    }
  }

  hitHearth(shard) {
    const pos = polar(shard.angle, HEARTH.radius + 6);
    this.events.push({ type: 'explosion', x: pos.x, y: pos.y, big: true });
    if (this.shieldUp) {
      this.shieldUp = false;
      this.events.push({ type: 'shieldBlock', x: pos.x, y: pos.y });
      return;
    }
    this.hearts -= 1;
    this.freeze = 0.13;
    if (this.guardReady) {
      this.guardReady = false;
    } else {
      this.combo = 0;
      this.comboTimer = 0;
    }
    this.events.push({ type: 'heartHit', hearts: this.hearts });
    if (this.hearts <= 0) {
      this.mode = MODE_OVER;
      this.best = Math.max(this.best, this.score);
      this.over = {
        score: this.score, night: this.night, kills: this.kills,
        brinkKills: this.brinkKills, best: this.best,
      };
      this.events.push({ type: 'gameOver' });
    }
  }

  stepBolts(dt) {
    for (let i = this.bolts.length - 1; i >= 0; i -= 1) {
      const bolt = this.bolts[i];
      bolt.radius += bolt.speed * dt;
      if (bolt.radius > FIELD.despawnRadius) {
        this.bolts.splice(i, 1);
        continue;
      }
      const bp = polar(bolt.angle, bolt.radius);
      let spent = false;
      if (this.boss && !this.boss.dying) {
        const bossPos = polar(this.boss.angle, this.boss.radius);
        if (Math.hypot(bp.x - bossPos.x, bp.y - bossPos.y) < BOSS.radius + bolt.size) {
          this.damageBoss(bolt.damage);
          spent = true;
        }
      }
      if (!spent) {
        for (let j = this.shards.length - 1; j >= 0; j -= 1) {
          const shard = this.shards[j];
          if (shard.state === 'warn' || shard.fresh) continue;
          const sp = polar(shard.angle, shard.radius);
          if (Math.hypot(bp.x - sp.x, bp.y - sp.y) < shard.size + bolt.size) {
            shard.hp -= bolt.damage;
            if (shard.hp <= 0) this.killShard(j);
            if (bolt.pierce > 0) bolt.pierce -= 1;
            else spent = true;
            break;
          }
        }
      }
      if (spent) this.bolts.splice(i, 1);
    }
  }

  killShard(index) {
    const [shard] = this.shards.splice(index, 1);
    const pos = polar(shard.angle, shard.radius);
    this.kills += 1;
    this.combo += 1;
    this.comboTimer = COMBO_WINDOW;
    const brink = shard.radius < BRINK_RADIUS;
    let points = SHARD_TYPES[shard.kind].score * this.multiplier;
    if (brink) {
      points *= this.blessingCount('brink') > 0 ? 4 : BRINK_MULTIPLIER;
      this.brinkKills += 1;
      this.events.push({ type: 'brink', x: pos.x, y: pos.y, points });
    }
    this.addScore(points, pos.x, pos.y, brink);
    this.events.push({ type: 'explosion', x: pos.x, y: pos.y, big: shard.size >= 24 });
    if (shard.kind === 'splitter') {
      for (let k = -1; k <= 1; k += 1) {
        this.addShard('mite', shard.angle + k * 0.13, shard.radius);
        const mite = this.shards[this.shards.length - 1];
        mite.state = 'dive';
      }
    }
    if (this.random() < CORE_DROP_CHANCE) this.dropCore(shard.angle, shard.radius);
  }

  addScore(points, x, y, brink = false) {
    const total = Math.round(points * (1 + 0.12 * this.blessingCount('starforge')));
    this.score += total;
    this.events.push({
      type: 'text', x, y, text: `+${total}`, color: brink ? COLORS.brink : COLORS.text, big: brink,
    });
  }

  dropCore(angle, radius) {
    const weights = {};
    for (const [kind, spec] of Object.entries(POWER_TYPES)) weights[kind] = spec.weight;
    const kind = pickWeighted(this.random, weights) ?? 'rapid';
    this.cores.push({ kind, angle, radius, spin: range(this.random, 0, TAU) });
  }

  stepCores(dt) {
    const keeper = this.keeper;
    for (let i = this.cores.length - 1; i >= 0; i -= 1) {
      const core = this.cores[i];
      core.radius -= 26 * dt;
      core.spin += dt * 2;
      if (this.blessingCount('magnet') > 0 && keeper.alive) {
        core.angle = wrapAngle(core.angle + wrapAngle(keeper.angle - core.angle) * 1.6 * dt);
      }
      if (core.radius < KEEPER.ringRadius - 58) {
        this.cores.splice(i, 1);
        continue;
      }
      if (keeper.alive) {
        const reach = this.blessingCount('magnet') > 0 ? 30 : 20;
        const along = Math.abs(wrapAngle(core.angle - keeper.angle)) * KEEPER.ringRadius;
        if (along < reach + 10 && Math.abs(core.radius - KEEPER.ringRadius) < reach + 10) {
          this.cores.splice(i, 1);
          this.takeCore(core);
        }
      }
    }
  }

  takeCore(core) {
    const pos = polar(core.angle, KEEPER.ringRadius);
    this.events.push({ type: 'pickup', kind: core.kind, x: pos.x, y: pos.y });
    if (core.kind === 'shield') {
      this.shieldUp = true;
    } else if (core.kind === 'nova') {
      this.fireNova();
    } else {
      this.power = { kind: core.kind, t: POWER_TYPES[core.kind].duration, duration: POWER_TYPES[core.kind].duration };
    }
  }

  /** The Nova: every shard on the field bursts at once, each paying its base score. */
  fireNova() {
    this.events.push({ type: 'nova' });
    this.freeze = Math.max(this.freeze, 0.09);
    for (let i = this.shards.length - 1; i >= 0; i -= 1) {
      const shard = this.shards[i];
      if (shard.state === 'warn') continue;
      const pos = polar(shard.angle, shard.radius);
      this.score += SHARD_TYPES[shard.kind].score;
      this.kills += 1;
      this.events.push({ type: 'explosion', x: pos.x, y: pos.y, big: false });
      this.shards.splice(i, 1);
    }
    if (this.boss && !this.boss.dying) this.damageBoss(12);
  }

  stepBoss(dt) {
    if (this.bossPending > 0) {
      this.bossPending -= dt;
      if (this.bossPending <= 0) {
        const tier = Math.round(this.night / BOSS.every);
        const hp = BOSS.baseHp + BOSS.hpPerTier * (tier - 1);
        this.boss = {
          angle: range(this.random, 0, TAU), radius: BOSS.orbitRadius, hp, maxHp: hp,
          orbitDirection: this.random() < 0.5 ? -1 : 1, spawnTimer: 3.5, burstTimer: 5.5,
          lungeTimer: 7.5, lungeState: 'orbit', lungeClock: 0, dying: false,
        };
      }
      return;
    }
    const boss = this.boss;
    if (!boss) return;
    if (boss.dying) {
      boss.radius += 14 * dt;
      return;
    }
    boss.angle = wrapAngle(boss.angle + boss.orbitDirection * 0.21 * dt);
    boss.spawnTimer -= dt;
    if (boss.spawnTimer <= 0) {
      boss.spawnTimer = 4.5;
      for (const offset of [-0.28, 0.28]) {
        this.addShard('mite', boss.angle + offset, boss.radius);
        this.shards[this.shards.length - 1].state = 'dive';
      }
    }
    boss.burstTimer -= dt;
    if (boss.burstTimer <= 0) {
      boss.burstTimer = 6.5;
      for (let k = 0; k < 6; k += 1) {
        this.addShard(k % 2 === 0 ? 'drifter' : 'mite', boss.angle + (k / 6) * TAU, boss.radius - 8);
        this.shards[this.shards.length - 1].state = 'dive';
      }
    }
    // The lunge: the Eclipse winds up, then falls at the Hearth. Race it or lose a heart.
    boss.lungeClock -= dt;
    if (boss.lungeState === 'orbit' && boss.lungeClock <= 0) {
      boss.lungeState = 'windup';
      boss.lungeClock = 0.8;
    } else if (boss.lungeState === 'windup' && boss.lungeClock <= 0) {
      boss.lungeState = 'lunge';
    } else if (boss.lungeState === 'lunge') {
      boss.radius -= 265 * dt;
      if (boss.radius <= HEARTH.radius + BOSS.radius * 0.5) {
        this.hitHearth({ angle: boss.angle });
        boss.lungeState = 'retreat';
      }
    } else if (boss.lungeState === 'retreat') {
      boss.radius += 190 * dt;
      if (boss.radius >= BOSS.orbitRadius) {
        boss.radius = BOSS.orbitRadius;
        boss.lungeState = 'orbit';
        boss.lungeClock = 8;
      }
    }
  }

  damageBoss(damage) {
    const boss = this.boss;
    if (!boss || boss.dying) return;
    boss.hp -= damage;
    boss.flashTimer = 0.08;
    if (boss.hp <= 0) {
      boss.dying = true;
      const pos = polar(boss.angle, boss.radius);
      this.addScore(BOSS.score * this.multiplier, pos.x, pos.y, false);
      this.events.push({ type: 'bossDown', x: pos.x, y: pos.y });
      this.freeze = Math.max(this.freeze, 0.16);
      this.boss = null;
    }
  }

  checkNightEnd() {
    if (this.mode !== MODE_PLAY) return;
    if (this.spawnLeft > 0 || this.spawnQueue.length > 0 || this.shards.length > 0 || this.boss || this.bossPending > 0) return;
    const bonus = 250 * this.night;
    this.score += bonus;
    this.events.push({ type: 'nightClear', bonus });
    this.mode = MODE_BLESS;
    this.blessingChoices = this.drawBlessings();
  }

  /** Three distinct Blessings to choose from; the Second Sun only while a heart is missing. */
  drawBlessings() {
    const pool = BLESSINGS.filter((b) => b.id !== 'heart' || this.hearts < this.maxHearts);
    const picks = [];
    const copy = [...pool];
    while (picks.length < 3 && copy.length > 0) {
      const index = Math.floor(this.random() * copy.length);
      picks.push(copy.splice(index, 1)[0]);
    }
    return picks;
  }

  /** Stage a fixed choice (screenshot scenes); a no-op outside the blessing screen. */
  forceBlessings(ids) {
    this.blessingChoices = ids
      .map((id) => BLESSINGS.find((b) => b.id === id))
      .filter((b) => b !== undefined);
  }

  chooseBlessing(index) {
    const blessing = this.blessingChoices[index];
    if (!blessing || this.mode !== MODE_BLESS) return;
    if (blessing.id === 'heart') {
      this.maxHearts = Math.min(HEARTH.maxHearts, this.maxHearts + 1);
      this.hearts = Math.min(this.maxHearts, this.hearts + 1);
    }
    if (blessing.id === 'aegis') this.shieldUp = true;
    this.blessings[blessing.id] = this.blessingCount(blessing.id) + 1;
    this.events.push({ type: 'blessing', id: blessing.id });
    this.night += 1;
    this.mode = MODE_PLAY;
    this.startNight();
  }
}
