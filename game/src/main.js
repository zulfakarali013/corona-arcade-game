// CORONA's boot and frame loop: fit the canvas, run the world at a fixed step, route its events
// to sound and sparks, and carry the screen flow (title, blessing choice, pause, game over) on
// the one-shot presses input.js queues. A ?shot=<scene> URL stages a deterministic screenshot
// scene instead of playing (see shots.js); window.advanceTime and window.render_game_to_text
// are the hooks the browser test loops drive.

import { FIELD, KEEPER, STEP } from './config.js';
import { Input } from './input.js';
import { SoundSynth } from './audio.js';
import { Renderer } from './render.js';
import { MODE_BLESS, MODE_OVER, MODE_PLAY, MODE_TITLE, World } from './world.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = FIELD.width;
canvas.height = FIELD.height;

function fitCanvas() {
  const scale = Math.min(innerWidth / FIELD.width, innerHeight / FIELD.height);
  canvas.style.width = `${Math.floor(FIELD.width * scale)}px`;
  canvas.style.height = `${Math.floor(FIELD.height * scale)}px`;
  canvas.style.left = '50%';
  canvas.style.top = '50%';
  canvas.style.transform = 'translate(-50%, -50%)';
}
addEventListener('resize', fitCanvas);
fitCanvas();

const input = new Input(canvas);
const sound = new SoundSynth();
const renderer = new Renderer(canvas);
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const world = new World(Number(params.get('seed') ?? 1) || 1);

let paused = false;
let shotFrames = 0;
let lastControl = { move: 0, fire: false, dash: false, mouseAngle: null };

if (shotName !== null) {
  const sparks = stageShot(shotName, world);
  renderer.lastNight = world.night;
  renderer.absorb(sparks, world);
  renderer.absorb(world.events.splice(0), world);
}

function currentControl() {
  let mouseAngle = null;
  if (input.mouse.inside) {
    mouseAngle = Math.atan2(input.mouse.y - FIELD.centerY, input.mouse.x - FIELD.centerX);
  }
  return { move: input.move, fire: input.firing, dash: input.dashing, mouseAngle };
}

function routeEvents() {
  const events = world.events.splice(0);
  renderer.absorb(events, world);
  for (const event of events) {
    if (event.type === 'shoot') sound.shoot();
    else if (event.type === 'explosion') sound.explosion(event.big);
    else if (event.type === 'heartHit') sound.heartHit();
    else if (event.type === 'shieldBlock') sound.shieldBlock();
    else if (event.type === 'shipDown') sound.shipDown();
    else if (event.type === 'pickup') sound.pickup();
    else if (event.type === 'dash') sound.dash();
    else if (event.type === 'bossWarn') sound.bossWarn();
    else if (event.type === 'bossDown') sound.bossDown();
    else if (event.type === 'nightClear') sound.nightClear();
    else if (event.type === 'gameOver') sound.gameOver();
    else if (event.type === 'brink') sound.brink();
  }
}

function handlePresses() {
  for (const press of input.takePresses()) {
    if (press === 'KeyM') {
      sound.toggleMute();
      continue;
    }
    if (press === 'KeyF') {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen?.();
      continue;
    }
    if (world.mode === MODE_TITLE) {
      if (press === 'Enter' || press === 'Space' || press === 'PointerDown') world.startRun();
    } else if (world.mode === MODE_PLAY) {
      if (press === 'KeyP' || press === 'Escape') paused = !paused;
    } else if (world.mode === MODE_BLESS) {
      if (press === 'Digit1' || press === 'Digit2' || press === 'Digit3') {
        world.chooseBlessing(Number(press.slice(-1)) - 1);
      } else if (press === 'PointerDown') {
        const cards = renderer.blessingCards();
        const index = cards.findIndex((card) => input.mouse.x >= card.x && input.mouse.x <= card.x + card.w
          && input.mouse.y >= card.y && input.mouse.y <= card.y + card.h);
        if (index >= 0) world.chooseBlessing(index);
      }
    } else if (world.mode === MODE_OVER) {
      if (press === 'KeyR' || press === 'Enter' || press === 'PointerDown') world.startRun();
    }
  }
}

const statusLine = document.getElementById('status');
let statusClock = 0;
function updateStatus(dt) {
  statusClock -= dt;
  if (statusClock > 0 || !statusLine) return;
  statusClock = 1;
  statusLine.textContent = world.mode === MODE_PLAY
    ? `CORONA: night ${world.night}, score ${world.score}, the Hearth holds ${world.hearts} hearts, ${world.shardsLeft} shards to come.`
    : `CORONA: ${world.mode}. Score ${world.score}.`;
}

let lastTime = performance.now();
let accumulator = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - lastTime) / 1000);
  lastTime = now;
  if (input.anyGesture) sound.unlock();
  if (shotName !== null) {
    // Let the staged sparks bloom for a few frames, then hold the frame perfectly still, so
    // the camera photographs a living moment that never drifts between captures.
    shotFrames += 1;
    renderer.draw(world, { mouse: input.mouse, paused: false, muted: sound.muted }, shotFrames <= 10 ? 1 / 60 : 0);
    return;
  }
  handlePresses();
  if (!paused) {
    if (world.freeze > 0) {
      world.freeze -= dt;
    } else {
      accumulator += dt;
      lastControl = currentControl();
      while (accumulator >= STEP) {
        world.step(STEP, lastControl);
        accumulator -= STEP;
        if (world.freeze > 0) { accumulator = 0; break; }
      }
    }
  }
  routeEvents();
  updateStatus(dt);
  renderer.draw(world, { mouse: input.mouse, paused, muted: sound.muted }, dt);
}
requestAnimationFrame(frame);

// The browser test hooks: a deterministic step and a text read of the state.
window.advanceTime = (ms) => {
  const steps = Math.max(1, Math.round(ms / (STEP * 1000)));
  lastControl = currentControl();
  for (let i = 0; i < steps; i += 1) world.step(STEP, lastControl);
  routeEvents();
  renderer.draw(world, { mouse: input.mouse, paused, muted: sound.muted }, 0);
};

window.render_game_to_text = () => JSON.stringify({
  coords: 'origin: top-left, x right, y down; the arena is polar about (640, 408)',
  mode: world.mode,
  score: world.score,
  best: world.best,
  hearts: world.hearts,
  night: world.night,
  combo: world.combo,
  multiplier: world.multiplier,
  shardsLeft: world.shardsLeft,
  keeper: {
    angleDeg: Math.round(((world.keeper.angle * 180) / Math.PI + 360) % 360),
    ringRadius: KEEPER.ringRadius,
    alive: world.keeper.alive,
  },
  shards: world.shards.map((s) => ({ kind: s.kind, angleDeg: Math.round(((s.angle * 180) / Math.PI + 360) % 360), radius: Math.round(s.radius), state: s.state })),
  boss: world.boss ? { hp: world.boss.hp, maxHp: world.boss.maxHp } : null,
  power: world.power ? world.power.kind : null,
  shieldUp: world.shieldUp,
});

window.__GAME_STATE__ = world;
window.__GAME__ = { world, renderer };
