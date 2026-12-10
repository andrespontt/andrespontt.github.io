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
  room: ['CONTROL ROOM', 'Drag to look around'],
  scope: ['PERISCOPE', 'Drag to scan the sea'],
  sea: ['EXTERIOR', 'Drag to orbit the boat']
};
const degree = Math.PI / 180;
const clamp = THREE.MathUtils.clamp;
const wrap = value => (value % 360 + 360) % 360;
const headingText = value => String(Math.round(wrap(value)) % 360).padStart(3, '0') + '°';
const newPatrol = () => ({
  x: 0, z: 0, heading: 0, depth: 0, depthOrder: 0, speed: 0, throttle: 0,
  hull: 100, battery: 100, stage: 0, listening: 0, status: 'patrol'
});
const newAngles = () => ({
  room: { yaw: -.08, pitch: .058 },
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
  $('#brief-close').textContent = outcome ? 'Start new patrol' : 'Return to helm';
  restartOnClose = outcome;
  pressed.clear();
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
    case 'left': state.heading = wrap(state.heading - 3); break;
    case 'right': state.heading = wrap(state.heading + 3); break;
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
  if (pressed.has('left')) state.heading = wrap(state.heading - dt*20);
  if (pressed.has('right')) state.heading = wrap(state.heading + dt*20);
  const heading = state.heading*degree;
  const orderedDepth = depthOrders[state.depthOrder];
  const powerLimited = state.battery <= 0 && state.depth > 3;
  const targetSpeed = powerLimited ? 0 : Math.min(engineOrders[state.throttle].knots, state.depth > 8 ? 13 : 17);
  const speedDifference = targetSpeed - state.speed;
  state.speed += Math.sign(speedDifference)*Math.min(Math.abs(speedDifference), dt*(speedDifference > 0 ? 2.4 : 3.8));
  state.depth += clamp(orderedDepth - state.depth, -dt*6.4, dt*5.8);
  state.x += Math.sin(heading)*state.speed*dt*2.45;
  state.z -= Math.cos(heading)*state.speed*dt*2.45;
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
  write(ui.hint, view === 'scope' && state.depth > 12 ? 'Scope submerged · Rise to 12 m' : views[view][1]);
  if (!ui.message.hidden && time >= messageUntil) ui.message.hidden = true;
  plot();
}

function switchView(next) {
  view = next;
  ui.watch.dataset.view = next;
  for (const button of document.querySelectorAll('.views button')) {
    button.setAttribute('aria-pressed', String(button.dataset.view === next));
  }
  write(ui.station, views[next][0]);
  display();
}

function updateCamera() {
  const angle = angles[view];
  const portrait = camera.aspect < .86;
  camera.fov = view === 'scope' ? (portrait ? 39 : 29) : portrait ? 73 : 56;
  camera.updateProjectionMatrix();
  if (view === 'room') {
    camera.position.set(.02, .47, 4.57);
    focus.set(Math.sin(angle.yaw)*Math.cos(angle.pitch), -Math.sin(angle.pitch), -Math.cos(angle.yaw)*Math.cos(angle.pitch)).add(camera.position);
    camera.up.set(Math.sin(time*1.16)*.025*Math.exp(-state.depth*.16), 1, 0).normalize();
    camera.lookAt(focus);
    interior.update(state,time);
    renderer.render(interior.scene,camera);
    return;
  }
  const heading = state.heading*degree;
  const surfaceWave = ocean.waterHeight(state.x,state.z,time);
  const scope = view === 'scope';
  const under = scope ? state.depth > 12 : state.depth > 8;
  camera.up.set(0,1,0);
  if (scope) {
    const yaw = heading+angle.yaw;
    const eye = under ? -Math.max(2,state.depth-10) : Math.max(2.65, 4.25-state.depth*.085+surfaceWave*.35);
    camera.position.set(state.x,eye,state.z);
    focus.set(Math.sin(yaw)*Math.cos(angle.pitch), -Math.sin(angle.pitch)+Math.sin(time*.85)*.009, -Math.cos(yaw)*Math.cos(angle.pitch)).multiplyScalar(100).add(camera.position);
    camera.up.set(Math.sin(time)*.013,1,0);
  } else {
    const distance = portrait ? 37 : 31;
    const orbit = angle.yaw-heading;
    const targetHeight = under ? -state.depth+.4 : .85-state.depth*.18+surfaceWave*.31;
    camera.position.set(
      state.x+Math.sin(orbit)*distance*Math.cos(angle.pitch),
      targetHeight+Math.sin(angle.pitch)*distance,
      state.z+Math.cos(orbit)*distance*Math.cos(angle.pitch)
    );
    camera.position.y = under ? Math.min(-2.5,camera.position.y) : Math.max(3.4,camera.position.y);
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
      noise.connect(filter).connect(master);
      noise.start();
      const engine = context.createOscillator();
      const engineGain = context.createGain();
      engine.type = 'triangle';
      engine.connect(engineGain).connect(master);
      engine.start();
      audio = { context, master, filter, engine, engineGain };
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
  audio.master.gain.setTargetAtTime(audioOn ? .17 : 0, now, .12);
  audio.filter.frequency.setTargetAtTime(state.depth > 12 ? 115 : view === 'room' ? 380 : 1900, now, .17);
  audio.engine.frequency.setTargetAtTime(33+state.speed*2.9, now, .22);
  audio.engineGain.gain.setTargetAtTime(view === 'room' ? state.speed*.004+.012 : state.speed*.0016, now, .24);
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
  KeyQ:'rise', KeyE:'dive', KeyS:'slower', KeyW:'faster', Space:'listen'
};
const keyViews = { Digit1:'room', Digit2:'scope', Digit3:'sea' };
window.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || ui.brief.open) return;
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
window.addEventListener('keyup', event => pressed.delete(keyActions[event.code]));
window.addEventListener('blur', () => pressed.clear());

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
  ui.message.hidden = true;
  switchView('room');
});

let drag;
ui.scene.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  ui.scene.setPointerCapture(event.pointerId);
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
});
ui.scene.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  const angle = angles[view];
  angle.yaw -= (event.clientX-drag.x)*.0047;
  angle.pitch += (event.clientY-drag.y)*(view === 'sea' ? -.0043 : .0043);
  if (view === 'room') angle.yaw = clamp(angle.yaw,-1.38,1.38);
  if (view === 'scope') angle.yaw = ((angle.yaw+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;
  angle.pitch = view === 'sea' ? clamp(angle.pitch,.15,1.14) :
    view === 'room' ? clamp(angle.pitch,-.69,.81) : clamp(angle.pitch,-.30,.29);
  drag.x = event.clientX;
  drag.y = event.clientY;
});
ui.scene.addEventListener('lostpointercapture', () => { drag = undefined; });

let previous = performance.now();
let lastDisplay = -.2;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(.065,Math.max(0,(now-previous)/1000));
  previous = now;
  if (contextLost) return;
  time += dt;
  update(dt);
  updateCamera();
  if (time-lastDisplay >= .075) {
    lastDisplay = time;
    display();
    mixAudio();
  }
  if (!ui.boot.hidden) ui.boot.hidden = true;
});
