import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutStep, savePositions, loadPositions, saveView, loadView, clamp } from '../src/graph.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
  };
}

test('layoutStep pushes coincident nodes apart', () => {
  const positions = new Map([
    ['a', { x: 100, y: 100, vx: 0, vy: 0 }],
    ['b', { x: 100, y: 100, vx: 0, vy: 0 }],
  ]);
  for (let i = 0; i < 60; i += 1) {
    layoutStep(positions, [{ from: 'a', to: 'b' }], { width: 400, height: 300, view: { x: 0, y: 0, k: 1 } });
  }
  const a = positions.get('a');
  const b = positions.get('b');
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 20, 'nodes separated');
});

test('layoutStep keeps connected nodes near the spring length', () => {
  const positions = new Map([
    ['a', { x: 40, y: 150, vx: 0, vy: 0 }],
    ['b', { x: 360, y: 150, vx: 0, vy: 0 }],
  ]);
  for (let i = 0; i < 400; i += 1) {
    layoutStep(positions, [{ from: 'a', to: 'b' }], { width: 400, height: 300, view: { x: 0, y: 0, k: 1 } });
  }
  const distance = Math.hypot(positions.get('a').x - positions.get('b').x, positions.get('a').y - positions.get('b').y);
  assert.ok(distance > 60 && distance < 240, 'spring distance settles, got ' + distance.toFixed(1));
});

test('positions persist normalized and reload', () => {
  const storage = memoryStorage();
  const positions = new Map([['a', { x: 200, y: 150, vx: 0, vy: 0 }]]);
  savePositions(storage, positions, 400, 300);
  const loaded = loadPositions(storage);
  assert.deepEqual(loaded.a, { x: 0.5, y: 0.5 });
});

test('view persistence clamps zoom', () => {
  const storage = memoryStorage();
  saveView(storage, { x: 10, y: -4, k: 9 });
  const view = loadView(storage);
  assert.equal(view.k, 3);
  assert.equal(view.x, 10);
  assert.equal(loadView(memoryStorage()).k, 1);
});

test('clamp', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
});
