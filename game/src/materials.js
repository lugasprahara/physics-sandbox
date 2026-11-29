// materials.js — the stuff Toppleworks parts are made of.
// Each material fixes density (so mass follows from size), grip, bounciness
// and the colours / drawing style the renderer uses for it.

export const MATERIALS = {
  wood: {
    label: 'Wood',
    density: 0.9,
    friction: 0.62,
    restitution: 0.08,
    fill: '#b07a3f',
    edge: '#7c5225',
    detail: '#8a5c2b',
  },
  stone: {
    label: 'Stone',
    density: 2.2,
    friction: 0.85,
    restitution: 0.04,
    fill: '#9aa0a3',
    edge: '#62676b',
    detail: '#7d8387',
  },
  steel: {
    label: 'Steel',
    density: 3.4,
    friction: 0.38,
    restitution: 0.18,
    fill: '#7f9bb3',
    edge: '#4d6579',
    detail: '#a9c2d4',
  },
  rubber: {
    label: 'Rubber',
    density: 0.7,
    friction: 0.95,
    restitution: 0.82,
    fill: '#e2543e',
    edge: '#a93322',
    detail: '#f0836c',
  },
  glass: {
    label: 'Glass',
    density: 1.1,
    friction: 0.22,
    restitution: 0.24,
    fill: 'rgba(168, 216, 234, 0.55)',
    edge: '#5d93a8',
    detail: 'rgba(255, 255, 255, 0.75)',
  },
  ice: {
    label: 'Ice',
    density: 0.8,
    friction: 0.05,
    restitution: 0.12,
    fill: '#cfe9f7',
    edge: '#84aec6',
    detail: '#ffffff',
  },
  bomb: {
    label: 'Bomb',
    density: 1.6,
    friction: 0.5,
    restitution: 0.3,
    fill: '#2e2a33',
    edge: '#141118',
    detail: '#ffb03a',
  },
};

export const MATERIAL_ORDER = ['wood', 'stone', 'steel', 'rubber', 'glass', 'ice'];

export function materialOf(name) {
  return MATERIALS[name] ?? MATERIALS.wood;
}
