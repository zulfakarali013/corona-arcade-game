// CORONA's renderer: everything the player sees, drawn from the world's state each frame, plus
// the visual-only layer the world never hears about — particles, floating score text, screen
// shake and flashes, all fed by the world's event list. The background (nebula, starfield,
// vignette) is pre-rendered once to an offscreen canvas; the Hearth's glow is a cached sprite
// scaled by its pulse, so a busy frame is still just shapes and gradients.

import { BOSS, BRINK_RADIUS, COLORS, FIELD, HEARTH, KEEPER, POWER_TYPES } from './config.js';
import { BLESSINGS, MODE_BLESS, MODE_OVER, MODE_PLAY, MODE_TITLE, polar } from './world.js';

const TAU = Math.PI * 2;
const FONT = 'system-ui, "Segoe UI", sans-serif';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.texts = [];
    this.afterimages = [];
    this.shake = 0;
    this.flash = 0;
    this.flashColor = '#ffffff';
    this.novaRing = null;
    this.banner = null;
    this.lastNight = 1;
    this.background = this.paintBackground();
    this.hearthGlow = this.paintHearthGlow();
  }

  paintBackground() {
    const off = document.createElement('canvas');
    off.width = FIELD.width;
    off.height = FIELD.height;
    const g = off.getContext('2d');
    const wash = g.createLinearGradient(0, 0, 0, FIELD.height);
    wash.addColorStop(0, '#070818');
    wash.addColorStop(0.55, COLORS.void);
    wash.addColorStop(1, '#0a0716');
    g.fillStyle = wash;
    g.fillRect(0, 0, FIELD.width, FIELD.height);
    // Nebula blobs: two slow colours of deep space, far behind everything.
    for (const [x, y, r, color] of [
      [250, 150, 340, COLORS.nebulaA], [1060, 620, 380, COLORS.nebulaB],
      [1020, 120, 240, COLORS.nebulaA], [180, 660, 260, COLORS.nebulaB],
    ]) {
      const blob = g.createRadialGradient(x, y, 0, x, y, r);
      blob.addColorStop(0, color);
      blob.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.55;
      g.fillStyle = blob;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.globalAlpha = 1;
    // Stars: fixed by a little LCG so the sky is the same on every machine.
    let s = 1234567;
    const star = () => {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
    for (let i = 0; i < 260; i += 1) {
      const x = star() * FIELD.width;
      const y = star() * FIELD.height;
      const r = star() * 1.5 + 0.4;
      g.globalAlpha = 0.25 + star() * 0.65;
      g.fillStyle = COLORS.star;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      if (r > 1.6) {
        g.globalAlpha *= 0.5;
        g.fillRect(x - r * 3, y - 0.5, r * 6, 1);
        g.fillRect(x - 0.5, y - r * 3, 1, r * 6);
      }
    }
    g.globalAlpha = 1;
    // Vignette, to keep the eye on the arena.
    const vig = g.createRadialGradient(640, 400, 320, 640, 400, 780);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.5)');
    g.fillStyle = vig;
    g.fillRect(0, 0, FIELD.width, FIELD.height);
    return off;
  }

  paintHearthGlow() {
    const off = document.createElement('canvas');
    off.width = 320;
    off.height = 320;
    const g = off.getContext('2d');
    const glow = g.createRadialGradient(160, 160, 8, 160, 160, 160);
    glow.addColorStop(0, 'rgba(255,214,140,0.85)');
    glow.addColorStop(0.35, 'rgba(255,150,70,0.35)');
    glow.addColorStop(1, 'rgba(255,110,60,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 320, 320);
    return off;
  }

  /** Turn the world's events into sparks, texts, shake and flashes. */
  absorb(events, world) {
    for (const event of events) {
      if (event.type === 'explosion') this.burst(event.x, event.y, event.big ? 30 : 15, event.big);
      else if (event.type === 'text') {
        this.texts.push({ x: event.x, y: event.y, text: event.text, color: event.color, big: event.big, life: 0.95 });
      } else if (event.type === 'brink') {
        this.burst(event.x, event.y, 10, false, COLORS.brink);
        this.texts.push({ x: event.x, y: event.y - 26, text: 'BRINK!', color: COLORS.brink, big: false, life: 0.8 });
      } else if (event.type === 'heartHit') {
        this.shake = Math.max(this.shake, 15);
        this.flash = 0.32;
        this.flashColor = '#ff2d4d';
      } else if (event.type === 'shieldBlock') {
        this.texts.push({ x: event.x, y: event.y - 30, text: 'AEGIS!', color: COLORS.powers.shield, big: true, life: 1 });
      } else if (event.type === 'shipDown') {
        this.shake = Math.max(this.shake, 9);
        const pos = polar(world.keeper.angle, KEEPER.ringRadius);
        this.burst(pos.x, pos.y, 22, false, COLORS.keeper);
      } else if (event.type === 'pickup') {
        const color = COLORS.powers[event.kind];
        this.burst(event.x, event.y, 12, false, color);
        this.texts.push({ x: event.x, y: event.y - 24, text: POWER_TYPES[event.kind].label, color, big: true, life: 1.1 });
      } else if (event.type === 'nova') {
        this.novaRing = { radius: HEARTH.radius, life: 0.55 };
        this.flash = Math.max(this.flash, 0.25);
        this.flashColor = '#ffd7fb';
        this.shake = Math.max(this.shake, 7);
      } else if (event.type === 'bossDown') {
        this.burst(event.x, event.y, 70, true, COLORS.shardRim);
        this.burst(event.x, event.y, 40, true, COLORS.brink);
        this.shake = Math.max(this.shake, 19);
      }
    }
  }

  burst(x, y, count, big, color = null) {
    for (let i = 0; i < count; i += 1) {
      if (this.particles.length > 700) return;
      const angle = Math.random() * TAU;
      const speed = 40 + Math.random() * (big ? 340 : 210);
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: 0.35 + Math.random() * (big ? 0.8 : 0.5),
        maxLife: 1,
        size: 1.5 + Math.random() * (big ? 4 : 2.6),
        color: color ?? (Math.random() < 0.5 ? COLORS.hearthMid : COLORS.shardRim),
      });
    }
  }

  /** The three blessing cards' rectangles, shared by drawing and by click picking. */
  blessingCards() {
    const cards = [];
    for (let i = 0; i < 3; i += 1) cards.push({ x: 190 + i * 310, y: 268, w: 280, h: 300 });
    return cards;
  }

  draw(world, ui, dt) {
    const { ctx } = this;
    this.stepFx(world, dt);
    ctx.save();
    if (this.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }
    ctx.drawImage(this.background, 0, 0);
    this.drawArena(world);
    this.drawCores(world);
    this.drawShards(world);
    this.drawBoss(world);
    this.drawBolts(world);
    this.drawKeeper(world);
    this.drawParticles();
    this.drawTexts();
    ctx.restore();

    if (this.flash > 0) {
      ctx.globalAlpha = Math.min(0.6, this.flash);
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      ctx.globalAlpha = 1;
    }
    if (world.mode !== MODE_TITLE) this.drawHud(world);
    if (world.mode === MODE_TITLE) this.drawTitle(world);
    else if (world.mode === MODE_BLESS) this.drawBlessings(world, ui);
    else if (world.mode === MODE_OVER) this.drawGameOver(world);
    else if (this.banner && world.mode === MODE_PLAY) this.drawBanner(world);
    if (ui.paused && world.mode === MODE_PLAY) this.drawCentred('PAUSED', 400, 54, COLORS.text, 'P to burn on');
    if (ui.muted) this.drawText('MUTED', FIELD.width - 24, FIELD.height - 18, 13, COLORS.dim, 'right');
  }

  stepFx(world, dt) {
    this.shake *= Math.pow(0.0015, dt);
    if (this.shake < 0.05) this.shake = 0;
    this.flash = Math.max(0, this.flash - dt * 1.4);
    if (this.novaRing) {
      this.novaRing.radius += 1500 * dt;
      this.novaRing.life -= dt;
      if (this.novaRing.life <= 0) this.novaRing = null;
    }
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.12, dt);
      p.vy *= Math.pow(0.12, dt);
    }
    for (let i = this.texts.length - 1; i >= 0; i -= 1) {
      const t = this.texts[i];
      t.life -= dt;
      t.y -= 34 * dt;
      if (t.life <= 0) this.texts.splice(i, 1);
    }
    if (world.keeper.dashTimer > 0) {
      const pos = polar(world.keeper.angle, KEEPER.ringRadius);
      this.afterimages.push({ x: pos.x, y: pos.y, angle: world.keeper.angle, life: 0.22 });
    }
    for (let i = this.afterimages.length - 1; i >= 0; i -= 1) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }
    if (world.mode === MODE_PLAY && world.night !== this.lastNight) {
      this.lastNight = world.night;
      this.banner = { night: world.night, life: 1.7, boss: world.isBossNight };
    }
    if (this.banner) {
      this.banner.life -= dt;
      if (this.banner.life <= 0) this.banner = null;
    }
    // Ambient embers rise off the Hearth, always.
    if (Math.random() < dt * 22 && world.mode !== MODE_OVER) {
      const angle = Math.random() * TAU;
      this.particles.push({
        x: FIELD.centerX + Math.cos(angle) * HEARTH.radius * 0.7,
        y: FIELD.centerY + Math.sin(angle) * HEARTH.radius * 0.7,
        vx: Math.cos(angle) * 14, vy: Math.sin(angle) * 14 - 12,
        life: 1.1, maxLife: 1, size: 1.6, color: COLORS.hearthMid,
      });
    }
  }

  drawArena(world) {
    const { ctx } = this;
    const cx = FIELD.centerX;
    const cy = FIELD.centerY;
    // The brink ring: gold while the field is safe, red and throbbing while a shard is inside.
    const danger = world.shards.some((s) => s.state !== 'warn' && s.radius < BRINK_RADIUS);
    ctx.save();
    ctx.strokeStyle = danger ? COLORS.danger : COLORS.brink;
    ctx.globalAlpha = danger ? 0.55 + 0.3 * Math.sin(world.time * 10) : 0.16;
    ctx.lineWidth = danger ? 2.5 : 1.5;
    ctx.setLineDash([10, 14]);
    ctx.beginPath();
    ctx.arc(cx, cy, BRINK_RADIUS, 0, TAU);
    ctx.stroke();
    ctx.restore();
    if (danger) this.drawText('BRINK', cx, cy - BRINK_RADIUS - 10, 13, COLORS.danger, 'center', 0.9);

    // The corona ring the keeper rides.
    ctx.save();
    ctx.strokeStyle = COLORS.ring;
    ctx.globalAlpha = 0.34;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, KEEPER.ringRadius, 0, TAU);
    ctx.stroke();
    ctx.restore();

    if (this.novaRing) {
      ctx.save();
      ctx.strokeStyle = COLORS.powers.nova;
      ctx.globalAlpha = Math.max(0, this.novaRing.life) * 1.4;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, this.novaRing.radius, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    this.drawHearth(world);
  }

  drawHearth(world) {
    const { ctx } = this;
    const cx = FIELD.centerX;
    const cy = FIELD.centerY;
    const cold = world.mode === MODE_OVER;
    const pulse = 1 + 0.05 * Math.sin(world.time * 2.6) + 0.03 * (world.multiplier - 1);
    const glowSize = 300 * pulse * (cold ? 0.4 : 0.75 + 0.25 * (world.hearts / Math.max(1, world.maxHearts)));
    ctx.save();
    if (cold) ctx.globalAlpha = 0.35;
    ctx.drawImage(this.hearthGlow, cx - glowSize / 2, cy - glowSize / 2, glowSize, glowSize);
    // Flame tongues, turning slowly, longer while the combo burns.
    ctx.fillStyle = COLORS.hearthEdge;
    const tongues = 9;
    for (let i = 0; i < tongues; i += 1) {
      const angle = (i / tongues) * TAU + world.time * 0.35;
      const length = HEARTH.radius * (0.5 + 0.22 * Math.sin(world.time * 3.1 + i * 1.7)) * (cold ? 0.4 : 1);
      const base = polar(angle, HEARTH.radius * 0.82);
      const tip = polar(angle, HEARTH.radius + length);
      const side = polar(angle + 0.16, HEARTH.radius * 0.8);
      const side2 = polar(angle - 0.16, HEARTH.radius * 0.8);
      ctx.beginPath();
      ctx.moveTo(side.x + cx - FIELD.centerX, side.y + cy - FIELD.centerY);
      ctx.lineTo(tip.x, tip.y);
      ctx.lineTo(side2.x, side2.y);
      ctx.closePath();
      ctx.fill();
    }
    const core = ctx.createRadialGradient(cx, cy, 2, cx, cy, HEARTH.radius);
    if (cold) {
      core.addColorStop(0, '#5a6a8a');
      core.addColorStop(1, '#232c44');
    } else {
      core.addColorStop(0, COLORS.hearthCore);
      core.addColorStop(0.6, COLORS.hearthMid);
      core.addColorStop(1, COLORS.hearthEdge);
    }
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, HEARTH.radius * pulse, 0, TAU);
    ctx.fill();
    ctx.restore();
    if (world.shieldUp) {
      ctx.save();
      ctx.strokeStyle = COLORS.powers.shield;
      ctx.globalAlpha = 0.65 + 0.25 * Math.sin(world.time * 4);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, HEARTH.radius + 13, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** A jagged shard silhouette: `points` vertices, radii alternating by a fixed jagged pattern. */
  shardPath(x, y, size, spin, points = 7, jag = 0.38) {
    const { ctx } = this;
    ctx.beginPath();
    for (let i = 0; i < points; i += 1) {
      const angle = spin + (i / points) * TAU;
      const r = size * (i % 2 === 0 ? 1 : 1 - jag);
      const px = x + Math.cos(angle) * r;
      const py = y + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  drawShards(world) {
    const { ctx } = this;
    for (const shard of world.shards) {
      const pos = polar(shard.angle, shard.radius);
      if (shard.state === 'warn') {
        // The gathering: a streak of dark light at the rim, and the shard's ghost inside it.
        const outer = polar(shard.angle, FIELD.spawnRadius + 52);
        ctx.save();
        ctx.strokeStyle = COLORS.shardRim;
        ctx.globalAlpha = 0.25 + 0.45 * (1 - shard.stateTimer / 0.55);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(outer.x, outer.y);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
        ctx.globalAlpha *= 0.6;
        this.shardPath(pos.x, pos.y, shard.size, shard.phase);
        ctx.strokeStyle = COLORS.shardRim;
        ctx.stroke();
        ctx.restore();
        continue;
      }
      const spin = shard.phase + world.time * shard.spin;
      ctx.save();
      if (shard.kind === 'dart' && shard.state === 'aim') {
        const inner = polar(shard.angle, HEARTH.radius);
        ctx.strokeStyle = COLORS.danger;
        ctx.globalAlpha = 0.35 + 0.3 * Math.sin(world.time * 16);
        ctx.setLineDash([6, 8]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y);
        ctx.lineTo(inner.x, inner.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
      if (shard.kind === 'bulwark') {
        ctx.beginPath();
        for (let i = 0; i < 6; i += 1) {
          const angle = spin + (i / 6) * TAU;
          const px = pos.x + Math.cos(angle) * shard.size;
          const py = pos.y + Math.sin(angle) * shard.size;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = '#2c2145';
        ctx.fill();
        ctx.strokeStyle = COLORS.shardRim;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, shard.size * 0.55, 0, TAU);
        ctx.fillStyle = COLORS.shardBody;
        ctx.fill();
        ctx.strokeStyle = COLORS.danger;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (shard.kind === 'dart') {
        const dir = polar(shard.angle, 1);
        const tip = { x: pos.x - dir.x * shard.size * 1.5, y: pos.y - dir.y * shard.size * 1.5 };
        const left = { x: pos.x + -dir.y * shard.size * 0.5, y: pos.y + dir.x * shard.size * 0.5 };
        const right = { x: pos.x - -dir.y * shard.size * 0.5, y: pos.y - dir.x * shard.size * 0.5 };
        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        ctx.lineTo(left.x, left.y);
        ctx.lineTo(right.x, right.y);
        ctx.closePath();
        ctx.fillStyle = '#3a1f4d';
        ctx.fill();
        ctx.strokeStyle = '#ff8fb3';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        this.shardPath(pos.x, pos.y, shard.size, spin, shard.kind === 'mite' ? 5 : 7, shard.kind === 'splitter' ? 0.25 : 0.38);
        ctx.fillStyle = '#2b2148';
        ctx.fill();
        ctx.strokeStyle = shard.kind === 'splitter' ? '#e6ccff' : COLORS.shardRim;
        ctx.lineWidth = shard.kind === 'splitter' ? 3.5 : 2.6;
        ctx.stroke();
        if (shard.kind === 'splitter') {
          ctx.fillStyle = COLORS.shardRim;
          for (const off of [-0.4, 0.05, 0.45]) {
            ctx.beginPath();
            ctx.arc(pos.x + off * shard.size, pos.y + Math.sin(off * 5) * 6, 4.5, 0, TAU);
            ctx.fill();
          }
        }
        if (shard.kind === 'weaver') {
          ctx.fillStyle = '#8fe3ff';
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 3.5, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
      if (shard.maxHp > 1 && shard.hp < shard.maxHp) {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(pos.x - 16, pos.y - shard.size - 13, 32, 5);
        ctx.fillStyle = COLORS.danger;
        ctx.fillRect(pos.x - 16, pos.y - shard.size - 13, 32 * (shard.hp / shard.maxHp), 5);
        ctx.restore();
      }
    }
  }

  drawBoss(world) {
    const boss = world.boss;
    if (!boss) return;
    const { ctx } = this;
    const pos = polar(boss.angle, boss.radius);
    ctx.save();
    if (boss.lungeState === 'windup') ctx.translate(Math.sin(world.time * 70) * 2.5, Math.cos(world.time * 63) * 2.5);
    // The Eclipse: a jagged black disc that eats the light, rimmed in violet.
    ctx.beginPath();
    for (let i = 0; i < 16; i += 1) {
      const angle = (i / 16) * TAU + world.time * 0.12;
      const r = BOSS.radius * (i % 2 === 0 ? 1 : 0.86);
      const px = pos.x + Math.cos(angle) * r;
      const py = pos.y + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#150c28';
    ctx.fill();
    ctx.strokeStyle = COLORS.shardRim;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    // Slow swirl arcs inside the disc, so the black reads as a body, not a hole.
    ctx.save();
    ctx.strokeStyle = 'rgba(160,120,255,0.28)';
    ctx.lineWidth = 3;
    for (const [rr, a0] of [[BOSS.radius * 0.62, 0.6], [BOSS.radius * 0.36, 2.4]]) {
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, rr, world.time * 0.3 + a0, world.time * 0.3 + a0 + 2.1);
      ctx.stroke();
    }
    ctx.restore();
    // Its burning eye, aimed at the Hearth.
    const eye = polar(boss.angle + Math.PI, 0);
    void eye;
    const toHearth = Math.atan2(FIELD.centerY - pos.y, FIELD.centerX - pos.x);
    const eyeX = pos.x + Math.cos(toHearth) * BOSS.radius * 0.4;
    const eyeY = pos.y + Math.sin(toHearth) * BOSS.radius * 0.4;
    const eyeGlow = ctx.createRadialGradient(eyeX, eyeY, 1, eyeX, eyeY, 20);
    eyeGlow.addColorStop(0, boss.lungeState === 'lunge' ? '#ffffff' : '#ffb3c2');
    eyeGlow.addColorStop(0.4, COLORS.danger);
    eyeGlow.addColorStop(1, 'rgba(255,45,77,0)');
    ctx.fillStyle = eyeGlow;
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, 20, 0, TAU);
    ctx.fill();
    ctx.restore();
    // Health arc over the boss.
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, BOSS.radius + 14, -Math.PI * 0.85, Math.PI * 0.85);
    ctx.stroke();
    ctx.strokeStyle = COLORS.danger;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, BOSS.radius + 14, -Math.PI * 0.85, -Math.PI * 0.85 + Math.PI * 1.7 * Math.max(0, boss.hp / boss.maxHp));
    ctx.stroke();
    ctx.restore();
    this.drawText(BOSS.name, pos.x, pos.y - BOSS.radius - 26, 15, COLORS.danger, 'center', 1, 800);
  }

  drawBolts(world) {
    const { ctx } = this;
    ctx.save();
    ctx.lineCap = 'round';
    for (const bolt of world.bolts) {
      const head = polar(bolt.angle, bolt.radius);
      const tail = polar(bolt.angle, bolt.radius - 20);
      ctx.strokeStyle = COLORS.bolt;
      ctx.lineWidth = bolt.size * 1.5;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y);
      ctx.lineTo(head.x, head.y);
      ctx.stroke();
      ctx.fillStyle = '#fffbe8';
      ctx.beginPath();
      ctx.arc(head.x, head.y, bolt.size * 0.7, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  drawCores(world) {
    const { ctx } = this;
    for (const core of world.cores) {
      const pos = polar(core.angle, core.radius);
      const color = COLORS.powers[core.kind];
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(core.spin);
      ctx.strokeStyle = color;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(10, 0);
      ctx.lineTo(0, 13);
      ctx.lineTo(-10, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.rotate(-core.spin * 2);
      ctx.fillStyle = color;
      if (core.kind === 'nova') {
        for (let i = 0; i < 4; i += 1) {
          ctx.rotate(Math.PI / 2);
          ctx.fillRect(-1.5, -8, 3, 6);
        }
      } else if (core.kind === 'shield') {
        ctx.beginPath();
        ctx.arc(0, 0, 5, Math.PI, 0);
        ctx.lineTo(0, 6);
        ctx.closePath();
        ctx.fill();
      } else if (core.kind === 'spread') {
        for (const dx of [-5, 0, 5]) {
          ctx.beginPath();
          ctx.arc(dx, dx === 0 ? -3 : 2, 2.2, 0, TAU);
          ctx.fill();
        }
      } else {
        ctx.beginPath();
        ctx.moveTo(-6, 4);
        ctx.lineTo(0, -6);
        ctx.lineTo(6, 4);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawKeeper(world) {
    const { ctx } = this;
    const keeper = world.keeper;
    for (const ghost of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = ghost.life * 1.6;
      this.keeperShape(ghost.x, ghost.y, ghost.angle, COLORS.keeper);
      ctx.restore();
    }
    if (!keeper.alive) {
      // A ring marker counts down the keeper's return.
      const pos = polar(keeper.angle, KEEPER.ringRadius);
      ctx.save();
      ctx.strokeStyle = COLORS.keeper;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 12, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - keeper.respawnTimer / KEEPER.respawnTime));
      ctx.stroke();
      ctx.restore();
      return;
    }
    const pos = polar(keeper.angle, KEEPER.ringRadius);
    ctx.save();
    if (keeper.invulnerableTimer > 0 && Math.sin(world.time * 18) > 0) ctx.globalAlpha = 0.35;
    // Engine flame, pointing back at the Hearth.
    const back = polar(keeper.angle, KEEPER.ringRadius - 22 - Math.random() * 7);
    ctx.fillStyle = COLORS.keeperFlame;
    ctx.beginPath();
    ctx.moveTo(pos.x + Math.cos(keeper.angle + 2.6) * 8, pos.y + Math.sin(keeper.angle + 2.6) * 8);
    ctx.lineTo(back.x, back.y);
    ctx.lineTo(pos.x + Math.cos(keeper.angle - 2.6) * 8, pos.y + Math.sin(keeper.angle - 2.6) * 8);
    ctx.closePath();
    ctx.fill();
    this.keeperShape(pos.x, pos.y, keeper.angle, COLORS.keeper);
    ctx.restore();
  }

  /** The keeper's hull: a bright comet-arrow pointing outward, away from the Hearth. */
  keeperShape(x, y, angle, color) {
    const { ctx } = this;
    const tip = { x: x + Math.cos(angle) * 17, y: y + Math.sin(angle) * 17 };
    const left = { x: x + Math.cos(angle + 2.45) * 12, y: y + Math.sin(angle + 2.45) * 12 };
    const right = { x: x + Math.cos(angle - 2.45) * 12, y: y + Math.sin(angle - 2.45) * 12 };
    const notch = { x: x - Math.cos(angle) * 5, y: y - Math.sin(angle) * 5 };
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(left.x, left.y);
    ctx.lineTo(notch.x, notch.y);
    ctx.lineTo(right.x, right.y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x + Math.cos(angle) * 3, y + Math.sin(angle) * 3, 3.4, 0, TAU);
    ctx.fill();
  }

  drawParticles() {
    const { ctx } = this;
    ctx.save();
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  drawTexts() {
    for (const t of this.texts) {
      this.drawText(t.text, t.x, t.y, t.big ? 21 : 15, t.color, 'center', Math.min(1, t.life * 1.8), 800);
    }
  }

  drawText(text, x, y, size, color, align = 'left', alpha = 1, weight = 700) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  drawCentred(title, y, size, color, sub = null) {
    this.drawText(title, FIELD.width / 2, y, size, color, 'center', 1, 900);
    if (sub) this.drawText(sub, FIELD.width / 2, y + size * 0.85, 17, COLORS.dim, 'center');
  }

  drawHud(world) {
    const { ctx } = this;
    // Hearts, top-left: little suns, lit for the hearts the Hearth still holds.
    this.drawText('HEARTH', 26, 30, 13, COLORS.dim, 'left', 1, 800);
    for (let i = 0; i < world.maxHearts; i += 1) {
      const x = 38 + i * 30;
      const y = 58;
      ctx.save();
      if (i < world.hearts) {
        const glow = ctx.createRadialGradient(x, y, 1, x, y, 13);
        glow.addColorStop(0, COLORS.hearthCore);
        glow.addColorStop(0.55, COLORS.hearthMid);
        glow.addColorStop(1, COLORS.hearthEdge);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = COLORS.hearthEdge;
        ctx.lineWidth = 2;
        for (let r = 0; r < 8; r += 1) {
          const a = (r / 8) * TAU + world.time * 0.8;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11);
          ctx.lineTo(x + Math.cos(a) * 14.5, y + Math.sin(a) * 14.5);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = '#3a4160';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (world.shieldUp) this.drawText('AEGIS UP', 26, 88, 13, COLORS.powers.shield, 'left', 1, 800);

    // Score, top-centre, with the combo burning beneath it.
    this.drawText('SCORE', FIELD.width / 2, 26, 13, COLORS.dim, 'center', 1, 800);
    this.drawText(String(world.score).padStart(6, '0'), FIELD.width / 2, 56, 34, COLORS.text, 'center', 1, 900);
    if (world.combo > 1) {
      const label = `COMBO ${world.combo}  x${world.multiplier}`;
      this.drawText(label, FIELD.width / 2, 88, 16, world.multiplier > 1 ? COLORS.brink : COLORS.dim, 'center', 1, 800);
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(FIELD.width / 2 - 52, 102, 104, 4);
      ctx.fillStyle = COLORS.brink;
      ctx.fillRect(FIELD.width / 2 - 52, 102, 104 * Math.max(0, world.comboTimer / 2.6), 4);
      ctx.restore();
    }

    // Night and shards left, top-right.
    this.drawText(world.isBossNight ? `NIGHT ${world.night} — ${BOSS.name}` : `NIGHT ${world.night}`,
      FIELD.width - 26, 34, 22, world.isBossNight ? COLORS.danger : COLORS.text, 'right', 1, 900);
    this.drawText(`SHARDS ${world.shardsLeft}`, FIELD.width - 26, 62, 14, COLORS.dim, 'right', 1, 800);

    // Active power, bottom-left, with its time left as a bar.
    if (world.power) {
      const color = COLORS.powers[world.power.kind];
      const label = POWER_TYPES[world.power.kind].label;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(22, FIELD.height - 58, 188, 38);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(22, FIELD.height - 58, 188, 38);
      ctx.fillStyle = color;
      ctx.fillRect(22, FIELD.height - 58, 188 * Math.max(0, world.power.t / world.power.duration), 4);
      ctx.restore();
      this.drawText(label, 34, FIELD.height - 38, 16, color, 'left', 1, 800);
    }
    // Dash state, bottom-right.
    const ready = world.keeper.dashCooldown <= 0;
    this.drawText(ready ? 'DASH READY' : 'DASH …', FIELD.width - 26, FIELD.height - 34, 13,
      ready ? COLORS.keeper : COLORS.dim, 'right', 1, 800);
    if (world.night === 1 && world.mode === MODE_PLAY) {
      this.drawText('◀ ▶ or MOUSE — orbit · SPACE / CLICK — fire · SHIFT — dash · P — pause',
        FIELD.width / 2, FIELD.height - 22, 14, COLORS.dim, 'center', 0.85);
    }
  }

  drawBanner(world) {
    const alpha = Math.min(1, this.banner.life);
    this.drawText(this.banner.boss ? `NIGHT ${this.banner.night}` : `NIGHT ${this.banner.night}`,
      FIELD.width / 2, 150, 44, this.banner.boss ? COLORS.danger : COLORS.text, 'center', alpha, 900);
    if (this.banner.boss) this.drawText(BOSS.name, FIELD.width / 2, 192, 20, COLORS.shardRim, 'center', alpha, 800);
  }

  drawTitle(world) {
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = 'rgba(3,4,12,0.45)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.restore();
    // The logotype, letterspaced gold over the burning Hearth.
    ctx.save();
    ctx.font = `900 92px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    try { ctx.letterSpacing = '26px'; } catch { /* older engines: the word still reads */ }
    const grad = ctx.createLinearGradient(0, 120, 0, 220);
    grad.addColorStop(0, '#fff3c4');
    grad.addColorStop(0.55, COLORS.hearthMid);
    grad.addColorStop(1, COLORS.hearthEdge);
    ctx.fillStyle = grad;
    ctx.fillText('CORONA', FIELD.width / 2 + 13, 168);
    ctx.restore();
    this.drawText('KEEPER OF THE LAST HEARTH', FIELD.width / 2, 232, 21, COLORS.shardRim, 'center', 1, 800);
    this.drawText('The Umbral Shards are falling to snuff out the last light in the dark.',
      FIELD.width / 2, 560, 18, COLORS.text, 'center');
    this.drawText('Orbit the corona. Shatter every shard before it lands. Guard the Brink for triple score.',
      FIELD.width / 2, 588, 18, COLORS.text, 'center');
    this.drawText('◀ ▶ / A D or MOUSE — orbit      SPACE / CLICK — fire sunbolts      SHIFT — dash',
      FIELD.width / 2, 632, 16, COLORS.dim, 'center');
    this.drawText('Every fifth night THE ECLIPSE comes. Between nights, choose a Blessing.',
      FIELD.width / 2, 658, 16, COLORS.dim, 'center');
    const pulse = 0.65 + 0.35 * Math.sin(world.time * 3.4);
    this.drawText('PRESS ENTER OR CLICK TO PLAY', FIELD.width / 2, 706, 22, COLORS.brink, 'center', pulse, 900);
    if (world.best > 0) this.drawText(`BEST ${world.best}`, FIELD.width / 2, 742, 15, COLORS.dim, 'center');
  }

  drawBlessings(world, ui) {
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = 'rgba(3,4,12,0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.restore();
    this.drawText(`NIGHT ${world.night} CLEARED`, FIELD.width / 2, 148, 40, COLORS.text, 'center', 1, 900);
    this.drawText(`clearing bonus +${250 * world.night} — the dark gathers again`, FIELD.width / 2, 188, 17, COLORS.dim, 'center');
    this.drawText('CHOOSE A BLESSING', FIELD.width / 2, 232, 20, COLORS.brink, 'center', 1, 800);
    const cards = this.blessingCards();
    world.blessingChoices.forEach((blessing, i) => {
      const card = cards[i];
      const hover = ui.mouse.x >= card.x && ui.mouse.x <= card.x + card.w && ui.mouse.y >= card.y && ui.mouse.y <= card.y + card.h;
      ctx.save();
      ctx.fillStyle = hover ? 'rgba(38,32,66,0.95)' : 'rgba(16,18,38,0.95)';
      ctx.fillRect(card.x, card.y, card.w, card.h);
      ctx.strokeStyle = hover ? COLORS.brink : '#3d4470';
      ctx.lineWidth = hover ? 3 : 1.5;
      ctx.strokeRect(card.x, card.y, card.w, card.h);
      ctx.restore();
      this.drawBlessingIcon(blessing.id, card.x + card.w / 2, card.y + 74);
      this.drawText(blessing.name, card.x + card.w / 2, card.y + 148, 21, COLORS.text, 'center', 1, 900);
      this.wrapText(blessing.blurb, card.x + card.w / 2, card.y + 188, 240, 17, COLORS.dim);
      const owned = world.blessingCount(blessing.id);
      if (owned > 0) this.drawText(`owned x${owned}`, card.x + card.w / 2, card.y + 246, 13, COLORS.shardRim, 'center');
      this.drawText(`[ ${i + 1} ]`, card.x + card.w / 2, card.y + card.h - 26, 15, COLORS.brink, 'center', 1, 800);
    });
  }

  /** A small drawn glyph per blessing, in gold, centred on (x, y). */
  drawBlessingIcon(id, x, y) {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = COLORS.brink;
    ctx.fillStyle = COLORS.brink;
    ctx.lineWidth = 3;
    ctx.translate(x, y);
    if (id === 'heart') {
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.fill();
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * TAU;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * 19, Math.sin(a) * 19); ctx.lineTo(Math.cos(a) * 26, Math.sin(a) * 26); ctx.stroke();
      }
    } else if (id === 'swift') {
      for (const dy of [-12, 0, 12]) { ctx.beginPath(); ctx.moveTo(-18, dy - 7); ctx.lineTo(-2, dy); ctx.lineTo(-18, dy + 7); ctx.stroke(); }
    } else if (id === 'pierce') {
      ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(16, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, -8); ctx.lineTo(22, 0); ctx.lineTo(8, 8); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-8, -14); ctx.lineTo(-8, 14); ctx.stroke();
    } else if (id === 'heavy') {
      ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, 20, 0, TAU); ctx.stroke();
    } else if (id === 'magnet') {
      ctx.beginPath(); ctx.arc(0, -2, 14, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-14, -2); ctx.lineTo(-14, 12); ctx.moveTo(14, -2); ctx.lineTo(14, 12); ctx.stroke();
    } else if (id === 'dash') {
      for (const dy of [-10, 2, 14]) { ctx.beginPath(); ctx.moveTo(-22, dy); ctx.lineTo(6 - Math.abs(dy), dy); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(10, -10); ctx.lineTo(24, 2); ctx.lineTo(10, 14); ctx.closePath(); ctx.fill();
    } else if (id === 'guard' || id === 'aegis') {
      ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(15, -12); ctx.lineTo(15, 4); ctx.quadraticCurveTo(15, 16, 0, 22);
      ctx.quadraticCurveTo(-15, 16, -15, 4); ctx.lineTo(-15, -12); ctx.closePath(); ctx.stroke();
      if (id === 'aegis') { ctx.beginPath(); ctx.arc(0, 2, 5, 0, TAU); ctx.fill(); }
    } else if (id === 'brink') {
      ctx.beginPath(); ctx.arc(0, 0, 19, 0, TAU); ctx.setLineDash([5, 6]); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill();
    } else if (id === 'hull') {
      ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(13, 12); ctx.lineTo(0, 5); ctx.lineTo(-13, 12); ctx.closePath(); ctx.fill();
    } else if (id === 'wind') {
      for (const dy of [-11, 0, 11]) {
        ctx.beginPath(); ctx.moveTo(-20, dy); ctx.quadraticCurveTo(0, dy - 7, 20, dy); ctx.stroke();
      }
    } else if (id === 'starforge') {
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const a = (i / 10) * TAU - Math.PI / 2;
        const r = i % 2 === 0 ? 20 : 8.5;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  wrapText(text, x, y, maxWidth, size, color) {
    const words = text.split(' ');
    const lines = [];
    let line = '';
    const { ctx } = this;
    ctx.font = `700 ${size}px ${FONT}`;
    for (const word of words) {
      const trial = line === '' ? word : `${line} ${word}`;
      if (ctx.measureText(trial).width > maxWidth && line !== '') {
        lines.push(line);
        line = word;
      } else line = trial;
    }
    if (line) lines.push(line);
    lines.forEach((l, i) => this.drawText(l, x, y + i * (size + 5), size, color, 'center'));
  }

  drawGameOver(world) {
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = 'rgba(5,2,8,0.66)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const vig = ctx.createRadialGradient(640, 400, 120, 640, 400, 620);
    vig.addColorStop(0, 'rgba(120,10,30,0)');
    vig.addColorStop(1, 'rgba(120,10,30,0.4)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.restore();
    const over = world.over ?? { score: world.score, night: world.night, kills: world.kills, brinkKills: world.brinkKills, best: world.best };
    this.drawText('THE HEARTH IS COLD', FIELD.width / 2, 218, 52, COLORS.danger, 'center', 1, 900);
    this.drawText('the last light is out — the dark keeps the field', FIELD.width / 2, 262, 17, COLORS.dim, 'center');
    this.drawText('FINAL SCORE', FIELD.width / 2, 330, 15, COLORS.dim, 'center', 1, 800);
    this.drawText(String(over.score), FIELD.width / 2, 378, 64, COLORS.text, 'center', 1, 900);
    const stats = [
      ['NIGHT REACHED', String(over.night)],
      ['SHARDS SHATTERED', String(over.kills)],
      ['BRINK BONUSES', String(over.brinkKills)],
      ['BEST', String(over.best)],
    ];
    stats.forEach(([label, value], i) => {
      const x = 380 + i * 175;
      this.drawText(label, x, 470, 12, COLORS.dim, 'center', 1, 800);
      this.drawText(value, x, 498, 26, COLORS.brink, 'center', 1, 900);
    });
    const pulse = 0.65 + 0.35 * Math.sin(world.time * 3.4);
    this.drawText('PRESS R OR CLICK TO BURN AGAIN', FIELD.width / 2, 580, 20, COLORS.text, 'center', pulse, 900);
  }
}
