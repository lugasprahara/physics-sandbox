// particles.js — dust, sparks and debris. Purely cosmetic: particles never
// collide, they just make force visible — a puff where a part lands hard, a
// flash and flying chips when a bomb goes off.

export class Particles {
  constructor() {
    this.items = [];
  }

  dust(x, y, strength) {
    const n = Math.min(10, 3 + Math.floor(strength / 60));
    for (let i = 0; i < n; i++) {
      this.items.push({
        x: x + (Math.random() - 0.5) * 22,
        y: y + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 130,
        vy: -Math.random() * 90 - 12,
        life: 0,
        maxLife: 0.5 + Math.random() * 0.4,
        size: 3 + Math.random() * 6,
        kind: 'dust',
      });
    }
  }

  explosion(x, y) {
    this.items.push({ x, y, vx: 0, vy: 0, life: 0, maxLife: 0.22, size: 26, kind: 'flash' });
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 120 + Math.random() * 430;
      this.items.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 90,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.5,
        size: 2 + Math.random() * 4,
        kind: Math.random() < 0.5 ? 'spark' : 'smoke',
      });
    }
  }

  confettiPop(x, y) {
    for (let i = 0; i < 14; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
      const sp = 190 + Math.random() * 240;
      this.items.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0,
        maxLife: 0.7 + Math.random() * 0.4,
        size: 3 + Math.random() * 3,
        kind: 'spark',
      });
    }
  }

  step(dt) {
    for (const p of this.items) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'dust' || p.kind === 'smoke') {
        p.vx *= 0.94;
        p.vy = p.vy * 0.94 - 14 * dt;
        p.size += 9 * dt;
      } else if (p.kind === 'spark') {
        p.vy += 620 * dt;
      }
    }
    this.items = this.items.filter((p) => p.life < p.maxLife);
  }

  draw(ctx) {
    for (const p of this.items) {
      const t = 1 - p.life / p.maxLife;
      if (p.kind === 'flash') {
        const r = p.size * (1.6 - t);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.4);
        g.addColorStop(0, `rgba(255, 236, 170, ${0.85 * t})`);
        g.addColorStop(0.5, `rgba(255, 140, 40, ${0.5 * t})`);
        g.addColorStop(1, 'rgba(255, 90, 20, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'dust') {
        ctx.fillStyle = `rgba(196, 178, 150, ${0.4 * t})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'smoke') {
        ctx.fillStyle = `rgba(90, 84, 92, ${0.45 * t})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 1.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(255, ${150 + Math.floor(90 * t)}, 60, ${t})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
