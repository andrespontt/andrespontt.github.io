import * as THREE from 'three';
import { buildInterior } from './interior.js';
import { buildOcean } from './ocean.js';

const $ = selector => document.querySelector(selector);
const ui = {
  watch: $('#watch'), scene: $('#scene'), boot: $('#boot'), chart: $('#chart'),
  brief: $('#brief'), phase: $('#phase'), objective: $('#objective'), instruction: $('#instruction'),
  bearing: $('#bearing'), distance: $('#distance'), station: $('#station-name'), hint: $('#station-hint'),
  heading: $('#heading'), depth: $('#depth'), speed: $('#speed'), depthOrder: $('#depth-order'),
  speedOrder: $('#speed-order'), regime: $('#regime'), hull: $('#hull'), battery: $('#battery'),
  condition: $('.condition'), listen: $('#listen'), listenLabel: $('#listen-label'), message: $('#message')
};
const contacts = [
  { x: 47, z: -199, report: 'Wreckage from the freighter. Two signals farther out.' },
  { x: -133, z: -414, report: 'Loose radio buoy. A faint tapping is coming from the northeast.' },
  { x: 93, z: -606, report: 'Survivors located. Surface and bring the lifeboat alongside.' }
];
const engineOrders = [
  { label: 'STOP', knots: 0 }, { label: 'AHEAD SLOW', knots: 4 },
  { label: 'AHEAD HALF', knots: 8 }, { label: 'AHEAD FULL', knots: 13 },
  { label: 'FLANK', knots: 17 }
];
const depthOrders = [0, 12, 30, 45, 60, 80, 105, 135, 155];
const views = {
  room: ['CONTROL ROOM', matchMedia('(any-pointer: coarse)').matches ? 'Thumb pad to walk · Swipe to look' : 'WASD to walk · Drag or J/L to look'],
  scope: ['PERISCOPE', 'Drag to scan the sea'],
  sea: ['EXTERIOR', 'Drag to orbit the boat']
};
const degree = Math.PI / 180;
const clamp = THREE.MathUtils.clamp;
const wrap = value => (value % 360 + 360) % 360;
const headingText = value => String(Math.round(wrap(value)) % 360).padStart(3, '0') + '°';
const newPatrol = () => ({
  x: 0, z: 0, heading: 0, course: 0, turnRate: 0, depth: 0, depthOrder: 0, speed: 0, throttle: 0,
  hull: 100, battery: 100, stage: 0, listening: 0, status: 'patrol'
});
const newAngles = () => ({
  room: { yaw: 0, pitch: .045 },
  scope: { yaw: 0, pitch: 0 },
  sea: { yaw: .93, pitch: .225 }
});

let state = newPatrol();
let angles = newAngles();
let view = 'room';
let time = 0;
let messageUntil = 0;
let contextLost = false;
let restartOnClose = false;
let batteryNotice = false;
const pressed = new Set();
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
ui.scene.append(renderer.domElement);
const camera = new THREE.PerspectiveCamera(57, 1, .055, 3000);
const interior = buildInterior();
const ocean = buildOcean(contacts[2]);
const walker = new THREE.Vector3().copy(interior.spawn);
const walkKeys = new Set();
const stick = $('#walk-stick');
const stickInput = new THREE.Vector2();
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let stickPointer = null;
let stride = 0;
let stepBob = 0;
let scopeWet = false;
const chart = ui.chart.getContext('2d');
const focus = new THREE.Vector3();

function resize() {
  const { clientWidth: width, clientHeight: height } = ui.scene;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(width, height, false);
  camera.aspect = width / Math.max(1, height);
}
new ResizeObserver(resize).observe(ui.scene);
resize();

renderer.domElement.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  contextLost = true;
  ui.boot.textContent = 'The 3D view is reconnecting…';
  ui.boot.hidden = false;
});
renderer.domElement.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  ui.boot.hidden = true;
});

function contactFix() {
  const contact = contacts[Math.min(state.stage, contacts.length - 1)];
  const dx = contact.x - state.x, dz = contact.z - state.z;
  return { range: Math.hypot(dx, dz), bearing: wrap(Math.atan2(dx, -dz) / degree) };
}

function message(text, duration = 4.5) {
  ui.message.textContent = text;
  ui.message.hidden = false;
  messageUntil = time + duration;
}

function showBrief(title, copy, outcome = false) {
  $('#brief-title').textContent = title;
  $('#brief-copy').textContent = copy;
  $('#brief-controls').hidden = outcome;
  $('#model-sources').hidden = outcome;
  $('#brief-close').textContent = outcome ? 'Start new patrol' : 'Return to helm';
  restartOnClose = outcome;
  clearControls();
  if (!ui.brief.open) ui.brief.showModal();
}

function endPatrol(success) {
  state.status = success ? 'complete' : 'lost';
  state.listening = 0;
  state.throttle = 0;
  showBrief(
    success ? 'Survivors aboard' : 'Patrol lost',
    success ? 'All hands are aboard. The lifeboat is clear and the boat can head for port.' :
      'The pressure hull gave way. Keep the next patrol above 105 m to avoid further hull damage.',
    true
  );
  if (success) pulse(378, .65);
}

function action(name) {
  if (ui.brief.open || state.status !== 'patrol') return;
  switch (name) {
    case 'left': state.course = wrap(state.course - 3); break;
    case 'right': state.course = wrap(state.course + 3); break;
    case 'rise': state.depthOrder = Math.max(0, state.depthOrder - 1); break;
    case 'dive': state.depthOrder = Math.min(depthOrders.length - 1, state.depthOrder + 1); break;
    case 'slower': state.throttle = Math.max(0, state.throttle - 1); break;
    case 'faster': state.throttle = Math.min(engineOrders.length - 1, state.throttle + 1); break;
    case 'listen': listen(); break;
  }
}

function listen() {
  if (state.listening > 0) return;
  const { range } = contactFix();
  if (state.stage === contacts.length) {
    if (state.depth > 2 || state.depthOrder !== 0) return message('Order surface and wait for the boat to reach 2 m.');
    if (state.speed > 4.15) return message('Slow to 4 kt or less before bringing survivors aboard.');
    if (range > 45) return message('Close to within 45 m of the lifeboat.');
    endPatrol(true);
    return;
  }
  if (state.depth < 25 || state.depth > 65) return message('Set depth between 25 and 65 m and wait for the boat to reach it.');
  if (state.speed > 10.05) return message('Slow to 10 kt or less to hear the signal.');
  if (range > 65) return message('Signal too faint. Close to within 65 m.');
  state.listening = 1.6;
  pulse(164, .46);
  message('Listening on the hydrophones…', 1.6);
}

function update(dt) {
  if (state.status !== 'patrol' || ui.brief.open) return;
  if (pressed.has('left')) state.course = wrap(state.course - dt*20);
  if (pressed.has('right')) state.course = wrap(state.course + dt*20);
  const orderedDepth = depthOrders[state.depthOrder];
  const powerLimited = state.battery <= 0 && state.depth > 3;
  const targetSpeed = powerLimited ? 0 : Math.min(engineOrders[state.throttle].knots, state.depth > 8 ? 13 : 17);
  const speedDifference = targetSpeed - state.speed;
  state.speed += Math.sign(speedDifference)*Math.min(Math.abs(speedDifference), dt*(speedDifference > 0 ? .67 : .88));
  const courseError = wrap(state.course-state.heading+180)-180;
  const maxTurn = Math.min(2.7, state.speed*.31);
  state.turnRate = THREE.MathUtils.damp(state.turnRate,clamp(courseError*.74,-maxTurn,maxTurn),1.55,dt);
  state.heading = wrap(state.heading + state.turnRate*dt);
  const heading = state.heading*degree;
  state.depth += clamp(orderedDepth - state.depth, -dt*1.65, dt*1.45);
  const travel = state.speed*.514444*dt;
  state.x += Math.sin(heading)*travel;
  state.z -= Math.cos(heading)*travel;
  if (state.depth > 4) {
    state.battery = Math.max(0,state.battery-dt*(.065+.016*state.speed));
    if (state.battery === 0 && !batteryNotice) {
      batteryNotice = true;
      message('Battery empty. Order surface to recharge on diesels.', 6);
    }
  } else {
    state.battery = Math.min(100,state.battery+dt*2.5);
    if (state.battery > 5) batteryNotice = false;
  }
  if (state.depth > 105) state.hull = Math.max(0,state.hull-dt*(state.depth-105)*.16);
  if (state.hull === 0) {
    endPatrol(false);
    return;
  }
  if (state.listening > 0) {
    if (state.depth < 25 || state.depth > 65 || state.speed > 10.05 || contactFix().range > 65) {
      state.listening = 0;
      message('Contact lost. Hold depth and speed inside listening range.');
      return;
    }
    state.listening = Math.max(0,state.listening-dt);
    if (state.listening === 0) {
      message(contacts[state.stage].report, 6);
      state.stage++;
      pulse(264,.52);
    }
  }
}

function plot() {
  const width = ui.chart.width, height = ui.chart.height;
  const cx = width/2, cy = height/2;
  const active = contacts[Math.min(state.stage,contacts.length-1)];
  const range = contactFix().range;
  const scale = 59/Math.max(265,range*1.14);
  const pos = point => [(point.x-state.x)*scale,(point.z-state.z)*scale];
  const [tx,tz] = pos(active);
  chart.clearRect(0,0,width,height);
  chart.save();
  chart.translate(cx,cy);
  chart.strokeStyle = '#83887135';
  for (const radius of [19,38,57]) {
    chart.beginPath(); chart.arc(0,0,radius,0,2*Math.PI); chart.stroke();
  }
  chart.beginPath(); chart.moveTo(-91,0); chart.lineTo(91,0); chart.moveTo(0,-68); chart.lineTo(0,68); chart.stroke();
  chart.setLineDash([3,4]);
  chart.strokeStyle = '#c9a8629c';
  chart.beginPath(); chart.moveTo(0,0); chart.lineTo(tx,tz); chart.stroke();
  chart.setLineDash([]);
  chart.fillStyle = '#eac275';
  chart.fillRect(tx-3,tz-3,6,6);
  chart.strokeStyle = '#eac27593';
  chart.strokeRect(tx-6,tz-6,12,12);
  chart.fillStyle = '#879582';
  for (let i = 0; i < Math.min(state.stage,contacts.length-1); i++) {
    const [x,z] = pos(contacts[i]);
    if (Math.abs(x)<92 && Math.abs(z)<68) chart.fillRect(x-2,z-2,4,4);
  }
  chart.rotate(state.heading*degree);
  chart.fillStyle = '#e9ddc4';
  chart.beginPath();
  chart.moveTo(0,-8); chart.lineTo(5,6); chart.lineTo(0,3); chart.lineTo(-5,6);
  chart.closePath(); chart.fill();
  chart.restore();
  chart.fillStyle = '#b5a78a';
  chart.font = '10px monospace';
  chart.fillText(Math.round(38/scale)+' m',width-39,height-6);
}

function write(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function display() {
  const { range, bearing } = contactFix();
  const pickup = state.stage === contacts.length;
  write(ui.phase, pickup ? 'LIFEBOAT LOCATED' : 'CONTACT '+(state.stage+1)+' / '+contacts.length);
  write(ui.objective, pickup ? 'Bring the survivors aboard' : 'Find the drifting lifeboat');
  write(ui.instruction, pickup ? 'Surface within 45 m, slow to 4 kt or less, then recover the survivors.' :
    'Match heading to bearing. Dive to 25–65 m and listen within 65 m at 10 kt or less.');
  write(ui.bearing, headingText(bearing));
  write(ui.distance, Math.round(range)+' m');
  write(ui.heading, headingText(state.heading));
  write($('#heading-order'), 'SET '+headingText(state.course));
  const depth = Math.round(state.depth)+' <small>m</small>';
  const speed = state.speed.toFixed(1)+' <small>kt</small>';
  if (ui.depth.innerHTML !== depth) ui.depth.innerHTML = depth;
  if (ui.speed.innerHTML !== speed) ui.speed.innerHTML = speed;
  write(ui.depthOrder, 'SET '+depthOrders[state.depthOrder]+' M');
  write(ui.speedOrder, engineOrders[state.throttle].label);
  write(ui.regime, state.depth <= 2 ? 'SURFACED' : state.depth <= 12 ? 'PERISCOPE DEPTH' : state.depth > 105 ? 'CRUSH RISK' : 'SUBMERGED');
  write(ui.hull, Math.round(state.hull)+'%');
  write(ui.battery, Math.round(state.battery)+'%');
  ui.condition.dataset.danger = state.depth > 105;
  ui.listen.disabled = state.listening > 0;
  write(ui.listenLabel, pickup ? 'Recover' : state.listening > 0 ? 'Listening…' : 'Listen');
  write(ui.station, view === 'room' ? interior.location(walker).toUpperCase() : views[view][0]);
  write(ui.hint, view === 'scope' && scopeWet ? (state.depth > 12 ? 'Scope submerged · Rise to 12 m' : 'Scope awash') : views[view][1]);
  if (!ui.message.hidden && time >= messageUntil) ui.message.hidden = true;
  plot();
}

function switchView(next) {
  clearControls();
  view = next;
  ui.watch.dataset.view = next;
  $('.orders').open = next !== 'room';
  for (const button of document.querySelectorAll('.views button')) {
    button.setAttribute('aria-pressed', String(button.dataset.view === next));
  }
  write(ui.station, views[next][0]);
  display();
}

function moveWalker(dt) {
  if (ui.brief.open) return;
  const angle = angles.room;
  angle.yaw += (Number(walkKeys.has('KeyL'))-Number(walkKeys.has('KeyJ')))*dt*1.7;
  const forward = Number(walkKeys.has('KeyW')) - Number(walkKeys.has('KeyS')) - stickInput.y;
  const right = Number(walkKeys.has('KeyD')) - Number(walkKeys.has('KeyA')) + stickInput.x;
  const speed = 1.85*dt / Math.max(1, Math.hypot(forward,right));
  const s = Math.sin(angle.yaw), c = Math.cos(angle.yaw);
  const oldX = walker.x, oldZ = walker.z;
  interior.move(walker,(s*forward+c*right)*speed,(-c*forward+s*right)*speed);
  const travel = Math.hypot(walker.x-oldX,walker.z-oldZ);
  stride += travel*6.9;
  stepBob = THREE.MathUtils.damp(stepBob,travel > .0002 ? .019 : 0,9,dt);
}

function updateCamera(dt) {
  const angle = angles[view];
  const portrait = camera.aspect < .86;
  camera.fov = view === 'scope' ? (portrait ? 39 : 29) : portrait ? 75 : view === 'room' ? 68 : 55;
  camera.updateProjectionMatrix();
  const pose = ocean.boatPose(state,time);
  if (view === 'room') {
    moveWalker(dt);
    camera.position.copy(walker);
    if (!reduceMotion.matches) camera.position.y += Math.sin(stride)*stepBob;
    focus.set(Math.sin(angle.yaw)*Math.cos(angle.pitch), -Math.sin(angle.pitch), -Math.cos(angle.yaw)*Math.cos(angle.pitch)).add(camera.position);
    const sway = reduceMotion.matches ? 0 : .36;
    camera.up.set(pose.roll*sway,1,-pose.pitch*sway).normalize();
    camera.lookAt(focus);
    interior.update(state,time,walker);
    renderer.render(interior.scene,camera);
    return;
  }
  const heading = state.heading*degree;
  const scope = view === 'scope';
  let under;
  camera.up.set(0,1,0);
  if (scope) {
    const yaw = heading+angle.yaw;
    const eye = pose.y + Math.min(13.3,5.2+state.depth*.67);
    camera.position.set(state.x,eye,state.z);
    under = eye < ocean.waterHeight(state.x,state.z,time);
    scopeWet = under;
    const tilt = reduceMotion.matches ? 0 : .45*(pose.pitch*Math.cos(angle.yaw) + pose.roll*Math.sin(angle.yaw));
    focus.set(Math.sin(yaw)*Math.cos(angle.pitch), -Math.sin(angle.pitch)+tilt, -Math.cos(yaw)*Math.cos(angle.pitch)).multiplyScalar(100).add(camera.position);
    camera.up.set(Math.cos(heading)*pose.roll*.33,1,Math.sin(heading)*pose.roll*.33);
  } else {
    const diveFollow = THREE.MathUtils.smoothstep(state.depth,2,17);
    const distance = portrait ? 94-6*diveFollow : 66-10*diveFollow;
    const orbit = angle.yaw-heading;
    const targetHeight = pose.y+2.3;
    camera.position.set(
      state.x+Math.sin(orbit)*distance*Math.cos(angle.pitch),
      targetHeight+Math.sin(angle.pitch)*distance*(1-diveFollow*.66),
      state.z+Math.cos(orbit)*distance*Math.cos(angle.pitch)
    );
    const surface = ocean.waterHeight(camera.position.x,camera.position.z,time);
    camera.position.y = THREE.MathUtils.lerp(Math.max(surface+1.3,camera.position.y),camera.position.y,diveFollow);
    under = camera.position.y < surface;
    focus.set(state.x,targetHeight,state.z);
  }
  camera.lookAt(focus);
  ocean.update(state,camera,time,under,scope);
  renderer.render(ocean.scene,camera);
}

let audio;
let audioOn = false;

async function toggleAudio() {
  const button = $('#audio');
  try {
    if (!audio) {
      const context = new AudioContext();
      const master = context.createGain();
      master.gain.value = 0;
      master.connect(context.destination);
      const buffer = context.createBuffer(1, context.sampleRate*3, context.sampleRate);
      const samples = buffer.getChannelData(0);
      let smoothed = 0;
      for (let i = 0; i < samples.length; i++) {
        smoothed = (smoothed+(Math.random()*2-1)*.085)/1.085;
        samples[i] = smoothed*4.6+(Math.random()*2-1)*.085;
      }
      const noise = context.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      const windGain = context.createGain();
      noise.connect(filter).connect(windGain).connect(master);
      noise.start();
      const engine = context.createOscillator();
      const engineGain = context.createGain();
      engine.type = 'triangle';
      engine.connect(engineGain).connect(master);
      engine.start();
      audio = { context, master, filter, windGain, buffer, engine, engineGain, strike: null };
    }
    await audio.context.resume();
    audioOn = !audioOn;
    button.setAttribute('aria-pressed', String(audioOn));
    write(button, audioOn ? 'Sound on' : 'Sound off');
  } catch {
    message('Sound is unavailable in this browser.');
  }
}

function mixAudio() {
  if (!audio) return;
  const now = audio.context.currentTime;
  const seaAir = view !== 'room' && (view === 'scope' ? !scopeWet : state.depth <= 8);
  const gust = .5 + .5*Math.sin(time*.44+1.8*Math.sin(time*.137));
  audio.master.gain.setTargetAtTime(audioOn ? .17 : 0, now, .12);
  audio.filter.frequency.setTargetAtTime(seaAir ? 1750+gust*1650 : state.depth > 12 ? 130 : 385, now, .22);
  audio.windGain.gain.setTargetAtTime(seaAir ? .75+gust*.63 : .44,now,.28);
  audio.engine.frequency.setTargetAtTime(33+state.speed*2.9, now, .22);
  audio.engineGain.gain.setTargetAtTime(view === 'room' ? state.speed*.004+.012 : state.speed*.0016, now, .24);
  const { strike } = ocean.stormAt(time);
  if (audio.strike !== null && strike !== audio.strike && audioOn) {
    const rumble = audio.context.createBufferSource();
    const low = audio.context.createBiquadFilter();
    const envelope = audio.context.createGain();
    const start = now + 1.65;
    rumble.buffer = audio.buffer;
    rumble.playbackRate.value = .53;
    rumble.loop = true;
    low.type = 'lowpass';
    low.frequency.value = seaAir ? 230 : 97;
    envelope.gain.setValueAtTime(.001,start);
    envelope.gain.exponentialRampToValueAtTime(seaAir ? 2.9 : .95,start+.17);
    envelope.gain.exponentialRampToValueAtTime(.12,start+1.6);
    envelope.gain.exponentialRampToValueAtTime(.35,start+2.05);
    envelope.gain.exponentialRampToValueAtTime(.001,start+4.4);
    rumble.connect(low).connect(envelope).connect(audio.master);
    rumble.start(start);
    rumble.stop(start+4.45);
    rumble.onended = () => { rumble.disconnect(); low.disconnect(); envelope.disconnect(); };
  }
  audio.strike = strike;
}

function pulse(frequency, duration) {
  if (!audio || !audioOn) return;
  const { context, master } = audio;
  const tone = context.createOscillator(), volume = context.createGain();
  tone.frequency.value = frequency;
  tone.frequency.exponentialRampToValueAtTime(frequency*.82,context.currentTime+duration);
  volume.gain.setValueAtTime(.23,context.currentTime);
  volume.gain.exponentialRampToValueAtTime(.002,context.currentTime+duration);
  tone.connect(volume).connect(master);
  tone.start();
  tone.stop(context.currentTime+duration);
}

const keyActions = {
  KeyA:'left', ArrowLeft:'left', KeyD:'right', ArrowRight:'right',
  KeyQ:'rise', KeyE:'dive', KeyS:'slower', ArrowDown:'slower', KeyW:'faster', ArrowUp:'faster', Space:'listen'
};
const walkCodes = new Set(['KeyW','KeyA','KeyS','KeyD','KeyJ','KeyL']);
const keyViews = { Digit1:'room', Digit2:'scope', Digit3:'sea' };
window.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || ui.brief.open || event.target === $('#compartments')) return;
  if (view === 'room' && walkCodes.has(event.code)) {
    event.preventDefault();
    walkKeys.add(event.code);
    return;
  }
  const name = keyActions[event.code];
  if (name) {
    if (event.code === 'Space' && event.target instanceof Element &&
        event.target.matches('button:focus-visible, a:focus-visible') && event.target !== ui.listen) return;
    event.preventDefault();
    if (!event.repeat) {
      action(name);
      pressed.add(name);
    }
  } else if (keyViews[event.code] && !event.repeat) {
    switchView(keyViews[event.code]);
  }
});
window.addEventListener('keyup', event => {
  walkKeys.delete(event.code);
  pressed.delete(keyActions[event.code]);
});

function resetStick() {
  stickPointer = null;
  stickInput.set(0,0);
  stick.firstElementChild.style.transform = '';
}

function clearControls() {
  walkKeys.clear();
  pressed.clear();
  resetStick();
  drag = undefined;
}
window.addEventListener('blur', clearControls);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearControls(); });

function readStick(event) {
  const rect = stick.getBoundingClientRect();
  const radius = rect.width*.33;
  stickInput.set((event.clientX-rect.left-rect.width/2)/radius,(event.clientY-rect.top-rect.height/2)/radius);
  stickInput.clampLength(0,1);
  stick.firstElementChild.style.transform = 'translate('+stickInput.x*radius+'px,'+stickInput.y*radius+'px)';
}
stick.addEventListener('pointerdown', event => {
  if (view !== 'room' || stickPointer !== null || ui.brief.open) return;
  event.preventDefault();
  stickPointer = event.pointerId;
  stick.setPointerCapture(event.pointerId);
  readStick(event);
});
stick.addEventListener('pointermove', event => { if (event.pointerId === stickPointer) readStick(event); });
for (const type of ['lostpointercapture','pointerup','pointercancel']) {
  stick.addEventListener(type, event => { if (event.pointerId === stickPointer) resetStick(); });
}

const compartments = {
  control: [interior.spawn.x, interior.spawn.z, 0, .045],
  captain: [-.99,-7.86,-.14,.27],
  radio: [.48,-9.31,2.41,.26],
  mess: [-.32,-11.95,.31,.16],
  galley: [-1.48,-12.76,.035,.14],
  bunks: [0,-19.02,0,.095],
  stores: [0,-24.79,0,.08],
  diesels: [0,6.03,Math.PI,.12]
};
$('#compartments').addEventListener('change', event => {
  const target = compartments[event.target.value];
  if (!target) return;
  clearControls();
  const [x,z,yaw,pitch] = target;
  walker.set(x,interior.spawn.y,z);
  angles.room = {yaw,pitch};
  event.target.value = '';
  event.target.blur();
  display();
});

for (const button of document.querySelectorAll('.views button')) {
  button.addEventListener('click', () => switchView(button.dataset.view));
}
for (const button of document.querySelectorAll('[data-action]')) {
  const name = button.dataset.action;
  if (name === 'left' || name === 'right') {
    button.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      button.setPointerCapture(event.pointerId);
      action(name);
      pressed.add(name);
    });
    for (const event of ['pointerup','pointercancel','lostpointercapture']) {
      button.addEventListener(event, () => pressed.delete(name));
    }
    button.addEventListener('click', event => { if (event.detail === 0) action(name); });
  } else {
    button.addEventListener('click', () => action(name));
  }
}
ui.listen.addEventListener('click', () => action('listen'));
$('#audio').addEventListener('click', toggleAudio);
$('#help').addEventListener('click', () => showBrief('Patrol orders',
  'A freighter went down in the storm. Use your hydrophones to identify three signals, then surface beside the survivors and bring them aboard.'));
$('#brief-close').addEventListener('click', () => ui.brief.close());
ui.brief.addEventListener('cancel', event => { if (restartOnClose) event.preventDefault(); });
ui.brief.addEventListener('close', () => {
  if (!restartOnClose) return;
  restartOnClose = false;
  batteryNotice = false;
  state = newPatrol();
  angles = newAngles();
  walker.copy(interior.spawn);
  stepBob = stride = 0;
  ui.message.hidden = true;
  switchView('room');
});

let drag;
ui.scene.addEventListener('pointerdown', event => {
  if (drag || event.button !== 0 || ui.brief.open) return;
  ui.scene.setPointerCapture(event.pointerId);
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
});
ui.scene.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  const angle = angles[view];
  angle.yaw -= (event.clientX-drag.x)*.0047;
  angle.pitch += (event.clientY-drag.y)*(view === 'sea' ? -.0043 : .0043);
  if (view !== 'sea') angle.yaw = THREE.MathUtils.euclideanModulo(angle.yaw+Math.PI,2*Math.PI)-Math.PI;
  angle.pitch = view === 'sea' ? clamp(angle.pitch,.15,1.14) :
    view === 'room' ? clamp(angle.pitch,-1.17,1.17) : clamp(angle.pitch,-.30,.29);
  drag.x = event.clientX;
  drag.y = event.clientY;
});
ui.scene.addEventListener('lostpointercapture', () => { drag = undefined; });

let previous = performance.now();
let lastDisplay = -.2;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(.25,Math.max(0,(now-previous)/1000));
  previous = now;
  if (contextLost || document.hidden) return;
  time += dt;
  update(dt);
  updateCamera(dt);
  if (time-lastDisplay >= .075) {
    lastDisplay = time;
    display();
    mixAudio();
  }
  if (!ui.boot.hidden) ui.boot.hidden = true;
});
