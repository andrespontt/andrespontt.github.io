import * as THREE from 'three';

const waveSet = [
  [0.66, 0.75, 43, 1.14, 1.20],
  [-0.31, 0.95, 29, .74, 1.49],
  [0.95, -0.31, 17, .36, 1.78],
  [0.12, 0.99, 11, .20, 2.24],
  [-0.86, -0.51, 7, .12, 2.74]
];
const swell = waveSet.map(([x, z, length, amplitude, speed]) => {
  const frequency = 2 * Math.PI / length;
  return { x: x * frequency, z: z * frequency, amplitude, speed };
});
const glsl = number => number.toFixed(7);
const waveGLSL = `
float seaHeight(vec2 p, float t) {
  return ${swell.map(wave =>
    `${glsl(wave.amplitude)} * sin(dot(p, vec2(${glsl(wave.x)}, ${glsl(wave.z)})) - ${glsl(wave.speed)} * t)`
  ).join(' + ')};
}
`;
const noiseGLSL = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+1.0),u.x),u.y);
}
float fbm(vec2 p) {
  return noise(p)*.52 + noise(mat2(.83,.55,-.55,.83)*p*2.17)*.26 + noise(p*4.48)*.135 + noise(p*9.06)*.065;
}
`;
const outputGLSL = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

function waterHeight(x, z, time) {
  return swell.reduce((height, wave) => height + wave.amplitude * Math.sin(x * wave.x + z * wave.z - time * wave.speed), 0);
}

function createWater(uniforms) {
  const geometry = new THREE.PlaneGeometry(2, 2, 152, 152);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    position.setXYZ(i, x * (108 + 2100 * Math.pow(x, 4)), 0, z * (108 + 2100 * Math.pow(z, 4)));
  }
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    extensions: { derivatives: true },
    uniforms,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorld;
      ${waveGLSL}
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        world.y += seaHeight(world.xz, uTime) * (1.0 - .52 * smoothstep(175.0, 1100.0, length(position.xz)));
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform float uFlash;
      uniform float uUnder;
      uniform vec2 uBoat;
      uniform vec2 uForward;
      uniform float uSpeed;
      uniform float uWake;
      varying vec3 vWorld;
      ${noiseGLSL}
      ${waveGLSL}
      vec2 rippleSlope(vec2 p, float footprint) {
        vec2 warp = vec2(noise(p*.34-uTime*.08), noise(p*.38+19.0)) - .5;
        p += warp*2.27;
        vec2 a = vec2(1.64,2.24), b = vec2(-2.6,1.38), c = vec2(3.8,6.4), e = vec2(-9.1,-1.7);
        return a*(.045+.059*noise(p*.46))*cos(dot(p,a)-uTime*3.7)*(1.0-smoothstep(.16,1.22,footprint))
             + b*.059*cos(dot(p,b)-uTime*4.4)*(1.0-smoothstep(.14,1.02,footprint))
             + c*.022*cos(dot(p,c)-uTime*6.3)*(1.0-smoothstep(.045,.55,footprint))
             + e*.014*cos(dot(p,e)-uTime*7.1)*(1.0-smoothstep(.03,.44,footprint));
      }
      void main() {
        vec2 p = vWorld.xz;
        float dist = distance(cameraPosition, vWorld);
        vec3 view = normalize(cameraPosition - vWorld);
        float stepSize = .23;
        float h = seaHeight(p,uTime);
        vec2 d = vec2(seaHeight(p+vec2(stepSize,0),uTime)-h,seaHeight(p+vec2(0,stepSize),uTime)-h)/stepSize;
        float footprint = max(length(dFdx(p)),length(dFdy(p)));
        d += rippleSlope(p,footprint) * (1.0-smoothstep(32.0,205.0,dist));
        vec3 n = normalize(vec3(-d.x, 1.0, -d.y));
        vec3 lightDir = normalize(vec3(-.52,.42,-.69));
        float fresnel = .035 + .965 * pow(1.0-clamp(dot(n,view),0.0,1.0),4.1);
        vec3 reflection = reflect(-view,n);
        float skyLight = clamp(reflection.y*.8+.22,0.0,1.0);
        float skyPatch = fbm(reflection.xz*2.7+reflection.y*1.45+vec2(uTime*.004,0));
        vec3 sky = mix(vec3(.053,.075,.093),vec3(.195,.233,.258),skyLight*.49+skyPatch*.44);
        vec3 body = mix(vec3(.009,.033,.040),vec3(.040,.091,.099),clamp(.48+dot(n,lightDir)*.38+h*.075,0.0,1.0));
        float sheen = pow(max(0.0,dot(reflection,lightDir)),23.0);
        float cloudGlint = pow(max(0.0,dot(reflection,lightDir)),5.0);
        vec3 color = mix(body,sky,fresnel*.82) + vec3(.29,.36,.38)*sheen*.19 + cloudGlint*.026;
        vec2 drift = p*vec2(.50,.62) + vec2(-.28,.21)*uTime;
        vec2 chop = drift + vec2(fbm(drift*.47),fbm(drift*.53+24.0))*3.7;
        float foamNoise = fbm(chop);
        float crest = smoothstep(.64,1.64,h) * smoothstep(.08,.28,dot(d,vec2(.42,-.9))+.11);
        float lace = smoothstep(.39,.65,foamNoise) * (.48+.52*noise(chop*4.0));
        float foam = crest * lace*.83 + smoothstep(.70,.88,foamNoise)*smoothstep(.35,1.6,h)*.36;
        vec2 rel = p-uBoat;
        float aft = -dot(rel,uForward);
        float across = abs(dot(rel,vec2(-uForward.y,uForward.x)));
        float trail = exp(-abs(across-(1.0+max(0.,aft)*.15))*.58);
        float wake = trail*smoothstep(1.,14.,aft)*(1.0-smoothstep(16.,108.,aft))*uSpeed*uWake;
        float bow = exp(-abs(length(vec2(across*.75,aft+10.0))-3.3)*1.9)
                    *(1.0-smoothstep(-9.,-5.,aft))*uSpeed*uWake;
        foam += (wake + bow)*smoothstep(.29,.69,foamNoise)*.86;
        foam *= 1.0-smoothstep(120.,540.,dist);
        color = mix(color, vec3(.45,.51,.52), clamp(foam,0.0,.9));
        color += uFlash*(.11+fresnel*.14+foam*.22) * vec3(.69,.84,1.0);
        vec3 horizon = vec3(.106,.140,.158) + uFlash*.16;
        color = mix(color,horizon,1.0-exp(-dist*.0028));
        if (uUnder > .5) {
          float transmission = pow(clamp(dot(n,-view),0.0,1.0),1.9);
          color = mix(vec3(.013,.063,.062),vec3(.065,.18,.16),transmission*(.7+foam*.3));
          color = mix(color,vec3(.014,.061,.060),1.0-exp(-dist*.037));
        }
        gl_FragColor = vec4(color,1.0);
        ${outputGLSL}
      }`
  });
  return new THREE.Mesh(geometry, material);
}

function createSky(uniforms) {
  return new THREE.Mesh(new THREE.SphereGeometry(2500, 36, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms,
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform float uFlash;
      varying vec3 vDirection;
      ${noiseGLSL}
      void main() {
        vec3 ray = normalize(vDirection);
        float y = max(ray.y,0.0);
        vec2 uv = ray.xz/(y+.17)*1.3 + vec2(uTime*.017,-uTime*.009);
        float clouds = fbm(uv + vec2(fbm(uv*.77+111.0)*2.2, fbm(uv*.59-44.0)*1.2));
        float broad = fbm(uv*.51 - vec2(3.6,1.4));
        float opening = pow(max(0.0,dot(ray,normalize(vec3(-.57,.27,-.79)))),8.0);
        float cover = smoothstep(.31,.61,clouds*.73+broad*.27-opening*.11);
        vec3 highSky = mix(vec3(.139,.185,.224),vec3(.022,.036,.056),cover);
        highSky += opening*(1.0-cover)*vec3(.21,.20,.16);
        vec3 horizon = vec3(.106,.140,.158);
        vec3 color = mix(horizon,highSky, smoothstep(0.0,.12,y));
        color += uFlash*mix(vec3(.13,.16,.22),vec3(.28,.34,.48),cover)*(.8+.25*opening);
        gl_FragColor = vec4(color, 1.0);
        ${outputGLSL}
      }`
  }));
}

const hullMat = new THREE.MeshStandardMaterial({ color: 0x454e4a, metalness: .54, roughness: .68 });
const coating = new THREE.MeshStandardMaterial({ color: 0x282f2b, metalness: .42, roughness: .79 });
const topside = new THREE.MeshStandardMaterial({ color: 0x66675b, metalness: .30, roughness: .83 });
const deckMat = new THREE.MeshStandardMaterial({ color: 0x3b3b30, metalness: .15, roughness: .87 });
const bottomPaint = new THREE.MeshStandardMaterial({ color: 0x432c26, roughness: .86, metalness: .20 });

function add(parent, geometry, material, x, y, z) {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(x, y, z);
  parent.add(part);
  return part;
}

function box(parent, material, x, y, z, w, h, length) {
  return add(parent, new THREE.BoxGeometry(w,h,length), material, x,y,z);
}

function rod(parent, material, from, to, radius) {
  const start = new THREE.Vector3(...from), end = new THREE.Vector3(...to);
  const center = start.clone().lerp(end, .5);
  const part = add(parent, new THREE.CylinderGeometry(radius, radius, start.distanceTo(end), 8), material, center.x, center.y, center.z);
  part.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), end.sub(start).normalize());
  return part;
}

function skin(parent, sections, material, height, verticalOffset, lift = () => 0) {
  const geometry = new THREE.BufferGeometry();
  const vertices = [], indices = [];
  for (let n = 0; n < sections.length; n++) {
    const [z, xRadius, yRadius] = sections[n];
    for (let i = 0; i <= 32; i++) {
      const angle = i * Math.PI / 16;
      vertices.push(Math.cos(angle) * xRadius, verticalOffset + lift(z) + Math.sin(angle) * yRadius * height, z);
      if (n && i) {
        const a = n * 33 + i - 34;
        indices.push(a, a+1, a+33, a+1, a+34, a+33);
      }
    }
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const part = add(parent, geometry, material, 0,0,0);
  return part;
}

function submarine() {
  const group = new THREE.Group();
  const hull = [[-14.7,.015,.025],[-13.4,.58,.57],[-11.5,1.05,1.12],[-8.5,1.47,1.41],[-4,1.80,1.61],[4.1,1.79,1.55],[7.6,1.42,1.18],[10.8,1.01,.8],[13,.36,.44],[14.3,.03,.07]];
  skin(group, hull, hullMat, 1, -.42);
  skin(group, hull.map(([z,w,h]) => [z,w*.97,h]), bottomPaint, .73, -.95);
  skin(group, [[-14.5,.015,.03],[-13,.57,.38],[-10,1.04,.64],[-6,1.42,.61],[4.8,1.44,.59],[8,1.03,.54],[11.2,.61,.38],[13.7,.02,.025]], topside, 1, .62, z => Math.max(0,-z-8) * .088);
  skin(group, [[-14.4,.018,.015],[-12.8,.5,.1],[-10,1.0,.12],[-6,1.33,.11],[4.8,1.38,.10],[8,.99,.13],[11.2,.58,.1],[13.6,.015,.01]], deckMat, 1, 1.21, z => Math.max(0,-z-8) * .09);
  skin(group, [[-2.9,.035,.04],[-2.27,.67,.73],[-1.42,.87,.91],[.6,.86,.91],[1.59,.68,.79],[2.1,.26,.5]], hullMat, 1, 2.03);
  const bridge = add(group, new THREE.CylinderGeometry(.80,.75,.34,42,1,true), topside, 0, 2.91, .31);
  bridge.scale.z = 1.68;
  const bridgeInner = add(group, new THREE.CylinderGeometry(.78,.78,.30,40,1,true), coating.clone(),0,2.92,.31);
  bridgeInner.material.side = THREE.DoubleSide;
  bridgeInner.scale.z = 1.65;
  const cap = add(group, new THREE.TorusGeometry(.8,.044,8,44), topside, 0,3.085,.31);
  cap.rotation.x = -Math.PI / 2;
  cap.scale.y = 1.69;
  rod(group, hullMat, [0,2.8,-.59], [0,4.78,-.59], .086);
  rod(group, coating, [0,4.76,-.59], [0,4.76,-.82], .10);
  rod(group, topside, [.29,2.62,.69], [.29,4.05,.69], .057);
  const marker = new THREE.MeshStandardMaterial({ color: 0xb43c22, emissive: 0xc43618, emissiveIntensity: .45 });
  add(group, new THREE.SphereGeometry(.10,12,8), marker, -.77,2.62,-.32);
  const green = new THREE.MeshStandardMaterial({ color: 0x628d52, emissive: 0x336b28, emissiveIntensity: .45 });
  add(group, new THREE.SphereGeometry(.10,12,8), green, .77,2.62,-.32);
  for (const s of [-1, 1]) {
    const ballast = add(group, new THREE.SphereGeometry(1,28,18), coating, s*1.16,-.38,1.8);
    ballast.scale.set(.79,.89,8.0);
    rod(group, topside, [s*.48,3.47,-.56], [0,3.47,-.56], .021);
    rod(group, coating, [s*.48,3.47,-.56], [0,2.04,-13.4], .014);
    rod(group, coating, [s*.48,3.47,-.56], [0,1.50,12.3], .014);
    for (let i = 0; i < 20; i++) {
      const z = -8+i*.75;
      const vent = box(group, coating, s*(1.04+.33*Math.cos(z*.17)), .635, z, .067,.13,.37);
      vent.rotation.y = s*z*.016;
    }
    for (const z of [-8.6,-6.9,-4.8,2.63,4.7,6.35,8.05]) {
      const x = s*(1.08-Math.max(0,Math.abs(z)-6)*.1);
      rod(group, topside, [x,1.2,z],[x,1.77,z],.028);
    }
    for (const y of [1.57,1.77]) {
      rod(group, topside, [s*.83,y,-8.6],[s*1.08,y,-4.8],.019);
      rod(group, topside, [s*1.08,y,2.63],[s*1.06,y,6.35],.019);
      rod(group, topside, [s*1.06,y,6.35],[s*.875,y,8.05],.019);
    }
    box(group, hullMat, s*1.53,-.73,-9.8, 1.64,.14,.64);
    box(group, hullMat, s*.89,-.84,11.25, 1.2,.15,.72);
    rod(group, hullMat, [s*.68,-.60,9.7],[s*.68,-.71,12.2],.145);
  }
  box(group, coating, 0,-.63,12.15, .18,2.0,1.37);
  return group;
}

function raft() {
  const group = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0x93452b, roughness: .88 });
  const khaki = new THREE.MeshStandardMaterial({ color: 0x8b7656, roughness: 1 });
  const float = add(group,new THREE.TorusGeometry(1.48,.27,12,36),red,0,.29,0);
  float.rotation.x = -Math.PI / 2;
  float.scale.y = 1.64;
  box(group,deckMat,0,.16,0,2.46,.12,3.63);
  for (const z of [-.98,.8]) box(group,khaki,0,.42,z,2.37,.10,.27);
  const buoyLamp = new THREE.PointLight(0xff8d37,8,13,2);
  buoyLamp.position.set(0,1.16,-1.65);
  group.add(buoyLamp);
  rod(group, hullMat, [0,.31,-1.65],[0,1.11,-1.65],.034);
  add(group,new THREE.SphereGeometry(.11,12,8),new THREE.MeshBasicMaterial({color:0xffc165}),0,1.15,-1.65);
  return group;
}

function rain() {
  const count = 1050;
  const position = new Float32Array(count*6);
  const offsets = new Float32Array(count*3);
  for (let i = 0; i < count; i++) {
    offsets[i*3] = Math.random()*65-32.5;
    offsets[i*3+1] = Math.random()*36;
    offsets[i*3+2] = Math.random()*64-32;
  }
  const geometry = new THREE.BufferGeometry();
  const attribute = new THREE.BufferAttribute(position,3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position',attribute);
  const streaks = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color: 0x9ab4b6, transparent:true, opacity:.22, depthWrite:false
  }));
  streaks.frustumCulled = false;
  function update(camera, time, under, scope) {
    streaks.visible = !under;
    if (under) return;
    streaks.position.copy(camera.position);
    streaks.material.opacity = scope ? .27 : .24;
    for (let i = 0; i < count; i++) {
      const x = ((offsets[i*3]+32.5+time*8)%65)-32.5;
      const y = ((offsets[i*3+1]-time*22)%36+36)%36-15;
      const z = offsets[i*3+2];
      const k = i*6;
      position[k] = x;
      position[k+1] = y;
      position[k+2] = z;
      position[k+3] = x + .31;
      position[k+4] = y - .94;
      position[k+5] = z + .09;
      if (y+camera.position.y < 1.1) position[k+4] = y;
    }
    attribute.needsUpdate = true;
  }
  return { streaks, update };
}

function lightning() {
  const points = [[0,0,0],[13,-42,0],[-1,-71,0],[25,-113,0],[20,-139,0],[39,-169,0],[32,-205,0],[42,-68,0],[53,-90,0],[63,-113,0]];
  const indices = [0,1,1,2,2,3,3,4,4,5,5,6,1,7,7,8,8,9];
  const geometry = new THREE.BufferGeometry().setFromPoints(points.map(point => new THREE.Vector3(...point)));
  geometry.setIndex(indices);
  return new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0xc6deff,transparent:true,opacity:0,depthWrite:false}));
}

export function buildOcean(contact) {
  const scene = new THREE.Scene();
  const submergedFog = new THREE.FogExp2(0x1b4544,.046);
  const seaFog = new THREE.FogExp2(0x6b7d80,.0034);
  const uniforms = {
    uTime:{value:0},uFlash:{value:0},uUnder:{value:0},uWake:{value:0},
    uBoat:{value:new THREE.Vector2()},uForward:{value:new THREE.Vector2()},uSpeed:{value:0}
  };
  const water = createWater(uniforms);
  const sky = createSky(uniforms);
  sky.renderOrder = -1;
  const boat = submarine();
  const lifeboat = raft();
  const storm = rain();
  const bolt = lightning();
  const ambient = new THREE.HemisphereLight(0xb6ccd6,0x535248,2.1);
  const key = new THREE.DirectionalLight(0xd9e1c7,1.38);
  key.position.set(-18,24,-25);
  const strike = new THREE.DirectionalLight(0xb1cbff,0);
  strike.position.set(-280,180,-540);
  scene.add(water,sky,boat,lifeboat,storm.streaks,bolt,ambient,key,strike);

  function update(state, camera, time, under, scope) {
    const heading = state.heading*Math.PI/180;
    const wave = waterHeight(state.x,state.z,time);
    const surface = Math.exp(-state.depth*.24);
    const flashTime = (time+10.9)%18.6;
    const flash = Math.max(0,1-Math.abs(flashTime-.13)*9,.64-Math.abs(flashTime-.42)*8);
    uniforms.uTime.value = time;
    uniforms.uFlash.value = under ? 0 : flash;
    uniforms.uUnder.value = +under;
    uniforms.uWake.value = surface;
    uniforms.uBoat.value.set(state.x,state.z);
    uniforms.uForward.value.set(Math.sin(heading),-Math.cos(heading));
    uniforms.uSpeed.value = Math.min(1,state.speed/9);
    water.position.set(state.x,0,state.z);
    sky.position.copy(camera.position);
    boat.position.set(state.x,wave*surface-state.depth,state.z);
    boat.rotation.set(
      (waterHeight(state.x,state.z+6,time)-waterHeight(state.x,state.z-6,time))*.068*surface,
      -heading,
      .13*Math.sin(time*.82)*surface,
      'YXZ'
    );
    boat.visible = !scope;
    lifeboat.position.set(contact.x,waterHeight(contact.x,contact.z,time),contact.z);
    lifeboat.rotation.set(.15*Math.sin(time*1.2),.76,.19*Math.cos(time*1.36));
    lifeboat.visible = state.stage >= 3;
    sky.visible = !under;
    scene.fog = under ? submergedFog : seaFog;
    scene.background = under ? submergedFog.color : seaFog.color;
    ambient.color.setHex(under ? 0x639d9b : 0xb6ccd6);
    ambient.intensity = under ? 1.45 : 2.1;
    key.intensity = under ? .44 : 1.38;
    strike.intensity = flash*4.4;
    bolt.position.set(state.x-275,250,state.z-680);
    bolt.rotation.y = Math.sin(Math.floor((time+10.9)/18.6)*5.7)*.7;
    bolt.visible = !under && flash>.58;
    bolt.material.opacity = flash*.9;
    storm.update(camera,time,under,scope);
  }

  return { scene, update, waterHeight };
}
