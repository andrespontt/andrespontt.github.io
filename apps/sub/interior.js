import * as THREE from 'three';

const bronze = new THREE.MeshStandardMaterial({ color: 0x997147, metalness: .38, roughness: .46 });
const iron = new THREE.MeshStandardMaterial({ color: 0x38423b, metalness: .33, roughness: .67 });
const dark = new THREE.MeshStandardMaterial({ color: 0x181e1a, metalness: .35, roughness: .66 });
const ivory = new THREE.MeshStandardMaterial({ color: 0xc2b995, metalness: .12, roughness: .74 });
const red = new THREE.MeshStandardMaterial({ color: 0x80352a, metalness: .26, roughness: .59 });
const copper = new THREE.MeshStandardMaterial({ color: 0x896248, metalness: .48, roughness: .43 });
const rubber = new THREE.MeshStandardMaterial({ color: 0x181914, roughness: .98 });
const lamp = new THREE.MeshBasicMaterial({ color: 0xffdc98 });
const redLamp = new THREE.MeshBasicMaterial({ color: 0xff713d });
const boxGeometry = new THREE.BoxGeometry();
const cylinderGeometry = new THREE.CylinderGeometry(1, 1, 1, 28);

function mesh(parent, geometry, material, x, y, z) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

function box(parent, material, x, y, z, width, height, length) {
  const object = mesh(parent, boxGeometry, material, x, y, z);
  object.scale.set(width, height, length);
  return object;
}

function cylinder(parent, material, x, y, z, radius, height, axis = 'y') {
  const object = mesh(parent, cylinderGeometry, material, x, y, z);
  object.scale.set(radius, height, radius);
  if (axis === 'z') object.rotation.x = Math.PI / 2;
  if (axis === 'x') object.rotation.z = Math.PI / 2;
  return object;
}

function torus(parent, material, x, y, z, radius, thickness) {
  return mesh(parent, new THREE.TorusGeometry(radius, thickness, 8, 52), material, x, y, z);
}

function pipe(parent, material, radius, points) {
  const path = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)), false, 'centripetal');
  return mesh(parent, new THREE.TubeGeometry(path, 30, radius, 8), material, 0, 0, 0);
}

function art(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function surface(xSize, zSize, base, floor = false) {
  const map = art(512, 512, (ctx, width, height) => {
    const random = seeded(floor ? 85 : 12);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 6600; i++) {
      const shade = random() > .5 ? '228,209,167' : '22,23,19';
      ctx.fillStyle = 'rgba(' + shade + ',' + (random() * .19) + ')';
      ctx.fillRect(random() * width, random() * height, 1 + random() * 19, 1 + random() * 5);
    }
    for (let i = 0; i < 150; i++) {
      ctx.fillStyle = 'rgba(79,47,31,.065)';
      ctx.beginPath();
      ctx.ellipse(random() * width, random() * height, 30 * random(), 85 * random(), .26, 0, Math.PI * 2);
      ctx.fill();
    }
    if (floor) {
      for (let y = 6; y < height; y += 17) {
        for (let x = 6; x < width; x += 17) {
          ctx.fillStyle = '#1c211a';
          ctx.fillRect(x + (y % 2) * 7, y, 7, 3);
          ctx.fillStyle = '#7d7864';
          ctx.fillRect(x + (y % 2) * 7 + 1, y, 4, 1);
        }
      }
    } else {
      ctx.fillStyle = '#353a2e';
      ctx.fillRect(0, 0, width, 3);
      ctx.fillRect(0, 0, 3, height);
      ctx.fillStyle = '#ddcdae66';
      ctx.fillRect(4, 4, width, 2);
      ctx.fillRect(4, 4, 2, height);
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(xSize, zSize);
  return new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: .85, metalness: .17 });
}

function label(parent, x, y, z, text, width, height, style = {}) {
  const map = art(512, 96, (ctx, w, h) => {
    ctx.fillStyle = style.background || '#252921';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#998663';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = style.ink || '#e8d5a5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 44px monospace';
    ctx.fillText(text, w / 2, h / 2 + 2, w - 35);
  });
  return mesh(parent, new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map, roughness: .9 }), x, y, z);
}

function dialFace(name, max) {
  return art(256, 256, (ctx) => {
    ctx.fillStyle = '#cfbd91';
    ctx.fillRect(0, 0, 256, 256);
    ctx.translate(128, 128);
    ctx.strokeStyle = '#23261e';
    ctx.fillStyle = '#23261e';
    ctx.lineWidth = 2;
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i <= 40; i++) {
      const angle = (i / 40 * 270 - 225) * Math.PI / 180;
      const [x, y] = [Math.cos(angle), Math.sin(angle)];
      ctx.beginPath();
      ctx.moveTo(x * 111, y * 111);
      ctx.lineTo(x * (i % 5 === 0 ? 94 : 103), y * (i % 5 === 0 ? 94 : 103));
      ctx.stroke();
      if (i % 10 === 0) ctx.fillText(Math.round(max * i / 40), x * 78, y * 78 + 5);
    }
    ctx.font = 'bold 15px monospace';
    ctx.fillText(name, 0, 46, 110);
    ctx.globalAlpha = .36;
    ctx.beginPath();
    ctx.arc(0, 0, 116, 0, Math.PI * 2);
    ctx.stroke();
  });
}

function gauge(parent, x, y, z, radius, name, max) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  parent.add(group);
  cylinder(group, dark, 0, 0, 0, radius * 1.18, .11, 'z');
  torus(group, bronze, 0, 0, .06, radius * 1.03, radius * .09);
  const map = dialFace(name, max);
  mesh(group, new THREE.CircleGeometry(radius, 40), new THREE.MeshStandardMaterial({
    map, roughness: .7, emissive: 0x655334, emissiveIntensity: .13
  }), 0, 0, .062);
  const needle = new THREE.Group();
  needle.position.z = .073;
  group.add(needle);
  box(needle, dark, radius * .29, 0, 0, radius * 1.07, radius * .047, .012);
  cylinder(group, bronze, 0, 0, .085, radius * .12, .025, 'z');
  return value => { needle.rotation.z = (225 - 270 * THREE.MathUtils.clamp(value / max, 0, 1)) * Math.PI / 180; };
}

function wheel(parent, x, y, z, radius, material = red) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  parent.add(group);
  torus(group, material, 0, 0, 0, radius, radius * .1);
  cylinder(group, bronze, 0, 0, 0, radius * .16, .10, 'z');
  for (let i = 0; i < 3; i++) {
    const spoke = box(group, material, 0, 0, 0, radius * 1.9, radius * .105, radius * .07);
    spoke.rotation.z = i * Math.PI / 3;
  }
  cylinder(group, bronze, radius * .71, radius * .71, .071, radius * .095, .16, 'z');
  return group;
}

function chartPaper() {
  return art(512, 384, (ctx, width, height) => {
    const random = seeded(7);
    ctx.fillStyle = '#bcad80';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#4c625668';
    for (let x = 16; x < width; x += 29) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    }
    for (let y = 12; y < height; y += 29) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }
    ctx.fillStyle = '#777952';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 8; x <= 350; x += 8) ctx.lineTo(x, (350 - x) * .51 + random() * 37);
    ctx.lineTo(356, 0);
    ctx.fill();
    ctx.strokeStyle = '#813b2c';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(90, 312); ctx.lineTo(231, 225); ctx.lineTo(403, 162); ctx.stroke();
    for (const [x, y] of [[90, 312], [231, 225], [403, 162]]) {
      ctx.beginPath(); ctx.arc(x, y, 8, 0, 2 * Math.PI); ctx.stroke();
    }
    ctx.fillStyle = '#334236';
    ctx.font = 'italic 20px serif';
    ctx.fillText('North Atlantic', 247, 331);
  });
}

export function buildInterior() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x151b17);
  scene.fog = new THREE.FogExp2(0x222319, .044);
  const shellPaint = surface(13, 4, '#9c9a7f');
  const floorPaint = surface(2, 5, '#554e3d', true);
  const platePaint = surface(1, 1, '#8b876d');
  const shell = mesh(scene, new THREE.CylinderGeometry(2.72, 2.72, 18, 56, 1, true), shellPaint, 0, .12, -1.8);
  shell.rotation.x = Math.PI / 2;
  box(scene, floorPaint, 0, -1.28, -1.45, 4.62, .12, 17.2);
  box(scene, iron, -1.26, -1.2, -1.2, .049, .045, 16.1);
  box(scene, iron, 1.26, -1.2, -1.2, .049, .045, 16.1);

  for (const z of [-9.4, -6.75, -4.85, -2.75, -.58, 1.62, 3.72, 5.8]) {
    torus(scene, iron, 0, .12, z, 2.64, .092);
    torus(scene, bronze, 0, .12, z + .055, 2.56, .014);
    for (let i = 0; i < 38; i++) {
      const angle = i * Math.PI / 19;
      const y = .12 + 2.615 * Math.sin(angle);
      if (y > -1.22) cylinder(scene, dark, 2.615 * Math.cos(angle), y, z + .087, .037, .019, 'z');
    }
  }

  for (const sign of [-1, 1]) {
    pipe(scene, copper, .073, [[sign * 2.18, 1.53, 6], [sign * 2.18, 1.53, -.8], [sign * 1.99, 1.53, -4], [sign * 1.94, 1.55, -5.6]]);
    pipe(scene, dark, .113, [[sign * 1.59, 2.15, 6], [sign * 1.59, 2.15, 1.2], [sign * 1.48, 2.15, -5.65]]);
    pipe(scene, ivory, .042, [[sign * 1.8, 1.94, 6], [sign * 1.8, 1.94, 1], [sign * 1.7, 1.94, -5.9]]);
    pipe(scene, red, .054, [[sign * 2.27, -.87, 6], [sign * 2.27, -.87, .5], [sign * 2.16, -.87, -5.7]]);
    for (const z of [4.6, 2.4, .1, -2.2, -4.2]) {
      cylinder(scene, bronze, sign * 2.18, 1.53, z, .106, .095, 'z');
      cylinder(scene, iron, sign * 1.59, 2.15, z, .144, .10, 'z');
      box(scene, dark, sign * 2.29, 1.51, z, .23, .14, .12);
    }
  }
  for (const z of [1.8, -2.65, -5.72, -8.05]) {
    box(scene, iron, -.44, 2.59, z, .78, .16, .27);
    box(scene, lamp, -.44, 2.49, z, .68, .06, .18);
    const light = new THREE.PointLight(0xffc68b, 23, 11, 2);
    light.position.set(-.44, 2.38, z);
    scene.add(light);
  }

  // Offset watertight door and its heavy flange dominate the forward bulkhead.
  cylinder(scene, platePaint, 0, .12, -5.8, 2.67, .14, 'z');
  cylinder(scene, dark, .38, -.08, -5.7, 1.135, .1, 'z');
  cylinder(scene, iron, .38, -.08, -5.61, 1.015, .13, 'z');
  torus(scene, iron, .38, -.08, -5.47, 1.11, .103);
  torus(scene, bronze, .38, -.08, -5.39, 1.05, .021);
  for (let i = 0; i < 24; i++) {
    const angle = i * Math.PI / 12;
    cylinder(scene, bronze, .38 + 1.115 * Math.cos(angle), -.08 + 1.115 * Math.sin(angle), -5.365, .04, .05, 'z');
  }
  for (const y of [-.64, .52]) {
    box(scene, dark, 1.08, y, -5.43, .72, .14, .16);
    cylinder(scene, bronze, 1.29, y, -5.28, .07, .17);
  }
  box(scene, dark, .22, -.08, -5.47, .96, .12, .15);
  const hatchWheel = wheel(scene, .29, -.02, -5.2, .34, bronze);
  label(scene, .38, 1.46, -5.69, 'CONTROL  /  FORWARD', 1.22, .20);
  label(scene, -.97, -.48, -5.69, 'VENT', .42, .12);
  cylinder(scene, red, -.94, .37, -5.63, .16, .53);
  cylinder(scene, bronze, -.94, .67, -5.6, .082, .10);
  const statusLamp = new THREE.PointLight(0xf65027, 9, 5.6, 2);
  statusLamp.position.set(.91, 1.97, -4.96);
  scene.add(statusLamp);
  cylinder(scene, dark, .91, 1.96, -5.53, .19, .23, 'z');
  cylinder(scene, redLamp, .91, 1.96, -5.395, .11, .1, 'z');
  for (let i = 0; i < 4; i++) box(scene, dark, .91, 1.88 + i * .052, -5.32, .19, .015, .025);

  // Periscope well, geared column, and eyepiece.
  const scope = new THREE.Group();
  scope.position.set(.55, 0, -1.25);
  scene.add(scope);
  cylinder(scope, dark, 0, -1.15, 0, .47, .16);
  cylinder(scope, iron, 0, -.91, 0, .31, .49);
  cylinder(scope, bronze, 0, -.61, 0, .32, .11);
  cylinder(scope, iron, 0, .39, 0, .17, 2.10);
  cylinder(scope, ivory, 0, 1.58, 0, .13, 1.66);
  cylinder(scope, iron, 0, 2.39, 0, .43, .22);
  cylinder(scope, dark, 0, 2.51, 0, .67, .11);
  for (const y of [-.5, .29, 1.35, 2.21]) cylinder(scope, bronze, 0, y, 0, .211, .093);
  box(scope, iron, 0, .55, .11, .56, .43, .43);
  cylinder(scope, dark, 0, .57, .42, .142, .34, 'z');
  cylinder(scope, rubber, 0, .57, .63, .192, .11, 'z');
  cylinder(scope, bronze, 0, .57, .692, .095, .012, 'z');
  cylinder(scope, dark, 0, .57, .702, .074, .012, 'z');
  for (const sign of [-1, 1]) {
    cylinder(scope, bronze, sign * .38, .41, .14, .041, .34, 'x');
    cylinder(scope, rubber, sign * .56, .41, .14, .065, .22, 'x');
  }
  wheel(scope, .01, -.31, .20, .19, bronze);
  label(scope, 0, .78, .34, 'SEHROHR', .34, .075);

  // Port chart table and forward trim gauges.
  const table = new THREE.Group();
  table.position.set(-1.59, 0, -.4);
  table.rotation.y = -.11;
  scene.add(table);
  box(table, iron, 0, -.7, .26, 1.03, .77, 1.37);
  box(table, copper, 0, -.30, .24, 1.13, .12, 1.68);
  const chart = mesh(table, new THREE.PlaneGeometry(.90, 1.28),
    new THREE.MeshStandardMaterial({ map: chartPaper(), roughness: .98 }), .03, -.236, .23);
  chart.rotation.x = -Math.PI / 2;
  chart.rotation.z = .10;
  cylinder(table, bronze, -.31, -.215, .25, .017, .61, 'z');
  cylinder(table, dark, -.36, -.15, -.31, .132, .10);
  pipe(table, copper, .029, [[-.36, -.15, -.31], [-.36, .38, -.31], [-.23, .59, -.29], [.04, .56, -.24]]);
  const shade = mesh(table, new THREE.CylinderGeometry(.115, .24, .17, 26), iron, .06, .49, -.23);
  shade.rotation.z = -.19;
  cylinder(table, lamp, .065, .404, -.23, .155, .02);
  const tableLight = new THREE.PointLight(0xffcb7f, 3.8, 2.4, 2);
  tableLight.position.set(-1.48, .3, -.65);
  scene.add(tableLight);
  for (const y of [-.5, -.76, -1.02]) {
    box(table, dark, .008, y, .95, .87, .194, .06);
    cylinder(table, bronze, .014, y + .012, 1, .022, .23, 'x');
  }

  const trim = new THREE.Group();
  trim.position.set(-1.59, .35, -2.63);
  trim.rotation.y = .28;
  scene.add(trim);
  box(trim, iron, 0, 0, 0, 1.34, 1.15, .35);
  box(trim, ivory, 0, .05, .181, 1.24, .96, .055);
  const depthDial = gauge(trim, -.34, .20, .23, .226, 'TIEFE', 160);
  const speedDial = gauge(trim, .28, .20, .233, .208, 'FAHRT', 20);
  for (let i = 0; i < 5; i++) {
    cylinder(trim, dark, -.44 + i * .22, -.19, .236, .055, .06, 'z');
    cylinder(trim, i === 1 ? redLamp : bronze, -.44 + i * .22, -.19, .277, .034, .04, 'z');
  }
  label(trim, 0, -.38, .236, 'TIEFENSTEUERUNG', 1.04, .14);
  wheel(trim, .28, -.8, .32, .31);
  wheel(trim, -.46, -.74, .32, .19, bronze);

  // Starboard manifold and the angled electrical panel in the foreground.
  const manifold = new THREE.Group();
  manifold.position.set(1.97, .05, -3.32);
  manifold.rotation.y = -.62;
  scene.add(manifold);
  box(manifold, iron, 0, .15, -.05, 1.16, 1.91, .21);
  label(manifold, 0, 1.16, .05, 'TAUCHZELLEN', 1.04, .17);
  const pressure = gauge(manifold, .05, .75, .13, .205, 'DRUCK', 160);
  for (const x of [-.34, .04, .42]) {
    pipe(manifold, copper, .062, [[x, -.89, .18], [x, -.25, .18], [x, .34, .18], [x - .21, .47, .18]]);
    cylinder(manifold, bronze, x, -.15, .18, .112, .22);
    cylinder(manifold, iron, x, -.14, .26, .105, .16, 'z');
    wheel(manifold, x, -.14, .405, .135, x === .04 ? bronze : red);
    cylinder(manifold, bronze, x, -.65, .18, .089, .10);
  }

  const rack = new THREE.Group();
  rack.position.set(2.12, -.05, -.04);
  rack.rotation.y = -1.17;
  scene.add(rack);
  box(rack, dark, 0, -.17, 0, 1.83, 1.59, .41);
  box(rack, iron, 0, .15, .226, 1.72, 1.15, .08);
  label(rack, 0, .79, .27, 'MASCHINENTELEGRAPH', 1.28, .18);
  const headingDial = gauge(rack, -.43, .33, .29, .23, 'KURS', 360);
  gauge(rack, .17, .33, .29, .19, 'VOLT', 120)(76);
  gauge(rack, .62, .39, .29, .095, 'A', 100)(49);
  for (let i = 0; i < 6; i++) {
    const x = -.63 + i * .25;
    box(rack, dark, x, -.19, .285, .12, .29, .047);
    const lever = box(rack, ivory, x, -.18, .34, .042, .18, .045);
    lever.rotation.x = i % 3 === 0 ? -.46 : .39;
  }
  for (const y of [-.55, -.77]) {
    box(rack, iron, 0, y, .236, 1.64, .19, .052);
    for (const x of [-.58, .53]) cylinder(rack, bronze, x, y, .278, .021, .23, 'x');
  }

  // Handrail, compressed air bottles and overhead wiring at the near end.
  for (const z of [.96, 2.27, 3.58]) cylinder(scene, iron, -2.19, -.48, z, .038, 1.46);
  cylinder(scene, bronze, -2.19, .24, 2.26, .052, 2.8, 'z');
  for (const sign of [-1, 1]) {
    cylinder(scene, sign < 0 ? red : iron, sign * 2.20, -.13, 2.91, .19, 1.28);
    const cap = mesh(scene, new THREE.SphereGeometry(.187, 18, 10), sign < 0 ? red : iron, sign * 2.20, .50, 2.91);
    cap.scale.y = .58;
    cylinder(scene, bronze, sign * 2.20, .67, 2.91, .061, .16);
  }
  pipe(scene, rubber, .031, [[2.08, 1.34, 3.7], [2.1, 1.28, 1.55], [1.94, 1.17, .56], [1.95, .79, .42]]);
  const ambient = new THREE.HemisphereLight(0xe6d4af, 0x4d4232, 1.5);
  scene.add(ambient);
  const fill = new THREE.PointLight(0xbac4b4, 12, 10, 2);
  fill.position.set(.2, 1.35, 4.0);
  scene.add(fill);

  function update(state, time) {
    depthDial(state.depth);
    speedDial(state.speed);
    headingDial(state.heading);
    pressure(state.depth);
    statusLamp.intensity = state.depth > 95 ? 11 + Math.sin(time * 12) * 6 : 8;
    hatchWheel.rotation.z = -.13;
  }

  return { scene, update };
}
