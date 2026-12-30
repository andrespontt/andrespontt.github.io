// node --test apps/casa-mama/walk.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLACES, blocked, floorAt, move } from './walk.js';
const { boxes } = JSON.parse(readFileSync(new URL('./layout.json', import.meta.url)));

function route(start, points) {
  const p = { x: start[0], y: start[1], z: floorAt(boxes, ...start) };
  for (const [x, y] of points) {
    for (let i = 0; i < 4000 && Math.hypot(x - p.x, y - p.y) > .05; i++) {
      const d = Math.hypot(x - p.x, y - p.y), s = Math.min(.04, d);
      move(boxes, p, (x - p.x) / d * s, (y - p.y) / d * s);
    }
    assert.ok(Math.hypot(x - p.x, y - p.y) < .06, `stuck at ${JSON.stringify(p)} heading for ${x},${y}`);
  }
  return p;
}
test('every starting place is free', () => {
  for (const [k, { at }] of Object.entries(PLACES)) assert.equal(blocked(boxes, at[0], at[1], floorAt(boxes, ...at)), false, k);
});
test('street, through the open gate, to the living room', () => route(PLACES.gate.at, [[-46, 18], [-1.2, 17], [-1.2, 13], [-1.2, 7.2], [-1.45, 4.3]]));
test('living room, kitchen, patio, garden, front yard', () => route(PLACES.living.at, [[-1.4, 1], [-1.45, -.9], [.3, -.9], [1.8, -.6], [1.8, 8.8], [.6, 8.8], [.5, 9.3], [-1.2, 10]]));
test('stairs lead to both bedrooms and the bathroom', () => {
  const top = route([-4.4, 4.7, 0], [[-5.4, 4.7], [-5.4, .8], [-4.4, .8]]);
  assert.ok(Math.abs(top.z - 2.62) < .05, `landed at ${top.z}`);
  route([top.x, top.y, top.z], [[-4.4, 1.4], [-3.3, 1.4]]);
  route([top.x, top.y, top.z], [[-4.4, 4], [-2.8, 4]]);
  route([top.x, top.y, top.z], [[-4.4, 5.5], [-3, 6.5]]);
});
test('walls and the picket fence are solid', () => {
  const p = { x: -1.45, y: 4.3, z: .02 }; move(boxes, p, 5, 0); assert.ok(p.x < -.15);
  const q = { x: 1.8, y: 4, z: .02 }; move(boxes, q, 4, 0); assert.ok(q.x < 2.7);
});
