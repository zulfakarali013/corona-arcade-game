// The screenshot scenes behind ?shot=title|play|bless|boss|end&seed=N. Each one plays the real
// rules forward from a fresh world, steered by an autopilot, so the frame is what a real game
// looks like and the same seed always gives the same frame. The maker's camera (a headless
// browser) then photographs the staged frame; nothing here draws or edits a pixel itself.

import { KEEPER, STEP } from './config.js';
import { wrapAngle } from './random.js';
import { MODE_BLESS, MODE_OVER, polar } from './world.js';

/** The keeper's pilot: home on the shard nearest the Hearth (or the Eclipse), fire when lined up, dash out of a crossing. */
function autopilot(world) {
  let target = null;
  for (const shard of world.shards) {
    if (shard.state !== 'warn' && (target === null || shard.radius < target.radius)) target = shard;
  }
  let angle = world.keeper.angle;
  if (target) angle = target.angle;
  else if (world.boss) angle = world.boss.angle;
  const aligned = Math.abs(wrapAngle(angle - world.keeper.angle)) < 0.09;
  let dash = false;
  for (const shard of world.shards) {
    if (shard.state === 'warn') continue;
    if (Math.abs(shard.radius - KEEPER.ringRadius) < 46
      && Math.abs(wrapAngle(shard.angle - world.keeper.angle)) < 0.22) dash = true;
  }
  return { move: 0, fire: aligned && (target !== null || world.boss !== null), dash, mouseAngle: angle };
}

/** A pilot that never moves and never fires: the dark wins, as it does for a player who walks away. */
function idlePilot() {
  return { move: 0, fire: false, dash: false, mouseAngle: null };
}

/** Run the world forward, throwing the event stream away (the camera adds its own sparks). */
function run(world, seconds, pilot) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.step(STEP, pilot(world));
    world.events.length = 0;
    if (world.mode === MODE_OVER) break;
    if (world.mode === MODE_BLESS) world.chooseBlessing(0);
  }
}

/** End the current night at once, as if its last shard had just burst, and take a blessing. */
function skipNight(world) {
  world.shards.length = 0;
  world.spawnQueue.length = 0;
  world.spawnLeft = 0;
  world.boss = null;
  world.bossPending = 0;
  world.checkNightEnd();
  if (world.mode === MODE_BLESS) world.chooseBlessing(0);
}

/** Two bursts of sparks for the camera, placed on shards the staged frame already holds. */
function cameraSparks(world) {
  const events = [];
  const live = world.shards.filter((s) => s.state !== 'warn');
  for (const shard of live.slice(0, 2)) {
    const pos = polar(shard.angle, shard.radius);
    events.push({ type: 'explosion', x: pos.x, y: pos.y, big: shard.size >= 24 });
  }
  const brink = live.find((s) => s.radius < 205);
  if (brink) {
    const pos = polar(brink.angle, brink.radius);
    events.push({ type: 'brink', x: pos.x, y: pos.y, points: 0 });
  }
  return events;
}

/**
 * Set `world` to the named scene and return the camera's own spark events to lay over it.
 * Any name but play, bless, boss or end is the title.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'play') {
    world.startRun();
    skipNight(world);
    skipNight(world); // nights 1-2 behind the keeper; night 3 is on the field
    run(world, 15, autopilot);
    world.power = { kind: 'spread', t: 6.5, duration: 10 };
    world.combo = 13;
    world.comboTimer = 2.6;
    // A trine volley, caught mid-flight: three bolts leave the keeper and travel a few steps.
    for (const offset of [-0.085, 0, 0.085]) world.fireBolt(world.keeper.angle + offset);
    for (let i = 0; i < 9; i += 1) world.stepBolts(STEP);
    world.events.length = 0;
    return cameraSparks(world);
  }
  if (name === 'boss') {
    world.startRun();
    skipNight(world);
    skipNight(world);
    skipNight(world);
    skipNight(world); // night 5: the Eclipse
    run(world, 9, autopilot);
    world.hearts = Math.min(world.hearts, 2);
    return cameraSparks(world);
  }
  if (name === 'bless') {
    world.startRun();
    world.hearts = 2;
    world.kills = 23;
    // Clear night 1 the honest way — empty the field and let the world end the night — then
    // fix the three choices the camera will read.
    world.shards.length = 0;
    world.spawnQueue.length = 0;
    world.spawnLeft = 0;
    world.checkNightEnd();
    world.forceBlessings(['swift', 'heart', 'brink']);
    world.score = 2850;
    return [];
  }
  if (name === 'end') {
    world.startRun();
    skipNight(world);
    skipNight(world);
    world.kills = 31;
    world.brinkKills = 6;
    world.score = 6430;
    run(world, 240, idlePilot);
    return [];
  }
  return [];
}
