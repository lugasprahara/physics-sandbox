// render.js — draws the yard and everything in it on a 2D canvas.
// Materials get texture (wood grain, stone speckle, steel rivets, glass
// shine) from a per-body seed, so the same part always looks the same and a
// built structure reads as built, not dumped.

import { materialOf } from './materials.js';

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.shake = 0;
  }

  addShake(amount) {
    this.shake = Math.min(14, this.shake + amount);
  }

  draw(world, particles, ui) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.save();
    if (this.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.shake *= 0.88;
    } else {
      this.shake = 0;
    }
    this.drawBackground(W, H, world.gravity);
    // Soft shadows first, then the ropes behind the parts, then the parts.
    for (const b of world.bodies) if (!b.isStatic) this.drawShadow(b);
    for (const j of world.joints) this.drawJoint(world, j);
    for (const b of world.bodies) this.drawBody(b);
    particles.draw(ctx);
    if (ui.ghost) this.drawGhost(ui.ghost);
    if (ui.dragLine) this.drawDragLine(ui.dragLine);
    if (ui.selected) this.drawSelection(ui.selected);
    ctx.restore();
  }

  drawBackground(W, H, gravity) {
    const ctx = this.ctx;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#8ec9e8');
    sky.addColorStop(0.62, '#cfeef7');
    sky.addColorStop(1, '#eaf7ee');
    ctx.fillStyle = sky;
    ctx.fillRect(-20, -20, W + 40, H + 40);
    // Sun and two lazy clouds.
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath();
    ctx.arc(W - 92, 74, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [cx, cy, s] of [[180, 70, 1], [520, 46, 0.7], [880, 96, 0.85]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 22 * s, 0, Math.PI * 2);
      ctx.arc(cx + 24 * s, cy + 4 * s, 16 * s, 0, Math.PI * 2);
      ctx.arc(cx - 24 * s, cy + 5 * s, 15 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    // Distant hills.
    ctx.fillStyle = '#a8d5a2';
    ctx.beginPath();
    ctx.moveTo(-20, H - 56);
    for (let x = -20; x <= W + 20; x += 40) {
      ctx.lineTo(x, H - 92 - Math.sin(x * 0.011) * 26 - Math.sin(x * 0.004) * 14);
    }
    ctx.lineTo(W + 20, H - 56);
    ctx.closePath();
    ctx.fill();
    // A small arrow in the corner shows which way gravity pulls.
    const gx = gravity.x;
    const gy = gravity.y;
    const mag = Math.hypot(gx, gy);
    if (mag > 1) {
      const ax = 40;
      const ay = 40;
      const dx = (gx / mag) * 17;
      const dy = (gy / mag) * 17;
      ctx.strokeStyle = 'rgba(40, 70, 110, 0.65)';
      ctx.fillStyle = 'rgba(40, 70, 110, 0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ax - dx, ay - dy);
      ctx.lineTo(ax + dx, ay + dy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ax + dx * 1.7, ay + dy * 1.7);
      ctx.lineTo(ax + dx - dy * 0.45, ay + dy + dx * 0.45);
      ctx.lineTo(ax + dx + dy * 0.45, ay + dy - dx * 0.45);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawShadow(b) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(30, 50, 30, 0.16)';
    ctx.beginPath();
    if (b.shape === 'circle') {
      ctx.ellipse(b.x + 5, b.y + 7, b.radius, b.radius * 0.92, 0, 0, Math.PI * 2);
    } else {
      ctx.ellipse(b.x + 5, b.y + 7, (b.w ?? 30) * 0.55, (b.h ?? 30) * 0.5, b.angle, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  drawJoint(world, j) {
    const ctx = this.ctx;
    const pa = j.a.localToWorld(j.localA.x, j.localA.y);
    const pb = j.b ? j.b.localToWorld(j.localB.x, j.localB.y) : j.worldB;
    ctx.strokeStyle = j.kind === 'axle' ? '#3d4750' : '#8a6b45';
    ctx.lineWidth = j.kind === 'axle' ? 5 : 3;
    ctx.beginPath();
    if (j.kind === 'rope') {
      // Ropes sag a little when they are slack.
      const dist = Math.hypot(pb.x - pa.x, pb.y - pa.y);
      const sag = Math.max(0, (j.length - dist) * 0.35);
      ctx.moveTo(pa.x, pa.y);
      ctx.quadraticCurveTo((pa.x + pb.x) / 2, (pa.y + pb.y) / 2 + sag, pb.x, pb.y);
    } else {
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
    }
    ctx.stroke();
    ctx.fillStyle = '#5d4630';
    ctx.beginPath();
    ctx.arc(pa.x, pa.y, 3, 0, Math.PI * 2);
    ctx.arc(pb.x, pb.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  drawBody(b) {
    const ctx = this.ctx;
    const m = materialOf(b.material);
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    if (b.shape === 'circle') this.drawCircle(b, m);
    else this.drawPoly(b, m);
    ctx.restore();
    if (b.asleep) {
      ctx.fillStyle = 'rgba(50, 70, 110, 0.55)';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('z', b.x + 8, b.y - 10);
      ctx.font = 'bold 8px system-ui, sans-serif';
      ctx.fillText('z', b.x + 15, b.y - 16);
    }
  }

  drawCircle(b, m) {
    const ctx = this.ctx;
    const r = b.radius;
    ctx.fillStyle = m.fill;
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (b.kind === 'bomb') {
      ctx.fillStyle = m.detail;
      ctx.beginPath();
      ctx.arc(0, -r - 3, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6b543a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -r + 2);
      ctx.quadraticCurveTo(5, -r - 6, 1, -r - 4);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `bold ${Math.floor(r)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, 1);
    } else if (b.kind === 'wheel') {
      ctx.strokeStyle = m.edge;
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -r * 0.8, Math.sin(a) * -r * 0.8);
        ctx.lineTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8);
        ctx.stroke();
      }
      ctx.fillStyle = m.edge;
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Ball shine.
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.beginPath();
      ctx.arc(-r * 0.35, -r * 0.38, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawPoly(b, m) {
    const ctx = this.ctx;
    const verts = b.localVerts;
    ctx.beginPath();
    ctx.moveTo(verts[0].x, verts[0].y);
    for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
    ctx.closePath();
    ctx.fillStyle = m.fill;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    // Texture inside the same outline.
    ctx.save();
    ctx.clip();
    const rand = seededRandom(b.seed);
    const w = b.w ?? 46;
    const h = b.h ?? 46;
    if (m.label === 'Wood') {
      ctx.strokeStyle = m.detail;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.5;
      const lines = Math.max(2, Math.floor(h / 11));
      for (let i = 0; i < lines; i++) {
        const y = -h / 2 + ((i + 0.5) / lines) * h;
        ctx.beginPath();
        ctx.moveTo(-w / 2, y);
        ctx.bezierCurveTo(-w / 6, y + (rand() - 0.5) * 4, w / 6, y + (rand() - 0.5) * 4, w / 2, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (m.label === 'Stone') {
      ctx.fillStyle = m.detail;
      for (let i = 0; i < 9; i++) {
        ctx.beginPath();
        ctx.arc((rand() - 0.5) * w * 0.85, (rand() - 0.5) * h * 0.85, 1.4 + rand() * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (m.label === 'Steel') {
      ctx.fillStyle = m.detail;
      for (const [cx, cy] of [[-w / 2 + 7, -h / 2 + 7], [w / 2 - 7, -h / 2 + 7], [-w / 2 + 7, h / 2 - 7], [w / 2 - 7, h / 2 - 7]]) {
        ctx.beginPath();
        ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(-w / 2, -h / 2, w, Math.min(6, h * 0.3));
    } else if (m.label === 'Glass' || m.label === 'Ice') {
      ctx.strokeStyle = m.detail;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-w * 0.22, h * 0.34);
      ctx.lineTo(w * 0.1, -h * 0.34);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w * 0.16, h * 0.3);
      ctx.lineTo(w * 0.34, -h * 0.12);
      ctx.stroke();
    }
    ctx.restore();
    if (b.kind === 'ground') {
      // Grass fringe along the top of the ground slab.
      ctx.strokeStyle = '#4e9b47';
      ctx.lineWidth = 2;
      const rand2 = seededRandom(b.seed + 7);
      ctx.beginPath();
      for (let x = -w / 2 + 4; x < w / 2 - 2; x += 9) {
        const gh = 4 + rand2() * 5;
        ctx.moveTo(x, -h / 2);
        ctx.lineTo(x + 2, -h / 2 - gh);
      }
      ctx.stroke();
    }
  }

  drawGhost(ghost) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.translate(ghost.x, ghost.y);
    ctx.rotate(ghost.angle ?? 0);
    ctx.fillStyle = '#2f7fd0';
    ctx.strokeStyle = '#14507f';
    ctx.lineWidth = 2;
    if (ghost.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, ghost.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(-ghost.w / 2, -ghost.h / 2, ghost.w, ghost.h);
      ctx.strokeRect(-ghost.w / 2, -ghost.h / 2, ghost.w, ghost.h);
    }
    ctx.restore();
  }

  drawDragLine(line) {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(20, 80, 140, 0.75)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(line.fromX, line.fromY);
    ctx.lineTo(line.toX, line.toY);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawSelection(body) {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(255, 170, 30, 0.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    if (body.shape === 'circle') ctx.arc(body.x, body.y, body.radius + 5, 0, Math.PI * 2);
    else {
      const vs = body.worldVerts;
      ctx.moveTo(vs[0].x, vs[0].y);
      for (let i = 1; i < vs.length; i++) ctx.lineTo(vs[i].x, vs[i].y);
      ctx.closePath();
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
