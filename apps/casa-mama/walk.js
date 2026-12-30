// Pure walking/collision logic in the model's own axes: x = garden side, y = lane side, z = up. Metres.
export const RADIUS = .21, STEP_UP = .34, HEIGHT = 1.62;
const BOUNDS = [-71, -28, 25, 26]; // x0, y0, x1, y1

const touches = (b, x, y, r) => {
  const dx = x - Math.max(b[0], Math.min(x, b[3])), dy = y - Math.max(b[1], Math.min(y, b[4]));
  return dx * dx + dy * dy < r * r;
};

export function blocked(boxes, x, y, z) {
  if (x < BOUNDS[0] || y < BOUNDS[1] || x > BOUNDS[2] || y > BOUNDS[3]) return true;
  return boxes.some((b) => b[5] > z + STEP_UP && b[2] < z + HEIGHT && touches(b, x, y, RADIUS));
}

export function floorAt(boxes, x, y, z) {
  let top = 0;
  for (const b of boxes) if (b[5] <= z + STEP_UP && b[5] > top && touches(b, x, y, .06)) top = b[5];
  return top;
}

// Moves in short sub-steps, sliding along whatever is hit.
export function move(boxes, p, dx, dy) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / .06));
  for (let i = 0; i < n; i++) {
    if (!blocked(boxes, p.x + dx / n, p.y, p.z)) p.x += dx / n;
    if (!blocked(boxes, p.x, p.y + dy / n, p.z)) p.y += dy / n;
    p.z = floorAt(boxes, p.x, p.y, p.z);
  }
  return p;
}

// x, y, z, then the point to look towards.
export const PLACES = {
  gate: { label: 'Entrance gate', at: [-56, 18.2, 0], look: [-40, 18] },
  front: { label: 'Front of the house', at: [-1.2, 18.5, 0], look: [-1.2, 8] },
  garden: { label: 'Garden', at: [1.75, 8.6, 0], look: [2, 0] },
  patio: { label: 'Patio', at: [1.6, -.7, 0], look: [2, -5] },
  living: { label: 'Living room', at: [-1.45, 4.3, 0], look: [-4.6, 7] },
  dining: { label: 'Dining room', at: [-3.6, 4.4, 0], look: [-2.6, 0] },
  kitchen: { label: 'Kitchen', at: [-1.45, -.7, 0], look: [-2.8, -4.6] },
  upstairs: { label: 'Upstairs', at: [-4.4, 5.35, 2.62], look: [-1.2, 6.8] }
};
