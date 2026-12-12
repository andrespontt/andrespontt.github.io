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
const cylinderGeometry = new THREE.CylinderGeometry(1, 1, 1, 20);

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
      ctx.fillStyle = 'rgba(' + shade + ',' + (random() * .08) + ')';
      ctx.fillRect(random() * width, random() * height, 1 + random() * 7, 1 + random() * 2);
    }
    for (let i = 0; i < 90; i++) {
      const x = random() * width, y = random() * height;
      const spread = 9 + random() * 51;
      const patina = ctx.createRadialGradient(x,y,0,x,y,spread);
      patina.addColorStop(0,'rgba(61,46,33,.078)');
      patina.addColorStop(1,'rgba(61,46,33,0)');
      ctx.fillStyle = patina;
      ctx.fillRect(x-spread,y-spread,spread*2,spread*2);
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
  needle.userData.moving = true;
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
  scene.fog = new THREE.FogExp2(0x222824, .030);
  const shellPaint = surface(12, 17, '#888e82');
  const floorPaint = surface(2, 17, '#494c45', true);
  const platePaint = surface(2, 2, '#889185');
  const shell = mesh(scene, new THREE.CylinderGeometry(2.72, 2.72, 32.5, 56, 1, true), shellPaint, 0, .12, -2.65);
  shell.rotation.x = Math.PI / 2;
  box(scene, floorPaint, 0, -1.28, -2.65, 4.69, .12, 32.5);
  box(scene, iron, -1.26, -1.2, -1.2, .049, .045, 16.1);
  box(scene, iron, 1.26, -1.2, -1.2, .049, .045, 16.1);

  for (const z of [-18.65, -16.75, -14.65, -12.55, -10.45, -8.36, -6.26, -4.16, -2.06, .04, 2.14, 4.24, 6.34, 8.44, 10.54, 12.64]) {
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
  // Periscope well, geared column, and eyepiece.
  const scope = new THREE.Group();
  scope.position.set(.84, 0, -1.25);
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

  const obstacles = [];
  const addObstacle = (x, z, width, length) => obstacles.push({
    left: x - width / 2, right: x + width / 2, forward: z - length / 2, aft: z + length / 2
  });
  const fixedBox = (material, x, y, z, width, height, length) => {
    addObstacle(x, z, width, length);
    return box(scene, material, x, y, z, width, height, length);
  };
  addObstacle(.84, -.98, 1.12, 1.65);
  addObstacle(-1.60, -.12, 1.30, 1.98);
  addObstacle(-1.55, -2.44, 1.42, .93);
  addObstacle(1.83, -3.32, 1.07, 1.34);
  addObstacle(2.0, -.04, 1.12, 2.10);
  addObstacle(-2.19, 2.42, .32, 3.15);
  addObstacle(2.20, 2.91, .46, .46);

  // Woodwork, enamel, glass and linen give the living spaces a different finish.
  const grain = art(512, 512, (ctx, w, h) => {
    const random = seeded(9411);
    const pixels = ctx.createImageData(w,h);
    const boards = Array.from({length: 4}, () => ({
      center: 22 + random()*83, height: random()*h, tone: random()*9, phase: random()*7
    }));
    for (let y=0; y<h; y++) {
      for (let x=0; x<w; x++) {
        const plankX = x % 128;
        const board = boards[Math.floor(x/128)];
        const bend = Math.sin(y*.011 + board.phase)*2.7;
        const radius = Math.hypot(plankX-board.center+bend, (y-board.height)*.16);
        const rings = Math.sin(radius*.97 + .54*Math.sin(radius*.30));
        const pores = Math.sin(plankX*2.48 + bend*.9 + rings*.85);
        const seam = plankX === 0 ? -26 : plankX === 1 ? 8 : 0;
        const value = board.tone + rings*4.2 + pores*2.6 + random()*4 + seam;
        const i = (y*w+x)*4;
        pixels.data[i] = 108+value;
        pixels.data[i+1] = 77+value*.85;
        pixels.data[i+2] = 55+value*.67;
        pixels.data[i+3] = 255;
      }
    }
    ctx.putImageData(pixels,0,0);
  });
  const wood = new THREE.MeshStandardMaterial({map: grain, roughness: .74});
  const olive = new THREE.MeshStandardMaterial({color: 0x485951, metalness: .18, roughness: .66});
  const linen = new THREE.MeshStandardMaterial({color: 0xc3bc9e, roughness: 1});
  const fabric = new THREE.MeshStandardMaterial({color: 0x58634f, roughness: 1, side: THREE.DoubleSide});
  const navy = new THREE.MeshStandardMaterial({color: 0x283e46, roughness: .92});
  const burgundy = new THREE.MeshStandardMaterial({color: 0x713b30, roughness: .8});
  const glass = new THREE.MeshStandardMaterial({color: 0x859899, roughness: .19, metalness: .45});
  const steel = new THREE.MeshStandardMaterial({color: 0x7e837a, roughness: .45, metalness: .53});
  const chartMaterial = new THREE.MeshStandardMaterial({map: chartPaper(), roughness: .97});
  const fixtures = [];
  function lightAt(x, y, z, color, power, range) {
    fixtures.push({x, y, z, color, power, range});
  }
  function cageLight(x, y, z, color, power, range) {
    cylinder(scene, iron, x, y+.07, z, .17, .09);
    const globe = mesh(scene, new THREE.SphereGeometry(.118, 16, 10), lamp, x, y-.02, z);
    globe.scale.y = 1.25;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      cylinder(scene, dark, x+.13*Math.cos(a), y-.022, z+.13*Math.sin(a), .010, .20);
    }
    cylinder(scene, bronze, x, y-.128, z, .134, .019);
    lightAt(x, y-.20, z, color, power, range);
  }

  // Hatchway shape includes an actual opening. The lid is dogged back against the bulkhead.
  function openHatch(z, foreTitle, aftTitle) {
    const panel = new THREE.Shape();
    panel.absarc(0,.12,2.68,0,Math.PI*2,false);
    const opening = new THREE.Path();
    opening.absellipse(0,-.07,.95,1.25,0,Math.PI*2,true,0);
    panel.holes.push(opening);
    mesh(scene, new THREE.ExtrudeGeometry(panel,{depth:.14,bevelEnabled:false,curveSegments:44}),
      platePaint, 0, 0, z-.07);
    for (const side of [-1,1]) {
      const rim = torus(scene, iron, 0,-.07,z+side*.085,1,.074);
      rim.scale.set(.99,1.28,1);
      for (let i=0; i<22; i++) {
        const angle = i/22*Math.PI*2;
        cylinder(scene, bronze, 1.015*Math.cos(angle), -.07+1.33*Math.sin(angle),
          z+side*.126,.033,.04,'z');
      }
      const plaque = label(scene,0,1.52,z+side*.09,side>0?foreTitle:aftTitle,1.72,.22);
      if (side<0) plaque.rotation.y = Math.PI;
      addObstacle(side*1.70,z,1.84,.19);
    }
    const lid = new THREE.Group();
    lid.position.set(1.32,-.07,z+.77);
    lid.rotation.y = 1.06;
    scene.add(lid);
    const slab = cylinder(lid, iron,0,0,0,.88,.10,'z');
    slab.scale.z *= 1.33;
    const gasket = torus(lid,dark,0,0,.067,.81,.038);
    gasket.scale.y=1.36;
    wheel(lid,0,0,.19,.28,bronze);
    addObstacle(1.33,z+.77,.95,1.50);
  }
  openHatch(-5.65,'CAPTAIN  /  FORWARD','CONTROL ROOM');
  openHatch(5.48,'CONTROL ROOM','DIESEL ROOM');
  cylinder(scene, platePaint, 0,.12,-18.70,2.69,.16,'z');
  cylinder(scene, platePaint, 0,.12,13.32,2.69,.16,'z');
  label(scene,0,1.26,-18.60,'FORWARD BERTHING',1.49,.20);

  // Upper trunks, ladder and flanged pipe banks keep the control room densely fitted.
  cylinder(scene,olive,-1.31,2.15,-2.56,.145,29.4,'z');
  cylinder(scene,iron,1.12,2.39,-2.56,.13,29.4,'z');
  for (let z = -17.0; z <= 12.1; z += 2.07) {
    cylinder(scene,steel,-1.31,2.15,z,.17,.055,'z');
    cylinder(scene,olive,1.12,2.39,z,.165,.075,'z');
  }
  for (const x of [.80,1.28]) cylinder(scene,iron,x,.67,1.12,.043,3.42);
  for (let i=0; i<10; i++) cylinder(scene,bronze,1.04,-.83+i*.30,1.12,.032,.51,'x');
  addObstacle(1.04,1.12,.64,.19);
  cylinder(scene,dark,1.05,2.34,1.12,.51,.18);
  cylinder(scene,olive,1.05,2.23,1.12,.42,.035);
  for (let i=0; i<5; i++) {
    const x= -1.73+i*.165;
    pipe(scene, i%2?steel:copper,.043,[[x,-.98,-4.07],[x,.6,-4.07],[x,.96,-4.16],[x,1.0,-4.90]]);
    cylinder(scene,bronze,x,-.14,-4.07,.082,.12);
  }
  for (const z of [-3.28,-.35,3.55]) cageLight(-.20,2.46,z,0xffddaa,19,8);
  for (const z of [-15.25,-11.56,-7.16,8.48,11.42]) cageLight(.23,2.26,z,0xe1dfbd,17,8);
  lightAt(-1.53,.24,-.65,0xffd6a0,3.4,3.2);
  scene.remove(tableLight);

  // Commander's curtained cabin is off the port side, opposite the radio equipment.
  const cabinSide = -.60;
  fixedBox(wood,-1.43,.06,-6.44,1.66,2.58,.10);
  fixedBox(wood,-1.43,.06,-10.97,1.66,2.58,.10);
  fixedBox(wood,cabinSide,.03,-6.91,.09,2.49,.96);
  fixedBox(wood,cabinSide,.03,-10.11,.09,2.49,1.69);
  fixedBox(wood,-2.27,.01,-8.70,.09,2.47,4.54);
  box(scene, wood,-1.43,1.36,-8.70,1.72,.10,4.55);
  box(scene, wood,-1.42,-1.218,-8.70,1.72,.02,4.54);
  box(scene, bronze,cabinSide,1.18,-8.32,.075,.06,1.89);
  box(scene, dark,cabinSide,1.32,-8.68,.12,.12,4.59);
  label(scene,-1.45,.69,-6.383,'CAPTAIN’S QUARTERS',1.41,.195);
  const doorPlate=label(scene,-.539,.57,-7.07,'KOMMANDANT',.72,.135);
  doorPlate.rotation.y = Math.PI / 2;
  cylinder(scene,bronze,cabinSide,1.09,-8.36,.022,1.93,'z');
  for (const hand of [-1,1]) {
    const drape = new THREE.PlaneGeometry(.37,2.22,24,12);
    const verts = drape.attributes.position;
    for (let i=0;i<verts.count;i++) {
      const u=verts.getX(i), v=verts.getY(i);
      const tie=Math.exp(-Math.pow((v-.04)/.32,2));
      verts.setXYZ(i,u*(1-.44*tie) + hand*.066*tie, v,
        Math.sin(u*96)*(.028 + .014*(1-tie))+.022*(1-v*v));
    }
    drape.computeVertexNormals();
    const curtain=mesh(scene,drape,fabric,cabinSide+.025,-.04,-8.32+hand*.76);
    curtain.rotation.y=Math.PI/2;
    for (let i=0;i<4;i++) {
      const eye=torus(scene,bronze,cabinSide,1.08,-8.32+hand*.76+(i-1.5)*.085,.045,.009);
      eye.rotation.y=Math.PI/2;
    }
  }
  // Mattress, pillow and folded wool blanket have rounded, compressed edges.
  const cushionGeometry=new THREE.SphereGeometry(1,24,14);
  const points=cushionGeometry.attributes.position;
  for(let i=0;i<points.count;i++) {
    const soften = value => Math.sign(value)*Math.pow(Math.abs(value),.34);
    points.setXYZ(i,soften(points.getX(i)),soften(points.getY(i)),soften(points.getZ(i)));
  }
  cushionGeometry.computeVertexNormals();
  function cushion(x,y,z,width,height,length,material) {
    const piece=mesh(scene,cushionGeometry,material,x,y,z);
    piece.scale.set(width/2,height/2,length/2);
    return piece;
  }
  function berth(x,y,z,blanket) {
    box(scene,wood,x,y-.13,z,.83,.16,2.17);
    cushion(x,y,z,.80,.18,2.13,linen);
    cushion(x,y+.103,z+.34,.82,.091,1.43,blanket);
    cushion(x,y+.105,z-.70,.70,.14,.51,linen).rotation.y=.07;
    box(scene,linen,x,y+.162,z-.235,.78,.026,.105);
  }
  berth(-1.79,-.44,-8.31,navy);
  fixedBox(wood,-1.80,-.90,-8.31,.82,.64,2.17);
  const cabinDesk=fixedBox(wood,-1.41,-.37,-10.41,1.57,.105,.76);
  box(scene,wood,-2.05,-.81,-10.40,.27,.81,.63);
  box(scene,wood,-.82,-.81,-10.40,.16,.81,.63);
  box(scene,wood,-1.44,-.51,-10.39,.97,.17,.62);
  box(scene,bronze,-1.44,-.50,-10.063,.16,.026,.035);
  for (const x of [-1.50,-1.38]) cylinder(scene,bronze,x,-.50,-10.077,.018,.042,'z');
  const deskChart=mesh(scene,new THREE.PlaneGeometry(.84,.58),chartMaterial,
    cabinDesk.position.x-.015,-.311,-10.39);
  deskChart.rotation.set(-Math.PI/2,0,.06);
  box(scene,burgundy,-.83,-.28,-10.43,.25,.06,.32).rotation.y=.13;
  const journal = label(scene,-.83,-.247,-10.43,'K.T.B.',.155,.055,{background:'#67382e',ink:'#ead399'});
  journal.rotation.set(-Math.PI/2,0,.13);
  cylinder(scene,bronze,-1.15,-.297,-10.29,.009,.17,'z').rotation.z=.28;
  cylinder(scene,ivory,-1.94,-.22,-10.39,.065,.15);
  torus(scene,ivory,-1.87,-.22,-10.39,.045,.012);
  box(scene,wood,-1.44,.53,-10.81,1.38,.06,.23);
  for (let i=0;i<8;i++) {
    const h=.19+(i%3)*.035;
    const cover = [navy,burgundy,olive,wood][i%4];
    box(scene,cover,-1.99+i*.092,.56+h/2,-10.77,.078,h,.18).rotation.z=i===7?-.13:0;
    box(scene,bronze,-1.99+i*.092,.63,-10.670,.058,.009,.008);
  }
  // Small engraved ship print above the berth.
  const printMaterial = new THREE.MeshStandardMaterial({map: art(384,224,(ctx,w,h)=>{
    ctx.fillStyle='#c8bea1';ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#839695';ctx.fillRect(15,14,w-30,h-28);
    ctx.fillStyle='#52696a';ctx.fillRect(15,116,w-30,h-130);
    ctx.strokeStyle='#3b5052';ctx.lineWidth=3;
    ctx.beginPath();ctx.moveTo(167,137);ctx.lineTo(245,137);ctx.lineTo(224,149);ctx.lineTo(179,149);ctx.closePath();ctx.fill();
    ctx.beginPath();ctx.moveTo(205,136);ctx.lineTo(205,54);ctx.stroke();
    ctx.fillStyle='#d9cfb3';ctx.beginPath();ctx.moveTo(199,65);ctx.lineTo(199,129);ctx.lineTo(161,129);ctx.closePath();ctx.fill();
    ctx.beginPath();ctx.moveTo(210,72);ctx.lineTo(210,127);ctx.lineTo(237,127);ctx.closePath();ctx.fill();
  }),roughness:.87});
  const frame=box(scene,wood,-2.21,.45,-8.40,.063,.45,.71);
  mesh(scene,new THREE.PlaneGeometry(.65,.39),printMaterial,frame.position.x+.034,.45,-8.40).rotation.y=Math.PI/2;
  const clockFace=art(192,192,(ctx,w,h)=>{
    ctx.fillStyle='#ddd4b4';ctx.fillRect(0,0,w,h);
    ctx.translate(w/2,h/2);ctx.strokeStyle='#30332d';ctx.fillStyle='#30332d';
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 17px Georgia';
    for(let n=0;n<60;n++){
      const angle=n*Math.PI/30;
      const sx=Math.sin(angle),sy=-Math.cos(angle);
      ctx.lineWidth=n%5===0?3:1;
      ctx.beginPath();ctx.moveTo(sx*87,sy*87);ctx.lineTo(sx*(n%5===0?79:84),sy*(n%5===0?79:84));ctx.stroke();
      if(n%5===0)ctx.fillText(String(n===0?12:n/5),sx*66,sy*66);
    }
    ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(-38,-15);ctx.lineTo(0,0);ctx.lineTo(34,-48);ctx.stroke();
  });
  cylinder(scene,bronze,-.90,.27,-10.88,.132,.061,'z');
  mesh(scene,new THREE.CircleGeometry(.116,40),new THREE.MeshStandardMaterial({map:clockFace,roughness:.7}),
    -.90,.27,-10.844);
  cylinder(scene,bronze,-1.31,.83,-10.82,.095,.08,'z');
  cylinder(scene,bronze,-1.31,.87,-10.75,.025,.19,'z');
  mesh(scene,new THREE.CylinderGeometry(.072,.142,.14,24),olive,-1.31,.83,-10.65);
  cylinder(scene,lamp,-1.31,.754,-10.65,.109,.012);
  lightAt(-1.32,.63,-10.47,0xffcf91,2.8,4.2);
  lightAt(-1.86,.59,-7.57,0xffc890,3.5,3.5);

  // Radio opposite the cabin, with two receiver dials, phones, keys and vented chassis.
  const radio = new THREE.Group();
  radio.position.set(1.86,0,-8.02);
  radio.rotation.y = -Math.PI/2;
  scene.add(radio);
  addObstacle(1.9,-8.21,1.03,3.2);
  box(radio,wood,0,-.49,.03,2.65,.13,1.04);
  for (const x of [-.78,.42]) {
    box(radio,iron,x,-.06,.0,1.05,.64,.58);
    box(radio,olive,x,-.04,.30,.97,.55,.03);
    box(radio,ivory,x,.065,.33,.47,.107,.025);
    for (let i=0;i<17;i++) box(radio,dark,x-.191+i*.024,.07,.348,.007,i%4?.034:.065,.01);
    for (const offset of [-.34,-.17,.17,.34]) cylinder(radio,dark,x+offset,-.17,.348,.043,.06,'z');
    for (let i=0;i<6;i++) box(radio,dark,x-.18+i*.072,.275,.00,.036,.012,.34);
  }
  label(radio,0,.52,.15,'FUNKRAUM',1.00,.17);
  for (const x of [-.15,.16]) cylinder(radio,bronze,x,-.62,.28,.022, .20,'z');
  box(radio,dark,.79,-.39,.39,.23,.06,.19);
  box(radio,bronze,.79,-.34,.40,.04,.037,.18);
  const phoneBand = torus(radio, dark,-1.19,.34,.24,.133,.016);
  phoneBand.scale.y=1.26;
  for (const x of [-1.30,-1.082]) cylinder(radio,rubber,x,.26,.24,.058,.074,'x');
  cageLight(1.50,1.33,-8.08,0xcddcdd,5.4,4.6);

  // Fore berthing racks flank a traversable center passage.
  for (const x of [-1.53,1.53]) {
    fixedBox(olive,x,-1.00,-15.21,1.02,.40,4.98);
    for (const z of [-13.94,-16.34]) {
      for (const y of [-.59,.33]) {
        berth(x,y,z,x>0?fabric:navy);
        const edge=x-Math.sign(x)*.422;
        cylinder(scene,steel,edge,y-.09,z,.027,2.16,'z');
        cylinder(scene,steel,edge,y+.17,z+.53,.019,.82,'z');
        for (const end of [-.92,.92]) cylinder(scene,iron,edge,y+.12,z+end,.021,.36);
      }
      for (const end of [-1.10,1.10]) cylinder(scene,iron,x+Math.sign(x)*.38,-.03,z+end,.034,2.44);
    }
    for (let i=0; i<5; i++) {
      box(scene,olive,x,.99,-12.99-i*.98,.78,.70,.92);
      box(scene,dark,x-Math.sign(x)*.40,.9,-12.99-i*.98,.028,.032,.18);
    }
  }
  box(scene,wood,0,-1.202,-15.09,1.78,.033,6.89);
  const wash=box(scene,olive,1.56,-.65,-11.38,.90,.88,1.0);
  addObstacle(wash.position.x,wash.position.z,1.07,1.13);
  const basin=cushion(1.57,-.165,-11.37,.80,.13,.78,ivory);
  cushion(1.57,basin.position.y+.064,-11.37,.61,.018,.53,steel);
  pipe(scene,bronze,.029,[[1.88,-.18,-11.37],[1.88,.18,-11.37],[1.69,.22,-11.37],[1.66,.13,-11.37]]);
  box(scene,wood,2.24,.49,-11.37,.07,.71,.72);
  box(scene,glass,2.193,.49,-11.37,.017,.63,.65);

  // Twin diesel banks form the aft passage. Exhaust flanges and cylinder heads repeat in pairs.
  for (const side of [-1,1]) {
    const x=side*1.46;
    fixedBox(iron,x,-.82,9.91,1.33,.74,5.65);
    box(scene,olive,x,-.42,9.91,1.13,.55,5.29);
    cylinder(scene,iron,x+side*.21,.41,9.91,.159,5.07,'z');
    for (let i=0;i<6;i++) {
      const z=7.81+i*.81;
      cylinder(scene,olive,x,-.06,z,.322,.47);
      cylinder(scene,steel,x,.19,z,.34,.095);
      cushion(x,.273,z,.59,.12,.53,olive);
      for (const s of [-1,1]) cylinder(scene,bronze,x+s*.213,.24,z,.038,.11);
      pipe(scene,copper,.030,[[x-side*.40,-.51,z],[x-side*.46,.15,z],[x-side*.22,.31,z],[x,.31,z]]);
      cylinder(scene,steel,x+side*.21,.41,z,.185,.086,'z');
    }
    cylinder(scene,steel,x-side*.50,.01,9.91,.032,5.12,'z');
    const engineTag=label(scene,x,.68,7.15,'DIESEL',.71,.15);
    engineTag.rotation.y=Math.PI;
  }
  const aftHatch=cylinder(scene,iron,0,-.02,13.16,.91,.15,'z');
  torus(scene,steel,0,-.02,aftHatch.position.z-.089,.88,.045);
  const aftWheel=wheel(scene,0,0,12.97,.28,bronze);
  aftWheel.rotation.y=Math.PI;

  const ambient = new THREE.HemisphereLight(0xc9d2c7,0x534c39,1.19);
  scene.add(ambient);
  const statusLamp = new THREE.PointLight(0xed663c,4.7,4.9,2);
  statusLamp.position.set(1.56,1.31,-5.28);
  scene.add(statusLamp);
  cylinder(scene,dark,1.56,1.31,-5.54,.151,.13,'z');
  cylinder(scene,redLamp,1.56,1.31,-5.454,.105,.076,'z');
  lightAt(.2,1.34,4.0,0xbeccc3,8,6.0);
  // Only nearby fixtures cast local light. Emissive glass stays visible down the corridor.
  const localLights = Array.from({length:5},()=>{
    const light=new THREE.PointLight(0xffffff,0,8,2);
    scene.add(light);
    return light;
  });
  let lastLightX=Infinity, lastLightZ=Infinity;
  function lightRoom(position) {
    if (Math.abs(position.x-lastLightX)+Math.abs(position.z-lastLightZ)<.12) return;
    lastLightX=position.x;
    lastLightZ=position.z;
    for (const fixture of fixtures) {
      fixture.distance = (position.x-fixture.x)**2 + (position.z-fixture.z)**2;
    }
    fixtures.sort((a,b)=>a.distance-b.distance);
    localLights.forEach((light,index)=>{
      const fixture=fixtures[index];
      light.position.set(fixture.x,fixture.y,fixture.z);
      light.color.setHex(fixture.color);
      light.intensity=fixture.power;
      light.distance=fixture.range;
    });
  }

  // The player moves a disc on the deck, sliding along bunks and hatch coamings.
  const spawn=Object.freeze({x:-.32,y:.45,z:3.65});
  const radius=.17;
  const clear=(x,z)=>{
    if (Math.abs(x)>2.10 || z < -18.38 || z > 12.68) return false;
    return obstacles.every(rect=>{
      const nearestX=THREE.MathUtils.clamp(x,rect.left,rect.right);
      const nearestZ=THREE.MathUtils.clamp(z,rect.forward,rect.aft);
      return (x-nearestX)**2+(z-nearestZ)**2 >= radius*radius;
    });
  };
  function move(position, dx, dz) {
    const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.10));
    dx/=steps; dz/=steps;
    for(let i=0;i<steps;i++){
      if(clear(position.x+dx,position.z)) position.x+=dx;
      if(clear(position.x,position.z+dz)) position.z+=dz;
    }
    lightRoom(position);
    return position;
  }
  function location(position) {
    if(position.z>5.48) return 'Diesel room';
    if(position.z>=-5.65) return 'Control room';
    if(position.z< -12.0) return 'Forward crew berths';
    if(position.x< cabinSide && position.z< -6.44 && position.z> -10.97) return 'Captain’s quarters';
    if(position.x> .91 && position.z< -6.7 && position.z> -9.84) return 'Radio room';
    return 'Officers’ passage';
  }

  // Batch identical fixed objects into instances within short hull sections.
  // Dynamic gauge needles are deliberately kept as scene nodes.
  scene.updateMatrixWorld(true);
  const batches = new Map();
  function gather(object) {
    if (object.userData.moving) return;
    if (object.isMesh && (object.geometry===boxGeometry || object.geometry===cylinderGeometry || object.geometry===cushionGeometry)) {
      const section=Math.floor(object.matrixWorld.elements[14]/5.8);
      const key=section+'|'+object.geometry.uuid+'|'+object.material.uuid;
      if(!batches.has(key)) batches.set(key,[]);
      batches.get(key).push(object);
    }
    object.children.forEach(gather);
  }
  gather(scene);
  for (const parts of batches.values()) {
    if(parts.length<3) continue;
    const batch=new THREE.InstancedMesh(parts[0].geometry,parts[0].material,parts.length);
    parts.forEach((part,i)=>{
      batch.setMatrixAt(i,part.matrixWorld);
      part.removeFromParent();
    });
    batch.computeBoundingSphere();
    scene.add(batch);
  }

  function update(state, time, position) {
    depthDial(state.depth);
    speedDial(state.speed);
    headingDial(state.heading);
    pressure(state.depth);
    statusLamp.intensity = state.depth > 95 ? 6 + Math.sin(time * 12) * 3 : 4.7;
    if (position) lightRoom(position);
  }
  lightRoom(spawn);
  return { scene, update, spawn, move, location };
}
