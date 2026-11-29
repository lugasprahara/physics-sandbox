// factory.js — builds parts and whole preset constructions for Toppleworks.
// Every part is a Body from the engine; presets compose the same parts the
// player can spawn by hand, so what the scenes teach is what the tools do.

import { Body } from './engine.js';
import { materialOf } from './materials.js';

function boxVerts(w, h) {
  const hw = w / 2;
  const hh = h / 2;
  // Winding chosen so the engine's outward normals point away from the centre.
  return [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];
}

function regularVerts(sides, radius) {
  const verts = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
    verts.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
  }
  return verts;
}

function makeBody(opts) {
  const m = materialOf(opts.material ?? 'wood');
  return new Body({
    friction: m.friction,
    restitution: m.restitution,
    density: m.density,
    ...opts,
  });
}

export function createBox(world, x, y, w, h, material = 'wood', angle = 0) {
  const b = makeBody({ shape: 'poly', verts: boxVerts(w, h), x, y, material, angle, kind: 'part' });
  b.w = w;
  b.h = h;
  return world.addBody(b);
}

export function createPlank(world, x, y, length, angle = 0, material = 'wood') {
  return createBox(world, x, y, length, 14, material, angle);
}

// A plank fixed in the world — ramps and ledges the player builds against.
export function createFixturePlank(world, x, y, length, angle = 0) {
  const b = makeBody({
    shape: 'poly',
    verts: [
      { x: -length / 2, y: -7 }, { x: length / 2, y: -7 },
      { x: length / 2, y: 7 }, { x: -length / 2, y: 7 },
    ],
    x, y, material: 'steel', angle, isStatic: true, kind: 'ground',
  });
  b.w = length;
  b.h = 14;
  return world.addBody(b);
}

export function createBall(world, x, y, radius, material = 'rubber') {
  const b = makeBody({ shape: 'circle', radius, x, y, material, kind: 'part' });
  return world.addBody(b);
}

export function createPolygon(world, x, y, sides, radius, material = 'stone') {
  const b = makeBody({ shape: 'poly', verts: regularVerts(sides, radius), x, y, material, kind: 'part' });
  return world.addBody(b);
}

export function createBomb(world, x, y, radius = 17) {
  const b = makeBody({ shape: 'circle', radius, x, y, material: 'bomb', kind: 'bomb' });
  return world.addBody(b);
}

export function createGround(world, w, h) {
  const ground = makeBody({
    shape: 'poly', verts: boxVerts(w, 64), x: w / 2, y: h - 32, material: 'stone', isStatic: true, kind: 'ground',
  });
  ground.friction = 0.9;
  return world.addBody(ground);
}

export function createWall(world, x, y, w2, h2) {
  const wall = makeBody({
    shape: 'poly', verts: boxVerts(w2, h2), x, y, material: 'stone', isStatic: true, kind: 'ground',
  });
  return world.addBody(wall);
}

// A box fixed in the world — bridge towers and other built scenery that the
// rest of the construction hangs from.
export function createFixtureBox(world, x, y, w, h, material = 'steel') {
  const b = makeBody({
    shape: 'poly', verts: boxVerts(w, h), x, y, material, isStatic: true, kind: 'fixture',
  });
  b.w = w;
  b.h = h;
  return world.addBody(b);
}

export function rope(world, a, localA, b, localB, slack = 1.0) {
  const pa = a.localToWorld(localA.x, localA.y);
  const pb = b.localToWorld(localB.x, localB.y);
  const length = Math.hypot(pb.x - pa.x, pb.y - pa.y) * slack;
  return world.addJoint({ a, b, localA, localB, length, kind: 'rope' });
}

export function pinToWorld(world, body, local, worldPoint) {
  return world.addJoint({
    a: body, b: null, localA: local, worldB: worldPoint, length: 0, kind: 'pin',
  });
}

// ---- preset constructions --------------------------------------------------

export function buildCastle(world, cx, groundY) {
  const bw = 34;
  const bh = 46;
  // Two towers with caps and a lintel, a keep in the middle, a ball on top.
  // Heights are stacked exactly: tower tops at groundY-184, caps to -200,
  // the lintel rests on the caps at -214, the upper keep rises to -306.
  for (const side of [-1, 1]) {
    const tx = cx + side * 120;
    for (let r = 0; r < 4; r++) {
      createBox(world, tx, groundY - bh / 2 - r * bh, bw, bh, r % 2 ? 'stone' : 'wood');
    }
    createBox(world, tx, groundY - 4 * bh - 8, bw + 18, 16, 'wood');
  }
  for (let r = 0; r < 3; r++) {
    createBox(world, cx, groundY - bh / 2 - r * bh, bw, bh, 'wood');
  }
  createPlank(world, cx, groundY - 4 * bh - 16 - 7, 300, 0, 'wood');
  for (let r = 0; r < 2; r++) {
    createBox(world, cx, groundY - 4 * bh - 16 - 14 - bh / 2 - r * bh, bw, bh, 'stone');
  }
  const crown = createBall(world, cx, groundY - 4 * bh - 16 - 14 - 2 * bh - 16, 15, 'rubber');
  return { crown };
}

export function buildPyramid(world, cx, groundY) {
  const s = 40;
  const rows = 6;
  for (let r = 0; r < rows; r++) {
    const n = rows - r;
    for (let i = 0; i < n; i++) {
      const x = cx + (i - (n - 1) / 2) * (s + 2);
      createBox(world, x, groundY - s / 2 - r * s, s, s, r % 2 ? 'wood' : 'stone');
    }
  }
  // A wide flat roof slab crowns the pyramid (a ball up here just rolls off,
  // and a narrow block would creep and slide).
  createBox(world, cx, groundY - rows * s - 8, 56, 16, 'stone');
}

export function buildDominoes(world, x0, groundY, count = 11) {
  const placed = [];
  for (let i = 0; i < count; i++) {
    placed.push(createBox(world, x0 + i * 52, groundY - 34, 12, 68, i % 3 === 2 ? 'glass' : 'wood'));
  }
  // A fixed ramp and a steel ball to start the run.
  createFixturePlank(world, x0 - 92, groundY - 66, 130, 0.42);
  const starter = createBall(world, x0 - 138, groundY - 118, 13, 'steel');
  return { placed, starter };
}

export function buildBridge(world, cx, groundY, w) {
  const deckY = groundY - 127; // plank bottoms rest exactly on the pillar tops
  const pillarL = createBox(world, cx - 180, groundY - 60, 44, 120, 'stone');
  const pillarR = createBox(world, cx + 180, groundY - 60, 44, 120, 'stone');
  const deck = [];
  for (let i = 0; i < 5; i++) {
    deck.push(createPlank(world, cx - 168 + i * 84, deckY, 82, 0, 'wood'));
  }
  // Neighbouring deck planks are lashed end to end, so the deck hangs and
  // sags as one chain instead of five separate boards.
  for (let i = 0; i < deck.length - 1; i++) {
    world.addJoint({
      a: deck[i], b: deck[i + 1],
      localA: { x: 41, y: 0 }, localB: { x: -41, y: 0 },
      length: 2, kind: 'axle',
    });
  }
  // Rope hangers from two fixed masts hold the deck, ends included.
  const mastL = createFixtureBox(world, cx - 180, groundY - 190, 16, 140, 'steel');
  const mastR = createFixtureBox(world, cx + 180, groundY - 190, 16, 140, 'steel');
  rope(world, mastL, { x: 0, y: -66 }, deck[0], { x: 28, y: 0 });
  rope(world, mastL, { x: 0, y: -66 }, deck[1], { x: -28, y: 0 });
  rope(world, mastL, { x: 0, y: -66 }, deck[2], { x: -34, y: 0 });
  rope(world, mastR, { x: 0, y: -66 }, deck[2], { x: 34, y: 0 });
  rope(world, mastR, { x: 0, y: -66 }, deck[3], { x: 28, y: 0 });
  rope(world, mastR, { x: 0, y: -66 }, deck[4], { x: -28, y: 0 });
  const crate = createBox(world, cx, deckY - 30, 38, 38, 'wood');
  return { deck, crate, mastL, mastR };
}

export function buildCar(world, x, y) {
  const chassis = createBox(world, x, y, 118, 22, 'steel');
  const cabin = createBox(world, x - 6, y - 24, 56, 24, 'glass');
  rope(world, chassis, { x: -6, y: -10 }, cabin, { x: 0, y: 12 }, 0.9);
  const wheelF = createBall(world, x + 40, y + 22, 17, 'rubber');
  const wheelB = createBall(world, x - 40, y + 22, 17, 'rubber');
  wheelF.kind = 'wheel';
  wheelB.kind = 'wheel';
  // Axles: stiff short ropes keep the wheels under the chassis but let them spin.
  world.addJoint({ a: chassis, b: wheelF, localA: { x: 40, y: 12 }, localB: { x: 0, y: 0 }, length: 10, kind: 'axle' });
  world.addJoint({ a: chassis, b: wheelB, localA: { x: -40, y: 12 }, localB: { x: 0, y: 0 }, length: 10, kind: 'axle' });
  return { chassis, cabin, wheels: [wheelF, wheelB] };
}

export function buildRamp(world, x, groundY, w = 190) {
  return createFixturePlank(world, x, groundY - 44, w, -0.36);
}

export function buildCatapult(world, cx, groundY) {
  // A pedestal, a pinned arm, a heavy stone SITTING on the right end and a
  // light ball cupped on the left end. Gravity on the stone slams the right
  // end down until the arm hits the pedestal — and the ball arcs up and to
  // the right, toward whatever the player built over there. It fires once,
  // as built; drag the arm back and reload it to fire again.
  const base = createBox(world, cx, groundY - 12, 170, 24, 'wood');
  createBox(world, cx, groundY - 62, 26, 76, 'wood'); // pedestal, standing on the base
  const pivotY = groundY - 110;
  const arm = createPlank(world, cx, pivotY, 230, 0, 'wood');
  pinToWorld(world, arm, { x: 0, y: 0 }, { x: cx, y: pivotY });
  const weight = createBox(world, cx + 76, pivotY - 30, 46, 46, 'stone');
  // A lip lashed to the arm's left end cups the ball through the swing.
  const lip = createBox(world, cx - 110, pivotY - 15, 10, 18, 'wood');
  rope(world, arm, { x: -104, y: 0 }, lip, { x: 5, y: 9 });
  rope(world, arm, { x: -116, y: 0 }, lip, { x: -5, y: 9 });
  const shotBall = createBall(world, cx - 94, pivotY - 21, 14, 'rubber');
  return { base, arm, weight, shotBall, lip };
}

export function rainParts(world, w, count) {
  const kinds = ['wood', 'stone', 'rubber', 'glass', 'steel'];
  for (let i = 0; i < count; i++) {
    const x = 80 + Math.random() * (w - 160);
    const y = -40 - i * 46;
    const pick = i % 4;
    if (pick === 0) createBox(world, x, y, 34, 34, kinds[i % kinds.length]);
    else if (pick === 1) createBall(world, x, y, 15, kinds[i % kinds.length]);
    else if (pick === 2) createPolygon(world, x, y, 5, 22, kinds[i % kinds.length]);
    else createPlank(world, x, y, 74, Math.random() * 0.8 - 0.4, kinds[i % kinds.length]);
  }
}
