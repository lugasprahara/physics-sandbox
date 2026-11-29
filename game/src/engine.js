// engine.js — a small rigid-body physics engine written for Toppleworks.
// Bodies are circles and convex polygons. Collisions are found with the
// separating-axis test (with face clipping for polygon pairs, so stacks get
// two contact points and stand still), solved with sequential impulses for
// normal force and friction, plus position correction, distance joints for
// ropes and axles, pin joints for pivots, and simple sleep so finished
// structures stop jittering.

let nextBodyId = 1;

export class Body {
  constructor(opts) {
    this.id = nextBodyId++;
    this.shape = opts.shape; // 'circle' | 'poly'
    this.x = opts.x;
    this.y = opts.y;
    this.vx = 0;
    this.vy = 0;
    this.angle = opts.angle ?? 0;
    this.angVel = 0;
    this.radius = opts.radius ?? 0; // circles
    this.localVerts = opts.verts ?? null; // polys: [{x, y}] around centroid
    this.worldVerts = [];
    this.isStatic = opts.isStatic ?? false;
    this.material = opts.material;
    this.friction = opts.friction;
    this.restitution = opts.restitution;
    this.kind = opts.kind ?? 'part'; // 'part' | 'bomb' | 'wheel' | 'ground'
    this.seed = (this.id * 2654435761) % 100000;
    this.asleep = false;
    this.sleepTime = 0;
    this.motorSpeed = null; // wheels: target angular velocity, rad/s
    this.bornAt = 0; // world time when the body appeared
    this.bornY = this.y;
    this.bornAngle = this.angle;
    this.toppled = false;

    const area = this.computeArea();
    const mass = this.isStatic ? 0 : Math.max(0.05, area * opts.density * 0.001);
    this.mass = mass;
    this.invMass = this.isStatic ? 0 : 1 / mass;
    const inertia = this.computeInertia(mass);
    this.invInertia = this.isStatic || inertia <= 0 ? 0 : 1 / inertia;
    this.updateWorldVerts();
  }

  computeArea() {
    if (this.shape === 'circle') return Math.PI * this.radius * this.radius;
    let a = 0;
    const v = this.localVerts;
    for (let i = 0; i < v.length; i++) {
      const p = v[i];
      const q = v[(i + 1) % v.length];
      a += p.x * q.y - q.x * p.y;
    }
    return Math.abs(a) / 2;
  }

  computeInertia(mass) {
    if (this.shape === 'circle') return 0.5 * mass * this.radius * this.radius;
    // Polygon inertia about its centroid: I = (m / (12A)) * the summed cross
    // and dot terms below; den accumulates 2A, so this is mass * num / (6 * den).
    let num = 0;
    let den = 0;
    const v = this.localVerts;
    for (let i = 0; i < v.length; i++) {
      const p = v[i];
      const q = v[(i + 1) % v.length];
      const cross = p.x * q.y - q.x * p.y;
      num += cross * (p.x * p.x + p.x * q.x + q.x * q.x + p.y * p.y + p.y * q.y + q.y * q.y);
      den += cross;
    }
    if (den === 0) return mass * 100;
    return Math.abs((mass * num) / (6 * den));
  }

  updateWorldVerts() {
    if (this.shape !== 'poly') return;
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    this.worldVerts = this.localVerts.map((p) => ({
      x: this.x + p.x * c - p.y * s,
      y: this.y + p.x * s + p.y * c,
    }));
  }

  localToWorld(lx, ly) {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    return { x: this.x + lx * c - ly * s, y: this.y + lx * s + ly * c };
  }

  speed2() {
    return this.vx * this.vx + this.vy * this.vy;
  }

  wake() {
    this.asleep = false;
    this.sleepTime = 0;
  }
}

// ---- collision detection -------------------------------------------------

function projectVerts(verts, nx, ny) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of verts) {
    const d = p.x * nx + p.y * ny;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function projectCircle(body, nx, ny) {
  const c = body.x * nx + body.y * ny;
  return { min: c - body.radius, max: c + body.radius };
}

// For one body, find its face with the largest separation against the other
// body's vertices: the signed distance from the face plane to the other's
// closest vertex (negative while the face is penetrated). Box2D-lite style —
// per-face separation, unlike a raw interval overlap, knows WHICH face of a
// body an axis belongs to, so a big ground slab cannot nominate its far side.
function faceSeparation(owner, other) {
  let best = { sep: -Infinity, index: 0, nx: 0, ny: 0 };
  const ov = owner.worldVerts;
  for (let i = 0; i < ov.length; i++) {
    const p = ov[i];
    const q = ov[(i + 1) % ov.length];
    let nx = q.y - p.y;
    let ny = -(q.x - p.x);
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    let minSep = Infinity;
    for (const v of other.worldVerts) {
      const s = (v.x - p.x) * nx + (v.y - p.y) * ny;
      if (s < minSep) minSep = s;
    }
    if (minSep > best.sep) best = { sep: minSep, index: i, nx, ny };
  }
  return best;
}

// Clip a segment to the side of a face; used to build 2-point manifolds.
function clipSegment(points, nx, ny, offset) {
  const out = [];
  if (points.length === 0) return out;
  const d0 = points[0].x * nx + points[0].y * ny - offset;
  const d1 = points.length > 1 ? points[1].x * nx + points[1].y * ny - offset : d0;
  if (d0 <= 0) out.push(points[0]);
  if (points.length > 1 && d1 <= 0) out.push(points[1]);
  if (points.length > 1 && d0 * d1 < 0) {
    const t = d0 / (d0 - d1);
    out.push({
      x: points[0].x + (points[1].x - points[0].x) * t,
      y: points[0].y + (points[1].y - points[0].y) * t,
    });
  }
  return out;
}

function polyPolyContacts(a, b) {
  const fa = faceSeparation(a, b);
  if (fa.sep > 0) return [];
  const fb = faceSeparation(b, a);
  if (fb.sep > 0) return [];
  // The reference face is the one with the larger separation (the shallower
  // penetration); a small bias keeps a's face on near-ties, as in Box2D-lite.
  let ref;
  let inc;
  let refFace;
  if (fb.sep > fa.sep + 0.01) {
    ref = b;
    inc = a;
    refFace = fb;
  } else {
    ref = a;
    inc = b;
    refFace = fa;
  }
  const rv = ref.worldVerts;
  const r0 = rv[refFace.index];
  const r1 = rv[(refFace.index + 1) % rv.length];
  // Incident face: the face of `inc` most anti-parallel to the reference normal.
  const iv = inc.worldVerts;
  let incIdx = 0;
  let incBest = Infinity;
  for (let i = 0; i < iv.length; i++) {
    const p = iv[i];
    const q = iv[(i + 1) % iv.length];
    let ex = q.y - p.y;
    let ey = -(q.x - p.x);
    const len = Math.hypot(ex, ey) || 1;
    const d = (ex / len) * refFace.nx + (ey / len) * refFace.ny;
    if (d < incBest) {
      incBest = d;
      incIdx = i;
    }
  }
  let face = [iv[incIdx], iv[(incIdx + 1) % iv.length]].map((p) => ({ x: p.x, y: p.y }));
  // Clip the incident face to the reference face's side planes.
  let tx = r1.x - r0.x;
  let ty = r1.y - r0.y;
  const tl = Math.hypot(tx, ty) || 1;
  tx /= tl;
  ty /= tl;
  face = clipSegment(face, -tx, -ty, -(r0.x * tx + r0.y * ty));
  face = clipSegment(face, tx, ty, r1.x * tx + r1.y * ty);
  // Solver normal points from a to b; the reference face's outward normal
  // already does when the reference is a, and is negated when it is b.
  let nx = refFace.nx;
  let ny = refFace.ny;
  if (ref === b) {
    nx = -nx;
    ny = -ny;
  }
  const contacts = [];
  for (const p of face) {
    const sep = (p.x - r0.x) * refFace.nx + (p.y - r0.y) * refFace.ny;
    if (sep <= 0.5) contacts.push({ x: p.x, y: p.y, nx, ny, pen: -sep });
  }
  if (contacts.length === 0) {
    contacts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, nx, ny, pen: -refFace.sep });
  }
  return contacts;
}

function circlePolyContacts(circle, poly, flip) {
  // Closest point on the polygon to the circle centre.
  const verts = poly.worldVerts;
  let bestDist2 = Infinity;
  let closest = null;
  let inside = true;
  for (let i = 0; i < verts.length; i++) {
    const p = verts[i];
    const q = verts[(i + 1) % verts.length];
    let ex = q.y - p.y;
    let ey = -(q.x - p.x);
    const el = Math.hypot(ex, ey) || 1;
    ex /= el;
    ey /= el;
    const sep = (circle.x - p.x) * ex + (circle.y - p.y) * ey;
    if (sep > 0) inside = false;
    const abx = q.x - p.x;
    const aby = q.y - p.y;
    const t = Math.max(0, Math.min(1, ((circle.x - p.x) * abx + (circle.y - p.y) * aby) / (abx * abx + aby * aby || 1)));
    const cx = p.x + abx * t;
    const cy = p.y + aby * t;
    const d2 = (circle.x - cx) ** 2 + (circle.y - cy) ** 2;
    if (d2 < bestDist2) {
      bestDist2 = d2;
      closest = { x: cx, y: cy };
    }
  }
  const dist = Math.sqrt(bestDist2);
  if (!inside && dist > circle.radius) return [];
  let nx = circle.x - closest.x;
  let ny = circle.y - closest.y;
  const nl = Math.hypot(nx, ny);
  if (nl < 1e-6) {
    nx = 0;
    ny = -1;
  } else {
    nx /= nl;
    ny /= nl;
  }
  // Normal must point from body a to body b for the solver.
  const pen = inside ? circle.radius + dist : circle.radius - dist;
  if (flip) {
    nx = -nx;
    ny = -ny;
  }
  return [{ x: closest.x, y: closest.y, nx, ny, pen }];
}

function circleCircleContacts(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const pen = a.radius + b.radius - dist;
  if (pen <= 0) return [];
  let nx = 1;
  let ny = 0;
  if (dist > 1e-6) {
    nx = dx / dist;
    ny = dy / dist;
  }
  return [{
    x: a.x + nx * (a.radius - pen / 2),
    y: a.y + ny * (a.radius - pen / 2),
    nx, ny, pen,
  }];
}

export function collide(a, b) {
  if (a.shape === 'circle' && b.shape === 'circle') return circleCircleContacts(a, b);
  if (a.shape === 'poly' && b.shape === 'poly') return polyPolyContacts(a, b);
  if (a.shape === 'circle' && b.shape === 'poly') return circlePolyContacts(a, b, true);
  return circlePolyContacts(b, a, false);
}

// ---- the world ------------------------------------------------------------

export class World {
  constructor() {
    this.bodies = [];
    this.joints = []; // {a, b, localA, localB, length, kind}
    this.gravity = { x: 0, y: 1500 };
    this.time = 0;
    this.onImpact = null; // (impactSpeed, x, y) callback for sound / dust
    this.bounds = { w: 1280, h: 800 };
  }

  addBody(body) {
    body.bornAt = this.time;
    this.bodies.push(body);
    return body;
  }

  removeBody(body) {
    this.bodies = this.bodies.filter((b) => b !== body);
    this.joints = this.joints.filter((j) => j.a !== body && j.b !== body);
  }

  addJoint(joint) {
    this.joints.push(joint);
    return joint;
  }

  clearDynamics() {
    this.bodies = this.bodies.filter((b) => b.isStatic);
    this.joints = [];
  }

  // Broad phase: plain O(n^2) with an AABB reject; body counts stay modest.
  aabb(body) {
    if (body.shape === 'circle') {
      return { minX: body.x - body.radius, maxX: body.x + body.radius, minY: body.y - body.radius, maxY: body.y + body.radius };
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of body.worldVerts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, maxX, minY, maxY };
  }

  step(dt) {
    this.time += dt;
    const bodies = this.bodies;

  // Integrate forces.
    for (const b of bodies) {
      if (b.isStatic || b.asleep) continue;
      b.vx += this.gravity.x * dt;
      b.vy += this.gravity.y * dt;
      if (b.motorSpeed !== null) {
        b.wake(); // a driven wheel must never doze off under its vehicle
        const diff = b.motorSpeed - b.angVel;
        b.angVel += Math.max(-90 * dt, Math.min(90 * dt, diff));
      }
      // Gentle air drag keeps chaos readable.
      b.vx *= 0.999;
      b.vy *= 0.999;
      b.angVel *= 0.998;
    }

    // Axle suspensions: stiff springs along the axle line transfer a
    // vehicle's weight onto its wheels as real force, so the wheel-ground
    // contact carries load and its friction can actually drive the vehicle.
    for (const j of this.joints) {
      if (j.kind !== 'axle' || !j.b || this.disableAxleSprings) continue;
      const A = j.a;
      const B = j.b;
      if (A.isStatic || B.isStatic || A.asleep || B.asleep) continue;
      const { pa, pb } = this.jointAnchors(j);
      let dx = pb.x - pa.x;
      let dy = pb.y - pa.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1e-6) continue;
      dx /= dist;
      dy /= dist;
      const stretch = dist - j.length;
      const relVel = (B.vx - A.vx) * dx + (B.vy - A.vy) * dy;
      const force = stretch * 620 - relVel * 26;
      A.vx += dx * force * A.invMass * dt;
      A.vy += dy * force * A.invMass * dt;
      B.vx -= dx * force * B.invMass * dt;
      B.vy -= dy * force * B.invMass * dt;
    }

    // Integrate positions.
    for (const b of bodies) {
      if (b.isStatic || b.asleep) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.angVel * dt;
      b.updateWorldVerts();
    }

    // Find contacts.
    const contacts = [];
    const boxes = bodies.map((b) => this.aabb(b));
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const A = bodies[i];
        const B = bodies[j];
        if (A.isStatic && B.isStatic) continue;
        if (A.asleep && B.asleep) continue;
        const ba = boxes[i];
        const bb = boxes[j];
        if (ba.maxX < bb.minX || bb.maxX < ba.minX || ba.maxY < bb.minY || bb.maxY < ba.minY) continue;
        const found = collide(A, B);
        for (const c of found) {
          c.a = A;
          c.b = B;
          contacts.push(c);
        }
      }
    }

    // Wake bodies hit hard by an awake one.
    for (const c of contacts) {
      const relVx = c.b.vx - c.a.vx;
      const relVy = c.b.vy - c.a.vy;
      const approach = -(relVx * c.nx + relVy * c.ny);
      if (approach > 90) {
        c.a.wake();
        c.b.wake();
      }
    }

    // Solve velocity constraints.
    const prepared = contacts.map((c) => this.prepareContact(c, dt));
    for (let iter = 0; iter < 10; iter++) {
      for (const c of prepared) this.solveContact(c, dt);
    }

    // Impact reporting (sound + dust) from the strongest contacts.
    if (this.onImpact) {
      for (const c of prepared) {
        if (c.impact > 140) this.onImpact(c.impact, c.x, c.y);
      }
    }

    // Rope damping: one impulse pass along each rope/pin, applied at the
    // anchors with their angular terms, bleeding a few percent of the
    // stretch-direction relative velocity. Swing (perpendicular) is
    // untouched, but the stretch oscillation that trampolines bridge decks
    // dies out.
    for (const j of this.joints) {
      if (j.kind !== 'rope' && j.kind !== 'pin') continue;
      if (j.length < 20) continue; // pins and lashings have no stretch to damp
      const A = j.a;
      const B = j.b;
      const { pa, pb } = this.jointAnchors(j);
      let nx = pb.x - pa.x;
      let ny = pb.y - pa.y;
      const dist = Math.hypot(nx, ny);
      if (dist < 1e-6) continue;
      nx /= dist;
      ny /= dist;
      const rax = pa.x - A.x;
      const ray = pa.y - A.y;
      const rbx = B ? pb.x - B.x : 0;
      const rby = B ? pb.y - B.y : 0;
      const va = { x: A.vx - A.angVel * ray, y: A.vy + A.angVel * rax };
      const vb = B ? { x: B.vx - B.angVel * rby, y: B.vy + B.angVel * rbx } : { x: 0, y: 0 };
      const rvn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
      const invA = A.isStatic || A.asleep ? 0 : A.invMass;
      const invB = B && !B.isStatic && !B.asleep ? B.invMass : 0;
      if (invA === 0 && invB === 0) continue;
      const inA = invA > 0 ? A.invInertia : 0;
      const inB = invB > 0 ? B.invInertia : 0;
      const crossA = rax * ny - ray * nx;
      const crossB = rbx * ny - rby * nx;
      const w = invA + inA * crossA * crossA + invB + inB * crossB * crossB;
      const lambda = (-0.055 * rvn) / Math.max(1e-9, w);
      this.applyImpulse(A, nx * lambda, ny * lambda, rax, ray, -1);
      if (B) this.applyImpulse(B, nx * lambda, ny * lambda, rbx, rby, 1);
    }

    // Position correction: push apart along the normal, translation only.
    // First snapshot positions: after the position phase, velocities are
    // reconciled with the motion the corrections actually produced, so a
    // body held by a rope or a stack does not silently accumulate the
    // velocity gravity keeps adding while it cannot move.
    for (const b of bodies) {
      b._px = b.x;
      b._py = b.y;
      b._pa = b.angle;
    }
    for (const c of contacts) {
      const A = c.a;
      const B = c.b;
      const invA = A.asleep ? 0 : A.invMass;
      const invB = B.asleep ? 0 : B.invMass;
      const sum = invA + invB;
      if (sum === 0) continue;
      const corr = Math.max(0, c.pen - 0.6) * 0.3;
      A.x -= c.nx * corr * (invA / sum);
      A.y -= c.ny * corr * (invA / sum);
      B.x += c.nx * corr * (invB / sum);
      B.y += c.ny * corr * (invB / sum);
      A.updateWorldVerts();
      B.updateWorldVerts();
    }
    for (let k = 0; k < 3; k++) {
      for (const j of this.joints) this.solveJointPosition(j);
    }
    for (const b of bodies) b.updateWorldVerts();

    // Velocity reconciliation: fold the position phase's displacement back
    // into velocity (clamped, so a deep-overlap correction cannot launch
    // anything). This is what makes ropes, axles and pins behave: a held
    // body's velocity becomes the motion it really made.
    for (const b of bodies) {
      if (b.isStatic || b.asleep) continue;
      if (this.disableReconcile) continue;
      let dvx = (b.x - b._px) / dt;
      let dvy = (b.y - b._py) / dt;
      const dv = Math.hypot(dvx, dvy);
      const maxDv = 900;
      if (dv > maxDv) {
        dvx = (dvx / dv) * maxDv;
        dvy = (dvy / dv) * maxDv;
      }
      b.vx += dvx;
      b.vy += dvy;
      let da = (b.angle - b._pa) / dt;
      da = Math.max(-24, Math.min(24, da));
      b.angVel += da;
    }

    // Sleep bookkeeping: slow bodies in contact settle down. A body tied by a
    // joint to a body that is still awake may not sleep — otherwise hanging
    // loads and driven vehicles freeze mid-mechanism.
    const touching = new Set();
    for (const c of contacts) {
      touching.add(c.a);
      touching.add(c.b);
    }
    const jointAwake = new Set();
    for (const j of this.joints) {
      const aAwake = !j.a.isStatic && !j.a.asleep;
      const bAwake = j.b && !j.b.isStatic && !j.b.asleep;
      if (aAwake && j.b) jointAwake.add(j.b);
      if (bAwake) jointAwake.add(j.a);
    }
    for (const b of bodies) {
      if (b.isStatic || b.asleep) continue;
      if (b.motorSpeed !== null || jointAwake.has(b)) {
        b.sleepTime = 0;
      } else if (b.speed2() < 900 && Math.abs(b.angVel) < 0.25 && touching.has(b)) {
        b.sleepTime += dt;
        if (b.sleepTime > 0.55) {
          b.asleep = true;
          b.vx = 0;
          b.vy = 0;
          b.angVel = 0;
        }
      } else {
        b.sleepTime = 0;
      }
      if (!b.toppled) {
        const turned = Math.abs(((b.angle - b.bornAngle) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
        if (b.y - b.bornY > 46 || turned > 0.85) b.toppled = true;
      }
    }

    // Safety net: nothing leaves the world sideways or falls forever.
    for (const b of [...bodies]) {
      if (b.isStatic) continue;
      if (b.y > this.bounds.h + 500 || b.x < -600 || b.x > this.bounds.w + 600) this.removeBody(b);
    }
  }

  prepareContact(c, dt) {
    const A = c.a;
    const B = c.b;
    c.rax = c.x - A.x;
    c.ray = c.y - A.y;
    c.rbx = c.x - B.x;
    c.rby = c.y - B.y;
    const invA = A.asleep ? 0 : A.invMass;
    const invB = B.asleep ? 0 : B.invMass;
    const inA = A.asleep ? 0 : A.invInertia;
    const inB = B.asleep ? 0 : B.invInertia;
    const raCrossN = c.rax * c.ny - c.ray * c.nx;
    const rbCrossN = c.rbx * c.ny - c.rby * c.nx;
    c.massNormal = 1 / Math.max(1e-9, invA + invB + inA * raCrossN ** 2 + inB * rbCrossN ** 2);
    const tx = -c.ny;
    const ty = c.nx;
    const raCrossT = c.rax * ty - c.ray * tx;
    const rbCrossT = c.rbx * ty - c.rby * tx;
    c.massTangent = 1 / Math.max(1e-9, invA + invB + inA * raCrossT ** 2 + inB * rbCrossT ** 2);
    c.tx = tx;
    c.ty = ty;
    c.mu = Math.sqrt(A.friction * B.friction);
    c.rest = Math.max(A.restitution, B.restitution);
    const relVx = (B.vx + -B.angVel * c.rby) - (A.vx + -A.angVel * c.ray);
    const relVy = (B.vy + B.angVel * c.rbx) - (A.vy + A.angVel * c.rax);
    const vn = relVx * c.nx + relVy * c.ny;
    c.impact = Math.max(0, -vn);
    c.restVelocity = vn < -120 ? -c.rest * vn : 0;
    // Baumgarte bias: penetration past the slop becomes a separating target
    // velocity inside the impulse solve, so stacks push back through their
    // load path instead of sinking and being shoved out afterwards.
    c.bias = this.disableBias ? 0 : Math.min(420, (0.22 / dt) * Math.max(0, c.pen - 0.5));
    c.normalImpulse = 0;
    c.tangentImpulse = 0;
    return c;
  }

  applyImpulse(body, ix, iy, rx, ry, sign) {
    if (body.isStatic || body.asleep) return;
    body.vx += sign * ix * body.invMass;
    body.vy += sign * iy * body.invMass;
    body.angVel += sign * (rx * iy - ry * ix) * body.invInertia;
  }

  solveContact(c, dt) {
    const A = c.a;
    const B = c.b;
    // Relative velocity at the contact point.
    let rvx = (B.vx - B.angVel * c.rby) - (A.vx - A.angVel * c.ray);
    let rvy = (B.vy + B.angVel * c.rbx) - (A.vy + A.angVel * c.rax);
    const vn = rvx * c.nx + rvy * c.ny;
    const target = Math.max(c.restVelocity, c.bias);
    let lambda = (target - vn) * c.massNormal;
    const old = c.normalImpulse;
    c.normalImpulse = Math.max(0, old + lambda);
    lambda = c.normalImpulse - old;
    this.applyImpulse(A, c.nx * lambda, c.ny * lambda, c.rax, c.ray, -1);
    this.applyImpulse(B, c.nx * lambda, c.ny * lambda, c.rbx, c.rby, 1);

    rvx = (B.vx - B.angVel * c.rby) - (A.vx - A.angVel * c.ray);
    rvy = (B.vy + B.angVel * c.rbx) - (A.vy + A.angVel * c.rax);
    const vt = rvx * c.tx + rvy * c.ty;
    let lambdaT = -vt * c.massTangent;
    const maxFriction = c.mu * c.normalImpulse;
    const oldT = c.tangentImpulse;
    c.tangentImpulse = Math.max(-maxFriction, Math.min(maxFriction, oldT + lambdaT));
    lambdaT = c.tangentImpulse - oldT;
    this.applyImpulse(A, c.tx * lambdaT, c.ty * lambdaT, c.rax, c.ray, -1);
    this.applyImpulse(B, c.tx * lambdaT, c.ty * lambdaT, c.rbx, c.rby, 1);
  }

  jointAnchors(j) {
    const pa = j.a.localToWorld(j.localA.x, j.localA.y);
    const pb = j.b ? j.b.localToWorld(j.localB.x, j.localB.y) : { x: j.worldB.x, y: j.worldB.y };
    return { pa, pb };
  }

  solveJointPosition(j) {
    // Position-based distance constraint WITH rotation: the correction is
    // applied at the anchor points, so a pin really pins and a two-point
    // bolt keeps a mast from cartwheeling — a translation-only correction
    // cannot, because opposite anchor errors cancel for it.
    const { pa, pb } = this.jointAnchors(j);
    let dx = pb.x - pa.x;
    let dy = pb.y - pa.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-6) return;
    dx /= dist;
    dy /= dist;
    const A = j.a;
    const B = j.b;
    const invA = A.isStatic || A.asleep ? 0 : A.invMass;
    const invB = B && !B.isStatic && !B.asleep ? B.invMass : 0;
    if (invA === 0 && invB === 0) return;
    const inA = invA > 0 ? A.invInertia : 0;
    const inB = invB > 0 ? B.invInertia : 0;
    const rax = pa.x - A.x;
    const ray = pa.y - A.y;
    const rbx = B ? pb.x - B.x : 0;
    const rby = B ? pb.y - B.y : 0;
    const crossA = rax * dy - ray * dx;
    const crossB = rbx * dy - rby * dx;
    const wA = invA + inA * crossA * crossA;
    const wB = invB + inB * crossB * crossB;
    const strength = j.kind === 'pin' ? 0.8 : 0.5;
    const s = ((dist - j.length) * strength) / (wA + wB);
    if (invA > 0) {
      A.x += dx * s * invA;
      A.y += dy * s * invA;
      A.angle += inA * (rax * (dy * s) - ray * (dx * s));
      A.updateWorldVerts();
    }
    if (B && invB > 0) {
      B.x -= dx * s * invB;
      B.y -= dy * s * invB;
      B.angle -= inB * (rbx * (dy * s) - rby * (dx * s));
      B.updateWorldVerts();
    }
  }

  // Radial blast: push everything away from (x, y), harder near the centre.
  explode(x, y, radius, power) {
    for (const b of this.bodies) {
      if (b.isStatic) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist > radius) continue;
      b.wake();
      const fall = 1 - dist / radius;
      const nx = dist > 1e-4 ? dx / dist : 0;
      const ny = dist > 1e-4 ? dy / dist : -1;
      const kick = power * fall;
      b.vx += nx * kick;
      b.vy += ny * kick - 140 * fall;
      b.angVel += (Math.sin(b.seed) * 3.2) * fall;
    }
  }
}
