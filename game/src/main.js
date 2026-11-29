// main.js — boots Toppleworks: builds the yard, wires the toolbar, top bar
// and scene bar to the engine, runs the fixed-step loop, tracks the topple
// goal, and (for the maker's own screenshots) can stage a scene when the
// page is opened with ?shot=1..4.

import { World } from './engine.js';
import { Renderer } from './render.js';
import { Particles } from './particles.js';
import { SoundKit } from './audio.js';
import { Input } from './input.js';
import { MATERIALS, MATERIAL_ORDER } from './materials.js';
import * as F from './factory.js';

const canvas = document.getElementById('game');
const world = new World();
const renderer = new Renderer(canvas);
const particles = new Particles();
const sound = new SoundKit();

const state = {
  tool: 'drag',
  material: 'wood',
  size: 38,
  paused: false,
  gravityStrength: 1500,
  gravityDir: 'down',
  celebrated: false,
  selected: null,
};

const game = {
  tool: () => state.tool,
  material: () => state.material,
  size: () => state.size,
  particles,
  sound,
  renderer,
  selected: null,
  onChange: () => updateHud(),
};
const input = new Input(canvas, world, game);

let groundBody = null;
function groundY() {
  return canvas.height - 64;
}

function layoutGround() {
  if (groundBody) world.removeBody(groundBody);
  world.bounds = { w: canvas.width, h: canvas.height };
  groundBody = F.createGround(world, canvas.width, canvas.height);
}

function sizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(640, Math.floor(rect.width));
  const h = Math.max(420, Math.floor(rect.height));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    layoutGround();
  }
}

// ---- UI wiring --------------------------------------------------------------

const hintText = document.getElementById('hintText');
const HINTS = {
  drag: 'Drag any part to throw it. Double-click a bomb to set it off.',
  box: 'Click the yard to drop a box. Press R to rotate the next part.',
  ball: 'Click the yard to drop a ball. Rubber bounces, steel is heavy.',
  plank: 'Click the yard to lay a plank — bridges, ramps, seesaws.',
  poly: 'Click the yard to drop a pentagon. They roll in funny ways.',
  bomb: 'Click the yard to plant a bomb. Double-click it (or Blast) to boom.',
  rope: 'Rope: click a first part, then a second part — or click empty sky to hang it from a hook.',
  blast: 'Click anywhere to blast. Bombs caught in the boom chain-react.',
  erase: 'Click a part to remove it.',
};

function setTool(tool) {
  state.tool = tool;
  document.querySelectorAll('.tool').forEach((el) => el.classList.toggle('active', el.dataset.tool === tool));
  hintText.textContent = HINTS[tool] ?? '';
  input.ropeFirst = null;
  input.updateGhost();
}

document.querySelectorAll('.tool').forEach((el) => {
  el.addEventListener('click', () => { setTool(el.dataset.tool); sound.click(); });
});

const materialsEl = document.getElementById('materials');
for (const name of MATERIAL_ORDER) {
  const m = MATERIALS[name];
  const btn = document.createElement('button');
  btn.className = 'mat' + (name === state.material ? ' active' : '');
  btn.dataset.material = name;
  const sw = document.createElement('span');
  sw.className = 'swatch';
  sw.style.background = m.fill;
  btn.appendChild(sw);
  btn.appendChild(document.createTextNode(m.label));
  btn.addEventListener('click', () => {
    state.material = name;
    materialsEl.querySelectorAll('.mat').forEach((el) => el.classList.toggle('active', el.dataset.material === name));
    sound.click();
  });
  materialsEl.appendChild(btn);
}

const sizeRange = document.getElementById('sizeRange');
const sizeVal = document.getElementById('sizeVal');
sizeRange.addEventListener('input', () => {
  state.size = Number(sizeRange.value);
  sizeVal.textContent = sizeRange.value;
  input.updateGhost();
});

const GRAVITIES = {
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  zero: { x: 0, y: 0 },
};
function applyGravity() {
  const d = GRAVITIES[state.gravityDir];
  world.gravity = { x: d.x * state.gravityStrength, y: d.y * state.gravityStrength };
  for (const b of world.bodies) if (!b.isStatic) b.wake();
}
document.querySelectorAll('.grav').forEach((el) => {
  el.addEventListener('click', () => {
    state.gravityDir = el.dataset.grav;
    document.querySelectorAll('.grav').forEach((g) => g.classList.toggle('active', g === el));
    applyGravity();
    sound.click();
  });
});
document.getElementById('gravRange').addEventListener('input', (e) => {
  state.gravityStrength = Number(e.target.value);
  applyGravity();
});

const pauseBtn = document.getElementById('pauseBtn');
function setPaused(p) {
  state.paused = p;
  pauseBtn.textContent = p ? '▶ Play' : '⏸ Pause';
}
pauseBtn.addEventListener('click', () => { setPaused(!state.paused); sound.click(); });
document.getElementById('stepBtn').addEventListener('click', () => {
  if (state.paused) stepOnce();
  sound.click();
});
document.getElementById('clearBtn').addEventListener('click', () => {
  world.clearDynamics();
  state.celebrated = false;
  document.getElementById('goalBanner').classList.add('hidden');
  document.getElementById('goalMsg').classList.remove('won');
  updateHud();
  sound.click();
});

// ---- scenes -------------------------------------------------------------------

function clearForScene() {
  world.clearDynamics();
  state.celebrated = false;
  document.getElementById('goalBanner').classList.add('hidden');
  document.getElementById('goalMsg').classList.remove('won');
}

let carWheels = [];
const SCENES = {
  castle() {
    F.buildCastle(world, canvas.width * 0.5, groundY());
  },
  pyramid() {
    F.buildPyramid(world, canvas.width * 0.5, groundY());
  },
  bridge() {
    F.buildBridge(world, canvas.width * 0.5, groundY(), canvas.width);
  },
  dominoes() {
    F.buildDominoes(world, canvas.width * 0.3, groundY());
  },
  car() {
    F.buildRamp(world, canvas.width * 0.24, groundY());
    const car = F.buildCar(world, canvas.width * 0.24, groundY() - 96);
    carWheels = car.wheels;
  },
  catapult() {
    F.buildCatapult(world, canvas.width * 0.5, groundY());
    F.buildPyramid(world, canvas.width * 0.8, groundY());
  },
  rain() {
    F.rainParts(world, canvas.width, 16);
  },
};
document.querySelectorAll('.scene').forEach((el) => {
  el.addEventListener('click', () => {
    clearForScene();
    SCENES[el.dataset.scene]();
    updateHud();
    sound.pop();
  });
});

// ---- keyboard -----------------------------------------------------------------

const heldKeys = new Set();
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  heldKeys.add(e.code);
  if (e.code === 'Space') {
    e.preventDefault();
    setPaused(!state.paused);
  } else if (e.code === 'KeyR') {
    input.ghostAngle += Math.PI / 12;
    input.updateGhost();
  } else if (e.code === 'KeyC') {
    document.getElementById('clearBtn').click();
  }
  const toolKeys = { Digit1: 'drag', Digit2: 'box', Digit3: 'ball', Digit4: 'plank', Digit5: 'poly', Digit6: 'bomb', Digit7: 'rope', Digit8: 'blast', Digit9: 'erase' };
  if (toolKeys[e.code]) setTool(toolKeys[e.code]);
});
window.addEventListener('keyup', (e) => heldKeys.delete(e.code));

function driveCar() {
  let speed = null;
  if (heldKeys.has('KeyD')) speed = 10;
  else if (heldKeys.has('KeyA')) speed = -10;
  for (const w of carWheels) {
    if (world.bodies.includes(w)) w.motorSpeed = speed;
  }
}

// ---- HUD / goal -----------------------------------------------------------------

const partsVal = document.getElementById('partsVal');
const toppledVal = document.getElementById('toppledVal');
const goalMsg = document.getElementById('goalMsg');
const GOAL = 25;

function updateHud() {
  let parts = 0;
  let toppled = 0;
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    parts++;
    if (b.toppled) toppled++;
  }
  partsVal.textContent = String(parts);
  toppledVal.textContent = String(toppled);
  if (toppled >= GOAL && !state.celebrated) {
    state.celebrated = true;
    goalMsg.textContent = 'Goal smashed — Yard Master!';
    goalMsg.classList.add('won');
    const banner = document.getElementById('goalBanner');
    banner.classList.remove('hidden');
    setTimeout(() => banner.classList.add('hidden'), 3400);
    particles.confettiPop(canvas.width / 2, canvas.height / 3);
    sound.fanfare();
  } else if (toppled < GOAL) {
    goalMsg.textContent = `Goal: topple ${GOAL} parts!`;
  }
}

// ---- impacts: dust + thuds -------------------------------------------------------

world.onImpact = (impact, x, y) => {
  if (impact > 200) particles.dust(x, y, impact);
  sound.thud(impact);
};

// ---- the loop ----------------------------------------------------------------------

const STEP = 1 / 60;
let accumulator = 0;
let lastTime = performance.now();
let hudTimer = 0;

function stepOnce() {
  input.updateDrag(STEP);
  driveCar();
  world.step(STEP / 2);
  world.step(STEP / 2);
  particles.step(STEP);
}

function frame(now) {
  requestAnimationFrame(frame);
  let elapsed = (now - lastTime) / 1000;
  lastTime = now;
  if (elapsed > 0.1) elapsed = 0.1;
  sizeCanvas();
  if (staging) {
    runStaging();
  } else if (!state.paused) {
    accumulator += elapsed;
    while (accumulator >= STEP) {
      stepOnce();
      accumulator -= STEP;
    }
  }
  hudTimer += elapsed;
  if (hudTimer > 0.25) {
    hudTimer = 0;
    updateHud();
  }
  renderer.draw(world, particles, {
    ghost: input.ghost,
    dragLine: input.dragLine(),
    selected: game.selected && world.bodies.includes(game.selected) ? game.selected : null,
  });
}

// ---- screenshot staging (used by the maker to take the entry's screenshots) -------

let staging = null;
function setupStaging() {
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (!shot) return;
  sizeCanvas();
  const W = canvas.width;
  const gy = groundY();
  const plan = { frame: 0, actions: new Map(), freezeAt: Infinity, freezeWhen: null };
  const at = (f, fn) => plan.actions.set(f, fn);

  if (shot === '1') {
    F.buildCastle(world, W * 0.46, gy);
    F.buildPyramid(world, W * 0.83, gy);
    at(8, () => {
      F.createBall(world, W * 0.3, 60, 16, 'rubber');
      F.createBall(world, W * 0.44, 30, 14, 'steel');
      F.createBox(world, W * 0.58, 44, 34, 34, 'glass');
    });
    plan.freezeAt = 46;
  } else if (shot === '2') {
    F.buildCastle(world, W * 0.62, gy);
    // A wrecking ball on a rope, swung at the castle.
    const anchor = { x: W * 0.387, y: 240 };
    const ball = F.createBall(world, anchor.x - 245, anchor.y + 175, 26, 'steel');
    world.addJoint({ a: ball, b: null, localA: { x: 0, y: 0 }, worldB: anchor, length: 300, kind: 'rope' });
    ball.vx = 400;
    F.createBox(world, W * 0.88, gy - 17, 34, 34, 'wood');
    F.createBox(world, W * 0.88, gy - 51, 34, 34, 'stone');
    plan.freezeAt = 50;
  } else if (shot === '3') {
    // A car drives off a cliff, sails over a pit, toward dominoes below.
    if (groundBody) world.removeBody(groundBody);
    const slabL = F.createWall(world, W * 0.19, gy + 32, W * 0.38, 64);
    const slabR = F.createWall(world, W * 0.81, gy + 58, W * 0.38, 64);
    groundBody = slabL;
    world.__extraStatic = slabR;
    const car = F.buildCar(world, W * 0.1, gy - 42);
    carWheels = car.wheels;
    for (const w of carWheels) w.motorSpeed = 8;
    F.buildDominoes(world, W * 0.72, gy + 26, 7);
    plan.freezeWhen = () => {
      const c = car.chassis;
      return c.x > W * 0.355 && c.y < gy - 10; // front wheel at the cliff lip
    };
    plan.freezeAt = 400; // safety net
  } else if (shot === '4') {
    F.buildBridge(world, W * 0.5, gy, W);
    F.createBox(world, W * 0.5 - 60, gy - 152, 36, 36, 'stone');
    const bomb = F.createBomb(world, W * 0.5 - 168, gy - 110, 17);
    at(30, () => input.detonate(bomb, 185, 700));
    plan.freezeAt = 46;
  }
  staging = plan;
  window.__probe = () => ({
    bodies: world.bodies.length,
    toppled: world.bodies.filter((b) => b.toppled).length,
    frame: staging ? staging.frame : -1,
  });
}

function runStaging() {
  const plan = staging;
  plan.frame++;
  const fn = plan.actions.get(plan.frame);
  if (fn) fn();
  stepOnce();
  const frozen = plan.frame >= plan.freezeAt || (plan.freezeWhen && plan.freezeWhen());
  if (frozen) {
    staging = null;
    updateHud();
    window.__shotReady = true;
  }
}

// ---- boot ----------------------------------------------------------------------------

window.__probe = () => ({
  bodies: world.bodies.length,
  dynY: Math.round(world.bodies.filter((b) => !b.isStatic).reduce((s, b) => s + b.y, 0)),
  toppled: world.bodies.filter((b) => b.toppled).length,
});

sizeCanvas();
applyGravity();
if (!new URLSearchParams(location.search).get('shot')) {
  SCENES.castle();
  F.createBall(world, canvas.width * 0.22, 90, 16, 'rubber');
  F.createBall(world, canvas.width * 0.78, 60, 14, 'steel');
}
updateHud();
setupStaging();
requestAnimationFrame(frame);
