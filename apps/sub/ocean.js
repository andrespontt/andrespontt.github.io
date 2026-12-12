import * as THREE from 'three';
import { mergeGeometries } from '../vendor/three-addons/utils/BufferGeometryUtils.js';

// Deep-water dispersion links short, steep wind waves to the slower storm swell.
// The second harmonic narrows crests and broadens troughs without changing mean level.
const components = [
  // direction from +X, wavelength (m), amplitude (m), phase, crest sharpening
  [54, 104, 2.48, 1.05, .105], [29, 72, 1.72, 3.86, .12],
  [77, 51, 1.12, 2.16, .135], [-21, 65, .81, 5.06, .095],
  [47, 34, .73, .63, .14], [99, 23, .44, 4.57, .125],
  [12, 16, .28, 1.74, .14], [63, 9.8, .14, 5.55, .12]
].map(([angle, length, amplitude, phase, crest]) => {
  const k = 2 * Math.PI / length;
  const theta = angle * Math.PI / 180;
  return { kx:k*Math.cos(theta), kz:k*Math.sin(theta), omega:Math.sqrt(9.81*k), amplitude, phase, crest };
});

function waterHeight(x,z,t) {
  let h = 0;
  for (const w of components) {
    const s = Math.sin(x*w.kx + z*w.kz - t*w.omega + w.phase);
    h += w.amplitude*(s + w.crest*(2*s*s-1));
  }
  return h;
}

// Fit the hull to five waterplane samples. A Kelvin-wave orbital disturbance
// attenuates with depth as exp(-k*d); a heavy hull averages short waves over
// its length and lags their motion. Evaluate this response directly so it is
// independent of frame rate and continuous when the player switches views.
function floatingPose(x,z,yaw,depth,t,length,beam,lag) {
  const fx = Math.sin(yaw), fz = -Math.cos(yaw);
  const sx = -fz, sz = fx;
  const longitudinal = length*.34, transverse = beam*.39;
  let heave = 0, foreRise = 0, sideRise = 0;
  for (const w of components) {
    const k = Math.hypot(w.kx,w.kz);
    const sink = Math.exp(-k*depth);
    const response = w.omega*lag;
    const amplitude = w.amplitude*sink / Math.sqrt(1+response*response);
    const angle = x*w.kx + z*w.kz - t*w.omega + w.phase + Math.atan(response);
    const forePhase = (fx*w.kx + fz*w.kz)*longitudinal;
    const sidePhase = (sx*w.kx + sz*w.kz)*transverse;
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const foreCos = Math.cos(forePhase), sideCos = Math.cos(sidePhase);
    const crest = w.crest*sink;
    heave += amplitude*(sin*(.24+.52*foreCos+.24*sideCos)
        - crest*Math.cos(2*angle)*(.24+.52*Math.cos(2*forePhase)+.24*Math.cos(2*sidePhase)));
    foreRise += amplitude*(cos*Math.sin(forePhase) + crest*Math.sin(2*angle)*Math.sin(2*forePhase));
    sideRise += amplitude*(cos*Math.sin(sidePhase) + crest*Math.sin(2*angle)*Math.sin(2*sidePhase))*(.40+.60*foreCos);
  }
  return { y: heave-depth, pitch:Math.atan(foreRise/longitudinal), roll:Math.atan(sideRise/transverse) };
}

const hullLength = 67.1;
function boatPose(state,time) {
  return floatingPose(state.x,state.z,state.heading*Math.PI/180,state.depth,time,hullLength,6.2,.55);
}

const strikeTimes = [4.8,19.6,35.1,54.2];
function stormAt(time) {
  const cycle = Math.floor(time/71);
  const t = time - cycle*71;
  let index = strikeTimes.length-1;
  while (index >= 0 && t < strikeTimes[index]) index--;
  const strike = cycle*strikeTimes.length + index;
  const age = index < 0 ? t + 71 - strikeTimes.at(-1) : t-strikeTimes[index];
  const flash = Math.exp(-age*6.8)*.84 + (age>.32 ? .36*Math.exp(-(age-.32)*8.4) : 0);
  return { strike, flash, age };
}

const literal = n => n.toFixed(7);
const waveGLSL = `
  void addWave(inout vec4 result, vec2 p, float t, vec2 k, float speed, float amp, float phase, float crest) {
    float a = dot(p,k) - speed*t + phase;
    float s = sin(a), c = cos(a);
    result.x += amp*(s + crest*(2.0*s*s-1.0));
    result.yz += amp*c*(1.0+4.0*crest*s)*k;
    result.w += amp*length(k)*(s + 4.0*crest*(2.0*s*s-1.0));
  }
  vec4 seaSurface(vec2 p, float t) {
    vec4 result = vec4(0.0);
    ${components.map(w => `addWave(result,p,t,vec2(${literal(w.kx)},${literal(w.kz)}),${literal(w.omega)},${literal(w.amplitude)},${literal(w.phase)},${literal(w.crest)});`).join('\n    ')}
    return result;
  }
`;

const outputGLSL = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

function weatherNoise() {
  // A small linear-filtered tile supplies continuous noise to clouds, capillary
  // waves and foam. All detail is anchored in world coordinates.
  const size = 128, data = new Uint8Array(size*size*4);
  let seed = 0x71e133b;
  for (let i=0; i<data.length; i++) {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    data[i] = seed>>>24;
  }
  const texture = new THREE.DataTexture(data,size,size);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

const noiseGLSL = `
  uniform sampler2D uNoise;
  vec2 field(vec2 p) {
    vec2 f = fract(p);
    return texture2D(uNoise,(floor(p)+f*f*(3.0-2.0*f)+.5)/128.0).rg;
  }
  float cloud(vec2 p) {
    const mat2 turn = mat2(.86,.51,-.51,.86);
    float n = field(p).x*.51;
    p = turn*p*2.06 + 9.3;
    n += field(p).y*.26;
    p = turn*p*2.14 - 3.4;
    n += field(p).x*.14;
    return n + field(turn*p*2.18).y*.085;
  }
`;
const haze = 'vec3(.084,.108,.130)';

function createWater(uniforms) {
  const geometry = new THREE.PlaneGeometry(2,2,176,176);
  geometry.rotateX(-Math.PI/2);
  const position = geometry.attributes.position;
  for (let i=0; i<position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    position.setXYZ(i, x*(113+2190*x**4), 0, z*(113+2190*z**4));
  }
  const water = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    side:THREE.DoubleSide, uniforms, extensions:{derivatives:true},
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorld;
      varying vec3 vSurface;
      ${waveGLSL}
      void main() {
        vec4 world = modelMatrix*vec4(position,1.0);
        vec4 wave = seaSurface(world.xz,uTime);
        world.y = wave.x;
        vSurface = wave.yzw;
        vWorld = world.xyz;
        gl_Position = projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform float uTime, uFlash, uUnder, uSpeed, uWake;
      uniform vec2 uBoat, uForward;
      varying vec3 vWorld, vSurface;
      ${noiseGLSL}
      float capillary(vec2 p) {
        vec2 wind = vec2(.66,.75), crosswind = vec2(-.75,.66);
        vec2 uv = vec2(dot(p,wind), dot(p,crosswind));
        vec2 windward = vec2(uTime*.98, -uTime*.22);
        vec2 warp = (field(uv*.43-windward*.25)-.5)*1.96;
        uv += warp;
        vec2 a = field(uv*vec2(1.54,.70)-windward);
        vec2 b = field(uv*vec2(3.17,2.02)+a*.93-windward*1.31);
        return a.x*.11 + b.y*.051;
      }
      void main() {
        vec2 p = vWorld.xz;
        float dist = distance(cameraPosition,vWorld);
        vec3 view = normalize(cameraPosition-vWorld);
        float pixel = max(length(dFdx(p)),length(dFdy(p)));
        float detail = 1.0-smoothstep(.12,1.48,pixel);
        float stepSize = .13 + min(pixel,.39)*.6;
        float rip = capillary(p);
        vec2 deriv = vec2(capillary(p+vec2(stepSize,0.0))-rip,capillary(p+vec2(0.0,stepSize))-rip)/stepSize;
        vec2 slope = vSurface.xy + deriv*detail;
        vec3 n = normalize(vec3(-slope.x,1.0,-slope.y));
        vec3 reflection = reflect(-view,n);
        float fresnel = .025+.975*pow(1.0-max(0.0,dot(view,n)),4.7);
        vec3 light = normalize(vec3(-.58,.24,-.81));
        float lighting = clamp(dot(n,light)*.72+.28,0.,1.);
        float facing = clamp(dot(reflection,light),0.,1.);
        vec3 sky = mix(vec3(.054,.075,.095),vec3(.185,.22,.26),
                       .38*field(reflection.xz*5.0+reflection.y*2.0).x+.53*pow(facing,3.));
        vec3 body = mix(vec3(.008,.027,.032),vec3(.029,.087,.088),lighting);
        body += vec3(.004,.018,.016)*smoothstep(.4,3.7,vWorld.y)*lighting;
        vec3 color = mix(body,sky,fresnel) + vec3(.36,.40,.40)*pow(facing,33.0)*(.12+.32*fresnel);
        vec2 drift = p*vec2(.42,.35)-vec2(.53,.47)*uTime;
        vec2 pattern = drift + (field(drift*.38)-.5)*3.4;
        float grain = cloud(pattern);
        float holes = field(pattern*2.9).x;
        float ridge = smoothstep(.15,.60,vSurface.z + .15*dot(vSurface.xy,vec2(-.64,-.77)));
        float coverage = ridge*.79 + grain*.56 + holes*.105;
        float bubbles = field(pattern*4.9+vec2(holes,grain)*1.8).y;
        float strands = field(vec2(dot(pattern,vec2(.65,.75))*.78,
                                   dot(pattern,vec2(-.75,.65))*4.6) + holes*.63).x;
        float aeration = .49*grain+.25*holes+.26*strands;
        float islands = smoothstep(.28,.61,aeration);
        float white = smoothstep(.60,1.01,coverage)*(.14+.79*islands)*(.62+.38*bubbles);
        float threads = .31*(1.0-smoothstep(.014,.13,abs(aeration-.43)))*ridge;
        vec2 rel = p-uBoat;
        float aft = -dot(rel,uForward);
        float beam = abs(dot(rel,vec2(-uForward.y,uForward.x)));
        float stern = max(aft-14.0,0.);
        float edge = abs(beam - (2.0+stern*.16));
        float wake = exp(-edge/(1.45+stern*.029))*smoothstep(3.0,29.0,aft);
        wake += .52*exp(-beam/(2.8+stern*.047))*smoothstep(22.,35.,aft);
        wake *= (1.0-smoothstep(43.,175.,aft));
        float bow = exp(-abs(beam - max(0.0,aft+32.0)*.32)*.83)
                  *smoothstep(-34.,-30.,aft)*(1.0-smoothstep(-24.,-11.,aft));
        float foam = min(1., white+threads+(wake+bow)*uWake*uSpeed*(.33+.9*grain));
        foam *= 1.0-smoothstep(240.,790.,dist);
        color = mix(color,mix(vec3(.29,.36,.36),vec3(.61,.68,.68),holes),foam);
        color += vec3(.19,.25,.35)*uFlash*(.25+fresnel+foam*.31);
        vec3 horizon = ${haze} + vec3(.15,.18,.24)*uFlash;
        color = mix(color,horizon,1.0-exp(-dist*.00355));
        if (uUnder>.5) {
          float lightThrough = pow(clamp(dot(n,-view),0.,1.),1.25);
          color = mix(vec3(.009,.042,.046),vec3(.066,.165,.154),lightThrough*(.8+.2*foam));
        }
        gl_FragColor = vec4(color,1.0);
        ${outputGLSL}
        // Match the sRGB background through the distant underside of the sea,
        // so its mesh boundary disappears even at a grazing camera angle.
        if (uUnder>.5) gl_FragColor.rgb = mix(gl_FragColor.rgb,vec3(23.,54.,57.)/255.,1.-exp(-dist*.024));
      }`
  }));
  water.frustumCulled = false;
  return water;
}

function createSky(uniforms) {
  return new THREE.Mesh(new THREE.SphereGeometry(2500,30,18),new THREE.ShaderMaterial({
    side:THREE.BackSide, depthWrite:false, uniforms,
    vertexShader:`
      varying vec3 vDirection;
      void main() {
        vDirection=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float uTime,uFlash;
      varying vec3 vDirection;
      ${noiseGLSL}
      void main() {
        vec3 ray = normalize(vDirection);
        vec2 drift = vec2(.018,.021)*uTime;
        float above = max(ray.y,0.);
        vec2 uv = ray.xz/(above+.155)*1.65 - drift;
        vec2 warped = uv+(field(uv*.71)-.5)*1.8;
        float deck = cloud(warped);
        float edge = cloud(warped+vec2(.23,.16))-deck;
        float rift = smoothstep(.35,.64,deck+edge*.4);
        vec2 lowUv=ray.xz/(above+.22)*3.76-drift*2.3;
        vec2 turbulent=lowUv+(field(lowUv*.84+15.)-.5)*2.13;
        float billow = cloud(turbulent+deck*1.13);
        float fray = cloud(turbulent*3.2 + vec2(billow*1.64,-billow));
        float scud = smoothstep(.39,.67,.77*billow+.23*fray)*smoothstep(.24,.55,deck);
        vec3 low = mix(vec3(.020,.029,.042),vec3(.122,.144,.16),rift);
        low *= 1.-scud*.63;
        low += vec3(.12,.13,.14)*max(0.,edge)*2.3;
        low += vec3(.013,.016,.018)*(fray-.50)*smoothstep(.14,.46,deck);
        float lightShaft = pow(max(0.,dot(ray,normalize(vec3(-.58,.18,-.81)))),8.0);
        low += lightShaft*vec3(.15,.16,.17)*rift;
        vec2 distant = normalize(ray.xz+vec2(.0001))*5.0-drift*.28;
        float curtain = smoothstep(.44,.74,cloud(distant))*exp(-above*4.7);
        vec3 horizon = ${haze};
        vec3 color = mix(horizon,low,smoothstep(0.0,.15,above));
        color = mix(color,vec3(.08,.107,.13),curtain*.70);
        color += vec3(.23,.29,.40)*uFlash*(.60+.5*rift)*(.8+lightShaft*.3);
        gl_FragColor=vec4(color,1.);
        ${outputGLSL}
      }`
  }));
}
const hullMat = new THREE.MeshStandardMaterial({ color: 0x454e4a, metalness: .54, roughness: .68 });
const deckMat = new THREE.MeshStandardMaterial({ color: 0x3b3b30, metalness: .15, roughness: .87 });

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

// Type VIIC exterior reconstructed in metres from the general arrangement and
// published principal dimensions (uboat.net/types/viic.htm and the Type VIIC
// ship manual at uboatarchive.net/Manual/Manual.htm). Negative Z is forward.
// Stations record Z, half-deck beam, half-hull beam, sheer and keel height.
const hullStations = [
  [-33.55,.01,.02,2.55,2.42], [-32.4,.29,.27,2.43,.20],
  [-31.2,.53,.56,2.27,-.90], [-29.4,.79,.86,2.08,-1.94],
  [-26.2,1.11,1.22,1.78,-2.99], [-22,1.42,1.64,1.49,-3.78],
  [-17,1.68,2.04,1.29,-4.29], [-12,1.86,2.24,1.18,-4.55],
  [-7,1.97,2.35,1.15,-4.73], [2,1.99,2.36,1.14,-4.74],
  [9,1.88,2.30,1.16,-4.68], [15,1.70,2.12,1.22,-4.48],
  [21,1.43,1.73,1.26,-3.92], [26,1.03,1.18,1.25,-3.18],
  [30,.57,.62,1.12,-2.10], [32.35,.23,.26,.82,-.92],
  [33.55,.01,.02,.46,.39]
];

function hullSection(z) {
  const next = hullStations.findIndex(row => row[0] >= z);
  if (next <= 0) return hullStations[next === 0 ? 0 : hullStations.length-1];
  const a = hullStations[next-1], b = hullStations[next];
  const t = (z-a[0])/(b[0]-a[0]);
  return a.map((v,i) => THREE.MathUtils.lerp(v,b[i],t));
}

function platingMap(deck) {
  const canvas=document.createElement('canvas');
  canvas.width=2048;
  canvas.height=deck ? 160 : 128;
  const ctx=canvas.getContext('2d');
  let seed=917;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const {width:w,height:h}=canvas;
  ctx.fillStyle=deck ? '#514c40' : '#81908e';
  ctx.fillRect(0,0,w,h);
  if (deck) {
    for(let y=0;y<h;y+=7) {
      ctx.fillStyle='rgba(14,20,21,.73)';
      ctx.fillRect(0,y,w,1.4);
      for(let x=rand()*70-75;x<w;x+=61+rand()*43) {
        ctx.fillStyle='rgba(199,170,124,'+(.035+rand()*.18)+')';
        ctx.fillRect(x,y+2,76,4);
        ctx.fillStyle='#353732';
        ctx.fillRect(x,y,1,6);
      }
    }
  } else {
    for(let x=8;x<w;x+=64) {
      ctx.fillStyle='rgba(22,34,35,.34)';
      ctx.fillRect(x,0,1.5,h);
      for(let y=5;y<h;y+=10) ctx.fillRect(x+3,y,2,2);
    }
    for(let x=55;x<w-55;x+=27) {
      const z=x/w*67.1-33.55;
      if (Math.abs(z)<4 || (z>19&&z<23)) continue;
      const y=49+Math.sin(z*.25)*4, width=Math.abs(z)>22?12:17;
      ctx.fillStyle='rgba(91,57,36,.37)';
      ctx.fillRect(x+1,y+5,2,15+rand()*20);
      ctx.fillStyle='#273031';
      ctx.fillRect(x,y,width,8);
      ctx.fillStyle='#151c1c';
      ctx.fillRect(x+1,y,width-2,6);
      ctx.fillStyle='rgba(201,205,191,.56)';
      ctx.fillRect(x+1,y+8,width-2,1.5);
    }
    ctx.fillStyle='rgba(40,43,41,.40)';
    ctx.fillRect(0,h-13,w,13);
  }
  for(let i=0;i<7000;i++) {
    ctx.fillStyle=i%3?'rgba(30,32,25,.08)':'rgba(235,224,184,.09)';
    ctx.fillRect(rand()*w,rand()*h,1+rand()*(deck?15:5),1+rand()*2);
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function submarine() {
  const group=new THREE.Group();
  group.name='Type VIIC';
  const steel=new THREE.MeshStandardMaterial({color:0x83918f,roughness:.63,metalness:.32,side:THREE.DoubleSide});
  const darkSteel=new THREE.MeshStandardMaterial({color:0x374243,roughness:.60,metalness:.37,side:THREE.DoubleSide});
  const black=new THREE.MeshStandardMaterial({color:0x252d2c,roughness:.82,metalness:.17});
  const alloy=new THREE.MeshStandardMaterial({color:0xaca68a,metalness:.45,roughness:.46});
  const deck=new THREE.MeshStandardMaterial({map:platingMap(true),roughness:.86,side:THREE.DoubleSide});
  const casing=new THREE.MeshStandardMaterial({map:platingMap(false),roughness:.70,metalness:.24,side:THREE.DoubleSide});
  const platform=new THREE.MeshStandardMaterial({color:0x4e5250,metalness:.25,roughness:.78,side:THREE.DoubleSide});

  // Loft connected strips through shared stations. The lower hull has a full
  // rounded bilge, whereas the free-flooding casing has nearly vertical sides.
  function loft(sections,points,material) {
    const pos=[],uv=[],idx=[];
    for(let i=0;i<sections.length;i++) {
      const section=sections[i], ring=points(section);
      for(let j=0;j<ring.length;j++) {
        pos.push(ring[j][0],ring[j][1],section[0]);
        uv.push((section[0]-sections[0][0])/(sections.at(-1)[0]-sections[0][0]),j/(ring.length-1));
        if(i&&j) {
          const d=i*ring.length+j;
          idx.push(d-ring.length-1,d-1,d,d-ring.length-1,d,d-ring.length);
        }
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return add(group,g,material,0,0,0);
  }
  const chine=(deckY,keel)=>deckY-Math.min(1.02,(deckY-keel)*.27);
  loft(hullStations,([,w,,y])=>[[-w,y],[0,y+.034],[w,y]],deck);
  for(const side of [-1,1]) {
    loft(hullStations,([,w,b,y,k])=>[[side*b,chine(y,k)],[side*w,y]],casing);
    loft(hullStations,([,,b,y,k])=>{
      const top=chine(y,k), ring=[];
      for(let i=0;i<=14;i++) {
        const a=i/14*Math.PI*.5;
        ring.push([side*b*Math.cos(a),top+(k-top)*Math.sin(a)]);
      }
      return ring;
    },darkSteel);
    const tanks=[[-18.7,.04],[-16,.40],[-12,.72],[-7,.97],[0,1],[7,.92],[12,.66],[16,.30],[17.7,.025]];
    loft(tanks,([z,w])=>{
      const ring=[];
      for(let i=0;i<=24;i++) {
        const a=i/24*Math.PI*2;
        ring.push([side*(1.48+.24*w+1.38*w*Math.cos(a)),-.93+1.15*w*Math.sin(a)]);
      }
      return ring;
    },darkSteel);
  }

  // Plan contours for the sail and bridge are upright, with a solid forward
  // windshield and low open rails enclosing the aft lookout platform.
  function deckPlate(contour,base,height,material) {
    const outline=new THREE.Shape(contour.map(([x,z])=>new THREE.Vector2(x,-z)));
    const g=new THREE.ExtrudeGeometry(outline,{depth:height,bevelEnabled:false});
    g.rotateX(-Math.PI/2);
    return add(group,g,material,0,base,0);
  }
  const sail=[[-.13,-4.75],[-.72,-4.35],[-1.08,-3.50],[-1.24,-1.1],[-1.18,1.8],[-.83,3.54],[-.32,4.84],
    [.32,4.84],[.83,3.54],[1.18,1.8],[1.24,-1.1],[1.08,-3.50],[.72,-4.35],[.13,-4.75]];
  deckPlate(sail,1.10,2.48,steel);
  const bridge=[[-.22,-4.35],[-.92,-3.95],[-1.37,-3.04],[-1.45,-1.9],[-1.43,.05],[-1.25,1.02],
    [-1.46,2.20],[-1.54,3.03],[-1.36,3.81],[-.91,4.39],[0,4.70],
    [.91,4.39],[1.36,3.81],[1.54,3.03],[1.46,2.20],[1.25,1.02],[1.43,.05],[1.45,-1.9],
    [1.37,-3.04],[.92,-3.95],[.22,-4.35]];
  deckPlate(bridge,3.54,.16,platform);
  const coaming=[...bridge.slice(14),...bridge.slice(0,6)];
  const outer=coaming.map(([x,z])=>[x,4.74,z]);
  const inner=coaming.map(([x,z])=>[x*.934,z*.977]);
  deckPlate([...coaming,...inner.reverse()],3.68,1.06,steel);
  for(let i=1;i<coaming.length;i++) rod(group,steel,outer[i-1],outer[i],.057);
  const lookout=bridge.slice(5,16);
  for(let i=0;i<lookout.length;i++) {
    const [x,z]=lookout[i];
    rod(group,steel,[x,3.67,z],[x,4.64,z],.042);
    if(i) for(const y of [4.16,4.63]) rod(group,steel,[lookout[i-1][0],y,lookout[i-1][1]],[x,y,z],.034);
  }
  for(const [z,h] of [[-2.13,7.65],[-.63,7.03]]) {
    rod(group,steel,[0,3.70,z],[0,5.13,z],.205);
    rod(group,alloy,[0,5.03,z],[0,h-.22,z],.092);
    rod(group,black,[0,h-.26,z],[0,h,z-.11],.12);
  }
  for(const side of [-1,1]) {
    for(let i=0;i<5;i++) box(group,black,side*1.236,2.87,-1.47+i*.38,.035,.21,.22);
    const lens=new THREE.MeshStandardMaterial({
      color:0xffffff,emissive:side<0?0xe14b38:0x559a68,emissiveIntensity:.85,roughness:.32
    });
    box(group,darkSteel,side*1.44,4.29,-1.75,.16,.29,.46);
    box(group,lens,side*1.53,4.27,-1.75,.046,.13,.25);
    for(let i=0;i<5;i++) rod(group,steel,[side*1.28,1.53+i*.38,.67],[side*1.28,1.53+i*.38,1.02],.037);
    for(const [start,end] of [[-21,-7],[5.6,14.6]]) {
      let previous;
      for(let z=start;z<=end;z+=2.0) {
        const [,w,,y]=hullSection(z), x=side*(w-.19);
        const top=[x,y+.75,z];
        rod(group,darkSteel,[x,y,z],top,.033);
        if(previous) rod(group,darkSteel,previous,top,.023);
        previous=top;
      }
    }
    // Aerials terminate on the bridge fairlead and a deck insulator at each end.
    for(const end of [-29.8,27.2]) {
      const [,w,,y]=hullSection(end);
      const start=end<0 ? [side*1.37,4.74,-3.04] : [side*1.36,4.63,3.81];
      const endPoint=[side*w*.54,y+.39,end];
      const middle=[(start[0]+endPoint[0])*.5,(start[1]+endPoint[1])*.5-.36,(start[2]+end)*.5];
      rod(group,black,start,middle,.024);
      rod(group,black,middle,endPoint,.024);
      rod(group,steel,[endPoint[0],y,end],endPoint,.055);
    }
    rod(group,darkSteel,[side*1.42,-2.91,19.0],[side*1.48,-3.03,27.5],.12);
    const hub=[side*1.48,-3.03,27.6];
    rod(group,alloy,[hub[0],hub[1],27.32],[hub[0],hub[1],27.94],.21);
    for(let j=0;j<3;j++) {
      const a=j*2*Math.PI/3;
      const blade=add(group,new THREE.SphereGeometry(1,12,8),alloy,hub[0]+.58*Math.cos(a),hub[1]+.58*Math.sin(a),27.68);
      blade.rotation.set(.32*side,0,a+.35,'ZYX');
      blade.scale.set(.65,.245,.065);
    }
    const rudder=add(group,new THREE.SphereGeometry(1,18,12),darkSteel,side*.90,-2.42,29.13);
    rudder.scale.set(.11,1.46,1.08);
    const sternPlane=add(group,new THREE.SphereGeometry(1,18,8),darkSteel,side*1.54,-2.08,25.63);
    sternPlane.scale.set(1.44,.109,1.0);
    const forwardPlane=add(group,new THREE.SphereGeometry(1,18,8),darkSteel,side*1.69,-1.87,-24.73);
    forwardPlane.scale.set(1.37,.095,.85);
  }
  for(const z of [-20.4,-8.7,8.1,17.8,24.4]) {
    const [,w,,y]=hullSection(z);
    const hatch=add(group,new THREE.CylinderGeometry(.59,.65,.085,28),darkSteel,0,y+.085,z);
    hatch.scale.x=Math.min(1,w);
    const seam=add(group,new THREE.TorusGeometry(.49,.027,6,26),steel,0,y+.137,z);
    seam.rotation.x=-Math.PI/2;
  }
  for(const z of [-26,-12.5,18.9,26.9]) {
    const [,w,,y]=hullSection(z);
    for(const s of [-1,1]) rod(group,black,[s*w*.56,y,z],[s*w*.56,y+.28,z],.111);
  }

  // Group fixed fittings into material batches so guardrails, screws and deck
  // furniture do not submit a draw call per component in the exterior view.
  const partsByMaterial=new Map();
  for(const part of group.children) {
    part.updateMatrix();
    const geometry=part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    geometry.applyMatrix4(part.matrix);
    if (!partsByMaterial.has(part.material)) partsByMaterial.set(part.material,[]);
    partsByMaterial.get(part.material).push(geometry);
    part.geometry.dispose();
  }
  group.clear();
  for(const [material,parts] of partsByMaterial) {
    add(group,mergeGeometries(parts),material,0,0,0);
    for(const part of parts) part.dispose();
  }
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

function rain(uniforms) {
  const count = 3700;
  const positions = new Float32Array(count*6);
  const ends = new Float32Array(count*2);
  for (let i=0; i<count; i++) {
    const x = Math.random()*112, y = Math.random()*44, z = Math.random()*112;
    positions.set([x,y,z,x,y,z],6*i);
    ends[2*i+1] = 1;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('end',new THREE.BufferAttribute(ends,1));
  const streaks = new THREE.LineSegments(geometry,new THREE.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false,
    vertexShader:`
      uniform float uTime;
      attribute float end;
      varying float vAlpha;
      ${waveGLSL}
      void main() {
        // Wrap against a fixed world-space lattice. Looking around or sailing
        // through it changes the parallax without towing the rain volume.
        vec3 span=vec3(112.,44.,112.);
        vec3 velocity=vec3(13.7,-24.8,15.0);
        float gust=sin(uTime*.43);
        vec3 head=position+velocity*uTime+vec3(gust*2.1,0.,gust*2.3);
        head=cameraPosition+mod(head-cameraPosition+span*.5,span)-span*.5;
        vec3 drop=head+(velocity+vec3(gust*.9,0.,gust*1.0))*(end-.5)*.029;
        float wet=drop.y-seaSurface(drop.xz,uTime).x;
        vec4 eye=viewMatrix*vec4(drop,1.);
        vAlpha=smoothstep(-.08,.27,wet)*smoothstep(1.4,4.0,-eye.z)
              *(1.-smoothstep(41.,70.,length(eye.xyz)))*(.64+.36*end);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying float vAlpha;
      uniform float uFlash;
      void main(){
        gl_FragColor=vec4(vec3(.34,.43,.49)+uFlash*.2,vAlpha*.34);
        ${outputGLSL}
      }`
  }));
  streaks.frustumCulled=false;
  streaks.renderOrder=4;
  return streaks;
}

function spindrift(uniforms) {
  const positions=[];
  for (let z=0; z<35; z++) {
    for (let x=0; x<35; x++) positions.push(x,0,z);
  }
  const grid=new THREE.BufferGeometry();
  grid.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  const spray=new THREE.Points(grid,new THREE.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      uniform float uTime,uProjectionScale,uWake,uSpeed;
      uniform vec2 uBoat,uForward;
      varying float vAlpha,vRandom;
      ${waveGLSL}
      ${noiseGLSL}
      void main() {
        const float spacing=3.6, width=35.;
        vec2 cell=floor(cameraPosition.xz/spacing);
        cell+=mod(position.xz-cell+floor(width*.5),width)-floor(width*.5);
        vec2 random=field(cell*1.03);
        float t=fract(uTime*(.51+random.x*.16)+random.y);
        vec2 start=(cell+random)*spacing;
        vec4 wave=seaSurface(start,uTime-t*1.4);
        float breaking=smoothstep(.21,.64,wave.w-.18*dot(wave.yz,vec2(.66,.75)));
        vec2 rel=start-uBoat;
        float fore=dot(rel,uForward);
        float beam=abs(dot(rel,vec2(-uForward.y,uForward.x)));
        float bow=smoothstep(17.,28.,fore)*(1.-smoothstep(30.,35.,fore))*(1.-smoothstep(2.,4.6,beam))*uWake*uSpeed;
        float strength=max(breaking,bow);
        vec2 blown=start+t*vec2(4.0,4.6);
        vec3 point=vec3(blown.x,wave.x+.22+sin(t*2.50)*(1.65+bow*1.7)+t*.35,blown.y);
        vec4 eye=viewMatrix*vec4(point,1.);
        vAlpha=strength*sin(t*3.14159)*smoothstep(2.,9.,-eye.z)
              *(1.-smoothstep(38.,68.,length(eye.xyz)));
        vRandom=random.y;
        gl_PointSize=clamp(uProjectionScale*(1.35+t*2.5)/max(1.,-eye.z),1.,82.);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform float uFlash;
      varying float vAlpha,vRandom;
      ${noiseGLSL}
      void main() {
        vec2 uv=gl_PointCoord-.5;
        float shape=1.-smoothstep(.07,.51,length(uv*vec2(1.0,1.2)));
        float texture=field(uv*7.+vRandom*84.).x;
        gl_FragColor=vec4(vec3(.37,.45,.46)+uFlash*.18,shape*vAlpha*(.07+.22*texture));
        ${outputGLSL}
      }`
  }));
  spray.frustumCulled=false;
  spray.renderOrder=3;
  return spray;
}
function lightning() {
  const points = [[0,0,0],[13,-42,0],[-1,-71,0],[25,-113,0],[20,-139,0],[39,-169,0],[32,-205,0],[42,-68,0],[53,-90,0],[63,-113,0]];
  const indices = [0,1,1,2,2,3,3,4,4,5,5,6,1,7,7,8,8,9];
  const geometry = new THREE.BufferGeometry().setFromPoints(points.map(point => new THREE.Vector3(...point)));
  geometry.setIndex(indices);
  return new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({
    color:0xe6efff,transparent:true,opacity:0,depthWrite:false,
    fog:false,toneMapped:false,blending:THREE.AdditiveBlending
  }));
}

export function buildOcean(contact) {
  const scene=new THREE.Scene();
  const submergedFog=new THREE.FogExp2(0x173639,.018);
  const seaFog=new THREE.FogExp2(0x677881,.0041);
  const uniforms={
    uTime:{value:0},uFlash:{value:0},uUnder:{value:0},uWake:{value:0},uSpeed:{value:0},
    uBoat:{value:new THREE.Vector2()},uForward:{value:new THREE.Vector2()},
    uNoise:{value:weatherNoise()},uProjectionScale:{value:900}
  };
  const water=createWater(uniforms);
  const sky=createSky(uniforms);
  sky.renderOrder=-1;
  const boat=new THREE.Group();
  const fallback=submarine();
  boat.add(fallback);
  const lifeboat=raft();
  const streaks=rain(uniforms);
  const spray=spindrift(uniforms);
  const bolt=lightning();
  const ambient=new THREE.HemisphereLight(0xb9d1df,0x636457,1.85);
  const key=new THREE.DirectionalLight(0xe8ebdb,1.29);
  key.position.set(-26,18,-36);
  const strikeLight=new THREE.DirectionalLight(0xb6cfff,0);
  strikeLight.position.set(-280,180,-540);
  scene.add(water,sky,boat,lifeboat,streaks,spray,bolt,ambient,key,strikeLight);

  // The model root uses metres, origin on its design waterline, and bow along -Z.
  function setBoatModel(model) {
    boat.clear();
    boat.add(model);
  }

  function update(state,camera,time,under,scope) {
    const heading=state.heading*Math.PI/180;
    const pose=boatPose(state,time);
    const weather=stormAt(time);
    uniforms.uTime.value=time;
    uniforms.uFlash.value=under ? 0 : weather.flash;
    uniforms.uUnder.value=Number(under);
    uniforms.uWake.value=Math.exp(-state.depth*.30);
    uniforms.uBoat.value.set(state.x,state.z);
    uniforms.uForward.value.set(Math.sin(heading),-Math.cos(heading));
    uniforms.uSpeed.value=Math.min(1,state.speed/12);
    uniforms.uProjectionScale.value=.5*window.innerHeight*Math.min(window.devicePixelRatio||1,1.5)/Math.tan(camera.fov*Math.PI/360);
    // Snap the fine central patch to world coordinates to avoid surface crawl.
    water.position.set(Math.round(camera.position.x/3)*3,0,Math.round(camera.position.z/3)*3);
    sky.position.copy(camera.position);
    boat.position.set(state.x,pose.y,state.z);
    boat.rotation.set(pose.pitch,-heading,pose.roll,'YXZ');
    boat.visible=!scope;
    lifeboat.visible=state.stage>=3;
    if (lifeboat.visible) {
      const raftHeading=.76;
      const raftPose=floatingPose(contact.x,contact.z,raftHeading,0,time,4.6,2.8,.12);
      lifeboat.position.set(contact.x,raftPose.y,contact.z);
      lifeboat.rotation.set(raftPose.pitch,-raftHeading,raftPose.roll,'YXZ');
    }
    sky.visible=streaks.visible=spray.visible=!under;
    if (under) submergedFog.density=.018+.007*THREE.MathUtils.smoothstep(-camera.position.y,3,110);
    scene.fog=under ? submergedFog : seaFog;
    scene.background=scene.fog.color;
    ambient.color.setHex(under ? 0x7ab3ad : 0xb9d1df);
    ambient.intensity=under ? 1.42 : 1.85;
    key.intensity=under ? .50 : 1.29;
    strikeLight.intensity=under ? 0 : weather.flash*4.1;
    const azimuth=.32+Math.sin(weather.strike*4.15)*.83;
    bolt.position.set(state.x-635*Math.sin(azimuth),245,state.z-635*Math.cos(azimuth));
    bolt.rotation.y=azimuth;
    bolt.visible=!under && weather.age<.61;
    bolt.material.opacity=Math.min(1,weather.flash*1.17);
  }

  return {scene,update,waterHeight,boatPose,stormAt,setBoatModel};
}
