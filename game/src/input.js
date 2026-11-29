// input.js — the mouse tools of Toppleworks.
//   drag  : grab any part and throw it (a spring follows the pointer, and the
//           part keeps the pointer's speed when released)
//   spawn : box / ball / plank / polygon / bomb appear where you click
//   rope  : click one part, then another (or empty sky) to tie a rope
//   erase : click a part to remove it
//   blast : click to set off an explosion; bombs caught in it chain-react

import { createBall, createBomb, createBox, createPlank, createPolygon, pinToWorld, rope } from './factory.js';

function pointInBody(b, x, y) {
  if (b.shape === 'circle') return Math.hypot(x - b.x, y - b.y) <= b.radius + 2;
  const vs = b.worldVerts;
  let sign = 0;
  for (let i = 0; i < vs.length; i++) {
    const p = vs[i];
    const q = vs[(i + 1) % vs.length];
    const cross = (q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x);
    if (cross !== 0) {
      if (sign === 0) sign = Math.sign(cross);
      else if (Math.sign(cross) !== sign) return false;
    }
  }
  return true;
}

export class Input {
  constructor(canvas, world, game) {
    this.canvas = canvas;
    this.world = world;
    this.game = game; // {tool(), material(), size(), particles, sound, renderer, onChange()}
    this.dragBody = null;
    this.dragLocal = { x: 0, y: 0 };
    this.mouse = { x: 0, y: 0, vx: 0, vy: 0, down: false };
    this.mouseTrail = [];
    this.ropeFirst = null; // {body, local} | {world:{x,y}}
    this.ghost = null;
    this.ghostAngle = 0;

    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointerleave', () => { this.ghost = null; });
    canvas.addEventListener('dblclick', (e) => this.onDoubleClick(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  toWorld(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (this.canvas.width / rect.width),
      y: (e.clientY - rect.top) * (this.canvas.height / rect.height),
    };
  }

  pick(x, y) {
    const bodies = this.world.bodies;
    for (let i = bodies.length - 1; i >= 0; i--) {
      if (pointInBody(bodies[i], x, y)) return bodies[i];
    }
    return null;
  }

  onMove(e) {
    const p = this.toWorld(e);
    this.mouse.x = p.x;
    this.mouse.y = p.y;
    this.mouseTrail.push({ x: p.x, y: p.y, t: performance.now() });
    while (this.mouseTrail.length > 6) this.mouseTrail.shift();
    if (this.mouseTrail.length > 1) {
      const first = this.mouseTrail[0];
      const last = this.mouseTrail[this.mouseTrail.length - 1];
      const dt = Math.max(1, last.t - first.t) / 1000;
      this.mouse.vx = (last.x - first.x) / dt;
      this.mouse.vy = (last.y - first.y) / dt;
    }
    this.updateGhost();
  }

  updateGhost() {
    const tool = this.game.tool();
    if (!['box', 'ball', 'plank', 'poly', 'bomb'].includes(tool)) {
      this.ghost = null;
      return;
    }
    const s = this.game.size();
    const base = { x: this.mouse.x, y: this.mouse.y, angle: this.ghostAngle };
    if (tool === 'box') this.ghost = { ...base, shape: 'poly', w: s, h: s };
    else if (tool === 'plank') this.ghost = { ...base, shape: 'poly', w: s * 2.6, h: 14 };
    else if (tool === 'ball' || tool === 'bomb') this.ghost = { ...base, shape: 'circle', radius: Math.max(10, s * 0.45) };
    else this.ghost = { ...base, shape: 'poly', w: s * 1.15, h: s * 1.15 };
  }

  onDown(e) {
    const p = this.toWorld(e);
    this.mouse.x = p.x;
    this.mouse.y = p.y;
    this.mouse.down = true;
    this.game.sound.ensure();
    const tool = this.game.tool();
    const mat = this.game.material();
    const s = this.game.size();

    if (tool === 'drag') {
      const b = this.pick(p.x, p.y);
      if (b && !b.isStatic) {
        b.wake();
        this.dragBody = b;
        const c = Math.cos(-b.angle);
        const sn = Math.sin(-b.angle);
        const dx = p.x - b.x;
        const dy = p.y - b.y;
        this.dragLocal = { x: dx * c - dy * sn, y: dx * sn + dy * c };
        this.game.selected = b;
      }
      return;
    }
    if (tool === 'box') { createBox(this.world, p.x, p.y, s, s, mat, this.ghostAngle); this.game.sound.pop(); }
    else if (tool === 'plank') { createPlank(this.world, p.x, p.y, s * 2.6, this.ghostAngle, mat); this.game.sound.pop(); }
    else if (tool === 'ball') { createBall(this.world, p.x, p.y, Math.max(10, s * 0.45), mat); this.game.sound.pop(); }
    else if (tool === 'poly') { createPolygon(this.world, p.x, p.y, 5, s * 0.58, mat); this.game.sound.pop(); }
    else if (tool === 'bomb') { createBomb(this.world, p.x, p.y, Math.max(12, s * 0.45)); this.game.sound.pop(); }
    else if (tool === 'erase') {
      const b = this.pick(p.x, p.y);
      if (b && !b.isStatic) {
        this.world.removeBody(b);
        this.game.sound.click();
      }
    } else if (tool === 'blast') {
      this.blastAt(p.x, p.y, 150, 560);
    } else if (tool === 'rope') {
      const b = this.pick(p.x, p.y);
      if (!this.ropeFirst) {
        if (b) {
          const c = Math.cos(-b.angle);
          const sn = Math.sin(-b.angle);
          const dx = p.x - b.x;
          const dy = p.y - b.y;
          this.ropeFirst = { body: b, local: { x: dx * c - dy * sn, y: dx * sn + dy * c } };
        } else {
          this.ropeFirst = { world: { x: p.x, y: p.y } };
        }
      } else {
        const first = this.ropeFirst;
        this.ropeFirst = null;
        if (first.body && b && b !== first.body) {
          const c = Math.cos(-b.angle);
          const sn = Math.sin(-b.angle);
          const dx = p.x - b.x;
          const dy = p.y - b.y;
          rope(this.world, first.body, first.local, b, { x: dx * c - dy * sn, y: dx * sn + dy * c });
          this.game.sound.click();
        } else if (first.body && !b) {
          pinToWorld(this.world, first.body, first.local, { x: p.x, y: p.y });
          this.game.sound.click();
        } else if (first.world && b) {
          pinToWorld(this.world, b, { x: 0, y: 0 }, first.world);
          this.game.sound.click();
        }
      }
    }
    this.game.onChange();
  }

  onUp() {
    this.mouse.down = false;
    if (this.dragBody) {
      // Throw: blend the part's own speed with the pointer's flick.
      const b = this.dragBody;
      b.vx = b.vx * 0.35 + this.mouse.vx * 0.75;
      b.vy = b.vy * 0.35 + this.mouse.vy * 0.75;
      const sp = Math.hypot(b.vx, b.vy);
      const cap = 1500;
      if (sp > cap) {
        b.vx = (b.vx / sp) * cap;
        b.vy = (b.vy / sp) * cap;
      }
      this.dragBody = null;
    }
  }

  onDoubleClick(e) {
    const p = this.toWorld(e);
    const b = this.pick(p.x, p.y);
    if (b && b.kind === 'bomb') this.detonate(b, 170, 640);
  }

  detonate(bomb, radius, power) {
    const { x, y } = bomb;
    this.world.removeBody(bomb);
    this.blastAt(x, y, radius, power, bomb);
  }

  blastAt(x, y, radius, power, skip = null) {
    this.world.explode(x, y, radius, power);
    this.game.particles.explosion(x, y);
    this.game.renderer.addShake(Math.min(13, power / 60));
    this.game.sound.boom();
    // Chain: other bombs caught in the blast go off too.
    for (const b of [...this.world.bodies]) {
      if (b.kind === 'bomb' && b !== skip && Math.hypot(b.x - x, b.y - y) < radius) {
        const bx = b.x;
        const by = b.y;
        this.world.removeBody(b);
        this.world.explode(bx, by, radius * 0.9, power * 0.9);
        this.game.particles.explosion(bx, by);
      }
    }
    this.game.onChange();
  }

  // Called every physics step from the main loop: the drag spring.
  updateDrag(dt) {
    if (!this.dragBody) return;
    const b = this.dragBody;
    if (!this.world.bodies.includes(b)) {
      this.dragBody = null;
      return;
    }
    b.wake();
    const anchor = b.localToWorld(this.dragLocal.x, this.dragLocal.y);
    const pvx = b.vx - b.angVel * (anchor.y - b.y);
    const pvy = b.vy + b.angVel * (anchor.x - b.x);
    const fx = (this.mouse.x - anchor.x) * 26 * b.mass - pvx * 3.4 * b.mass;
    const fy = (this.mouse.y - anchor.y) * 26 * b.mass - pvy * 3.4 * b.mass;
    b.vx += (fx / b.mass) * dt;
    b.vy += (fy / b.mass) * dt;
    b.angVel += (((anchor.x - b.x) * fy - (anchor.y - b.y) * fx) * b.invInertia) * dt * 0.35;
  }

  dragLine() {
    if (!this.dragBody) return null;
    const anchor = this.dragBody.localToWorld(this.dragLocal.x, this.dragLocal.y);
    return { fromX: anchor.x, fromY: anchor.y, toX: this.mouse.x, toY: this.mouse.y };
  }
}
