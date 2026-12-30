import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PLACES, floorAt, move } from './walk.js?v=1';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const touch = matchMedia('(pointer: coarse)').matches;
const EYE = 1.6;
const V = (x, y, z) => new THREE.Vector3(x, z, -y); // model axes -> three.js axes

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.5 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
$('scene').append(renderer.domElement);
const canvas = renderer.domElement;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xb9cde0, 60, 260);
const camera = new THREE.PerspectiveCamera(68, 1, .05, 600);
camera.rotation.order = 'YXZ';

// ---- surfaces: the Blender materials are procedural, so their patterns are redrawn here in world space
const shared = { uIndoor: { value: .4 } };
const PATTERN = { // kind, colour 2, scale
  PinkBrick: [1, [.5, .2, .16]], RedBrick: [1, [.33, .08, .05]], BrownBrick: [1, [.14, .06, .04]],
  RoofTile: [2, [.2, .08, .05]], WoodFloor: [3, [.18, .08, .03]], TileFloor: [4, [.35, .33, .3]], Path: [5, [.2, .17, .14]],
  Pebble: [6, [.16, .14, .13], 16], Art: [7, [0, 0, 0], 7],
  OrangeStucco: [8, [.66, .19, .07], 30], RedWall: [8, [.18, .028, .022], 14], GreenRoof: [8, [.13, .23, .18], 3], Lawn: [8, [.03, .13, .015], 9],
  Soil: [8, [.05, .025, .015], 12], Asphalt: [8, [.09, .09, .095], 4], Concrete: [8, [.33, .31, .29], 2], Ground: [8, [.33, .28, .21], .5]
};
const GLSL = `
varying vec3 vW; uniform float uIndoor;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n=h21(p); return vec2(n,h21(p+n+7.1)); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
vec3 bricks(vec2 p,vec2 s,float m,float off,vec3 a,vec3 b){ vec2 q=p/s; float row=floor(q.y); q.x+=off*mod(row,2.); vec2 f=fract(q)*s; vec2 d=min(f,s-f); vec2 w=fwidth(p)+1e-5; float e=min(smoothstep(m*.5-w.x*.5,m*.5+w.x,d.x),smoothstep(m*.5-w.y*.5,m*.5+w.y,d.y)); float cover=clamp(1.-max(w.x,w.y)/min(s.x,s.y)*1.5,0.,1.); vec3 c=a*(.88+.16*h21(floor(q))); return mix(a*.92,mix(b,c,e),cover); }
vec3 cells(vec2 p,vec3 a,vec3 b,bool art){ vec2 i=floor(p),f=fract(p),id=vec2(0); float d1=9.,d2=9.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 o=g+h22(i+g)-f; float d=dot(o,o); if(d<d1){d2=d1;d1=d;id=i+g;}else if(d<d2)d2=d; } float h=h21(id+3.7); if(art) return mix(vec3(.02),vec3(h21(id),h21(id+1.3),h21(id+2.9)),smoothstep(.02,.06,d2-d1)); return mix(b,a,h)*mix(.55,1.,smoothstep(0.,.12,sqrt(d2)-sqrt(d1))); }
bool within(vec3 p){ float y=-p.z; return (p.x>-5.93&&p.x<-.076&&y>.076&&y<7.924&&p.y<4.97)||(p.x>-3.93&&p.x<-.076&&y>-4.93&&y<.08&&p.y<2.69); }
`;
function dress(m) {
  const [kind = 0, two = [0, 0, 0], scale = 1] = PATTERN[m.name] || [];
  m.onBeforeCompile = (s) => {
    s.uniforms.uIndoor = shared.uIndoor;
    s.uniforms.uTwo = { value: new THREE.Vector3(...two) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wq=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          wq=instanceMatrix*wq;
        #endif
        vW=(modelMatrix*wq).xyz;`);
    const side = 'vec2(vW.x-vW.z,vW.y)', flat = 'vec2(-vW.z,vW.x)';
    const c = 'diffuseColor.rgb', sc = scale.toFixed(2);
    const paint = { 1: `bricks(${side},vec2(.29,.095),.012,.5,${c},uTwo)`, 2: `bricks(${side},vec2(.3,.2),.012,0.,${c},uTwo)`, 3: `bricks(${flat},vec2(1.2,.12),.004,.37,${c},uTwo)`,
      4: `bricks(${flat},vec2(.4),.008,0.,${c},uTwo)`, 5: `bricks(${flat},vec2(.75,.6),.02,.5,${c},uTwo)`, 6: `cells(${flat}*${sc},${c},uTwo,false)`, 7: `cells(${side}*${sc},${c},uTwo,true)`,
      8: `mix(uTwo,${c},smoothstep(.2,.8,ns((vW.xz+vW.y)*${sc})*.6+ns((vW.xz-vW.yy)*${sc}*2.7)*.4))` }[kind];
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uTwo;${GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${paint ? `${c}=${paint};` : ''}`)
      // open-air skylight should not fill closed rooms
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\nif(within(vW)) irradiance*=uIndoor;');
  };
  m.customProgramCacheKey = () => `casa-${kind}-${scale}`;
  return m;
}
const surface = (name, color, extra = {}) => { const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(...color), roughness: .95, ...extra }); m.name = name; return dress(m); };

// ---- sky and light
const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 12), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { lo: { value: new THREE.Color() }, hi: { value: new THREE.Color() } },
  vertexShader: 'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'varying vec3 p; uniform vec3 lo,hi; void main(){gl_FragColor=vec4(mix(lo,hi,pow(max(normalize(p).y,0.),.6)),1.);\n#include <colorspace_fragment>\n}'
}));
scene.add(sky);
const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.position.copy(V(14.5, 24, 34)); sun.target.position.copy(V(-3, 3, 0)); sun.castShadow = true;
sun.shadow.mapSize.setScalar(touch ? 2048 : 4096); sun.shadow.bias = -.0004; sun.shadow.normalBias = .025;
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 20, bottom: -20, near: 1, far: 90 });
scene.add(sun, sun.target);
const lamps = [[-3, 5.7, 1.75, 6, 1], [-2.9, 2.2, 1.75, 4.5, 1], [-1.9, -2.7, 1.9, 6, 1], [-3, 6.4, 4.2, 4.5, 0], [-2, 3.5, 4.2, 3, 0], [-3.2, 1, 4.2, 2.6, 0]].map(([x, y, z, power, shadow]) => {
  const l = new THREE.PointLight(0xffd2a0, 1, 7.5, 1.15); l.position.copy(V(x, y, z)); l.userData.power = power;
  if (shadow && !touch) { l.castShadow = true; l.shadow.mapSize.setScalar(512); l.shadow.bias = -.004; l.shadow.normalBias = .03; l.shadow.camera.near = .1; }
  scene.add(l); return l;
});
const treeGlow = new THREE.PointLight(0xff4030, 2, 3.5, 1.8); treeGlow.position.copy(V(-1.45, 2.95, 1.1)); scene.add(treeGlow);
const glowing = [];
let evening = false;
function setTime(late) {
  evening = late;
  const [lo, hi] = late ? [0x2b3350, 0x070b1d] : [0xc4d8ea, 0x4d86cc];
  sky.material.uniforms.lo.value.set(lo); sky.material.uniforms.hi.value.set(hi); scene.fog.color.set(lo);
  hemi.color.set(late ? 0x7386b8 : 0xcfe2ff); hemi.groundColor.set(late ? 0x1c1a22 : 0x9a8b74); hemi.intensity = late ? 1.7 : 2.1;
  sun.color.set(late ? 0x8ea6e0 : 0xfff0d8); sun.intensity = late ? .9 : 3.6;
  shared.uIndoor.value = late ? .3 : .42;
  lamps.forEach((l) => { l.intensity = l.userData.power * (late ? .8 : .62); });
  renderer.toneMappingExposure = late ? 1.15 : .85;
  renderer.shadowMap.needsUpdate = true;
  $('time').textContent = late ? 'Switch to day' : 'Switch to evening';
}

// metals and gloss need something to reflect
const envScene = new THREE.Scene();
envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.MeshBasicMaterial({ color: 0x9a948a, side: THREE.BackSide })));
const panel = new THREE.Mesh(new THREE.BoxGeometry(6, .2, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.9, 2.7) })); panel.position.y = 8; envScene.add(panel);
const pmrem = new THREE.PMREMGenerator(renderer), reflections = pmrem.fromScene(envScene, .04).texture; pmrem.dispose();

// ---- things rebuilt in the browser instead of downloaded
function grass() {
  const n = touch ? 18000 : 60000, p = new Float32Array(n * 9), nr = new Float32Array(n * 9), c = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) {
    const x = .7 + Math.random() * 1.97, y = Math.random() * 9.2, a = Math.random() * 6.28, w = touch ? .008 : .005, h = .022 + Math.random() * .026, g = .75 + Math.random() * .6;
    p.set([x - Math.cos(a) * w, .018, -y - Math.sin(a) * w, x + Math.cos(a) * w, .018, -y + Math.sin(a) * w, x + (Math.random() - .5) * .03, .018 + h, -y + (Math.random() - .5) * .03], i * 9);
    for (let k = 0; k < 3; k++) { nr.set([0, 1, 0], i * 9 + k * 3); const s = k === 2 ? 1.25 : .6; c.set([.06 * g * s, .27 * g * s, .03 * g * s], i * 9 + k * 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const m = new THREE.Mesh(g, surface('Blade', [1, 1, 1], { vertexColors: true, side: THREE.DoubleSide })); m.receiveShadow = true; scene.add(m);
}
function surroundings() {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), surface('Ground', [.42, .35, .26])); ground.position.y = -.015; ground.receiveShadow = true; scene.add(ground);
  const pts = [], K = 90, h = (a) => Math.max(6, 22 + 16 * Math.sin(a * 5) + 10 * Math.sin(a * 11 + 1) + 5 * Math.sin(a * 23));
  for (let i = 0; i < K; i++) { const a = i / K * Math.PI * 2, b = (i + 1) / K * Math.PI * 2, q = (t, y) => [Math.cos(t) * 390, y, Math.sin(t) * 390]; pts.push(...q(a, -2), ...q(b, -2), ...q(b, h(b)), ...q(a, -2), ...q(b, h(b)), ...q(a, h(a))); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const hills = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x7f93ad, side: THREE.DoubleSide, fog: false })); hills.name = 'hills'; scene.add(hills);
}
function television() {
  const map = new THREE.TextureLoader().load('./casa-mama/tv.jpg'); map.colorSpace = THREE.SRGBColorSpace;
  const tv = new THREE.Mesh(new THREE.PlaneGeometry(1.69, .95), new THREE.MeshBasicMaterial({ map })); tv.position.copy(V(-5.733, 6.225, 1.315)); tv.rotation.y = Math.PI / 2; scene.add(tv);
}

// ---- walking
const me = { x: 0, y: 0, z: 0 }, look = { yaw: 0, pitch: 0 }, keys = new Set(), stick = { x: 0, y: 0 };
let boxes = [], eyeZ = 0, started = false, bob = 0;
function goTo(key) {
  const p = PLACES[key] || PLACES.front;
  [me.x, me.y] = p.at; me.z = floorAt(boxes, ...p.at); eyeZ = me.z;
  look.yaw = Math.atan2(-(p.look[0] - me.x), p.look[1] - me.y); look.pitch = -.04;
}
const typing = () => /^(SELECT|INPUT)$/.test(document.activeElement?.tagName);
addEventListener('keydown', (e) => { if (!started || typing()) return; if (/^(Arrow|Key[WASD]|Shift)/.test(e.code)) { keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); } if (e.code === 'KeyL' && !e.repeat) setTime(!evening); });
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const turn = (dx, dy, k) => { look.yaw -= dx * k; look.pitch = Math.max(-1.45, Math.min(1.45, look.pitch - dy * k)); };
let lookId = null, stickId = null, last = [0, 0], origin = [0, 0];
canvas.addEventListener('pointerdown', (e) => {
  if (!started) return;
  document.activeElement?.blur?.();
  if (e.pointerType === 'mouse') canvas.requestPointerLock?.()?.catch?.(() => {}); // dragging still works if locking is refused
  if (e.pointerType !== 'mouse' && e.clientX < innerWidth * .45 && stickId === null) { stickId = e.pointerId; origin = [e.clientX, e.clientY]; $('stick').style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`; }
  else if (lookId === null) { lookId = e.pointerId; last = [e.clientX, e.clientY]; }
  try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already locked */ }
});
canvas.addEventListener('pointermove', (e) => {
  if (document.pointerLockElement === canvas) return turn(e.movementX, e.movementY, .0021);
  if (e.pointerId === stickId) {
    let x = (e.clientX - origin[0]) / 48, y = (e.clientY - origin[1]) / 48; const l = Math.max(1, Math.hypot(x, y)); stick.x = x / l; stick.y = y / l;
    $('stick').firstElementChild.style.transform = `translate(${stick.x * 34}px,${stick.y * 34}px)`;
  } else if (e.pointerId === lookId) { turn(e.clientX - last[0], e.clientY - last[1], .0048); last = [e.clientX, e.clientY]; }
});
const release = (e) => {
  if (e.pointerId === stickId) { stickId = null; stick.x = stick.y = 0; $('stick').style.display = 'none'; $('stick').firstElementChild.style.transform = ''; }
  if (e.pointerId === lookId) lookId = null;
};
canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);

function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 80 : 68; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
const clock = new THREE.Clock(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
function frame() {
  const dt = Math.min(.05, clock.getDelta()), t = clock.elapsedTime;
  const on = (...c) => c.some((k) => keys.has(k)) ? 1 : 0;
  let f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') - stick.y, s = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') + stick.x;
  const l = Math.hypot(f, s);
  if (l > .05) {
    const v = (on('ShiftLeft', 'ShiftRight') ? 4.8 : 2.5) * dt / Math.max(1, l), sn = Math.sin(look.yaw), cs = Math.cos(look.yaw);
    move(boxes, me, (-sn * f + cs * s) * v, (cs * f + sn * s) * v); bob += dt * 8;
  }
  eyeZ += (me.z - eyeZ) * Math.min(1, dt * 12);
  camera.position.copy(V(me.x, me.y, eyeZ + EYE + (calm ? 0 : Math.sin(bob) * .012))); camera.rotation.set(look.pitch, look.yaw, 0); sky.position.copy(camera.position);
  if (!calm) { glowing.forEach((m, i) => { m.emissiveIntensity = 2.2 + 1.3 * Math.sin(t * 1.6 + i * 1.57); }); treeGlow.color.setHSL(Math.sin(t * .5) > 0 ? .64 : .02, .9, .6); }
  renderer.render(scene, camera);
}

// ---- load
for (const [k, p] of Object.entries(PLACES)) $('places').add(new Option(p.label, k));
$('places').onchange = (e) => { if (e.target.value) goTo(e.target.value); e.target.value = ''; e.target.blur(); };
$('time').onclick = (e) => { setTime(!evening); e.currentTarget.blur(); };
const begin = () => { started = true; $('intro').hidden = true; $('bar').hidden = false; if (!touch) canvas.requestPointerLock?.()?.catch?.(() => {}); };
$('start').onclick = begin;
try {
  const [layout, model] = await Promise.all([
    fetch('./casa-mama/layout.json?v=1').then((r) => { if (!r.ok) throw new Error(`layout ${r.status}`); return r.json(); }),
    new GLTFLoader().loadAsync('./casa-mama/house.glb?v=1', (e) => { if (e.total) $('start').textContent = `Loading ${Math.min(99, Math.round(e.loaded / e.total * 100))}%`; })
  ]);
  boxes = layout.boxes;
  for (const o of [...model.scene.children]) {
    const [part, name] = o.name.split('__'), m = dress(o.material);
    if (name.startsWith('Em')) { m.emissiveIntensity = 3; glowing.push(m); }
    if (name === 'LampGlow') m.emissiveIntensity = 1.5;
    if (m.transparent) m.depthWrite = false;
    if (m.metalness > .3 || /^(Black|Leather|GlassDark)$/.test(name)) { m.envMap = reflections; m.envMapIntensity = .7; }
    let mesh = o;
    if (part === 'tree') {
      mesh = new THREE.InstancedMesh(o.geometry, m, layout.trees.length); o.updateMatrix();
      layout.trees.forEach(([x, y, z, s, r], i) => mesh.setMatrixAt(i, new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r), new THREE.Vector3(s, s, s)).multiply(o.matrix)));
      mesh.frustumCulled = false;
    }
    mesh.castShadow = !m.transparent && !name.startsWith('Em'); mesh.receiveShadow = true; scene.add(mesh);
  }
  grass(); surroundings(); television();
  setTime(query.get('time') === 'evening'); goTo(query.get('at') || 'front');
  $('start').disabled = false; $('start').textContent = 'Walk in';
  if (query.has('at')) { started = true; $('intro').hidden = true; $('bar').hidden = false; }
  renderer.setAnimationLoop(frame);
  document.body.dataset.ready = 'true';
} catch (error) {
  console.error(error);
  $('start').textContent = 'Could not load'; $('status').textContent = 'The house did not load. Check your connection and reload the page.';
}
