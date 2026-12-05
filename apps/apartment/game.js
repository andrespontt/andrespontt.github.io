import * as THREE from 'three';
import {buildWorld} from './world.js';
import {animateCharacter} from './characters.js';
import {createState,movePlayer,roomAt} from './simulation.js';
import {updateClown,updateGuards,isProtected,rainSettings,hasClearPath,isIndoors} from './simulation.js';

const $=id=>document.getElementById(id);
const state=createState(), keys=new Set();
const canvas=$('scene');
let renderer,world,camera,scene,moon,aimed=null,last=0,drag=null,stickId=null,lookId=null;
let touchX=0,touchZ=0,audio=null,soundOn=true,rainGain=null,rainFilter=null,held=null,mist=null;
const ray=new THREE.Raycaster(),forward=new THREE.Vector3(),delta=new THREE.Vector3();
let intro=null,lookSensitivity=1,objectiveTime=0,lastObjective="",captionParts=[];
try{lookSensitivity=Math.max(.5,Math.min(2,Number(localStorage.getItem("apartment-sensitivity"))||1));}catch{}
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
function fail(message){$('error-message').textContent=message;$('error').hidden=false;}
function caption(message){
  captionParts=[];let phrase='';for(const word of message.split(' ')){if((phrase+' '+word).length>68){captionParts.push(phrase);phrase=word;}else phrase+=(phrase?' ':'')+word;}if(phrase)captionParts.push(phrase);
  state.captionTime=state.captionDuration=Math.max(5.5,captionParts.length*2.7);$('caption').textContent=captionParts[0]||'';$('caption').classList.add('show');
}
function clearInput(){keys.clear();touchX=0;touchZ=0;drag=null;stickId=null;lookId=null;$('knob').style.transform='';}
function pause(){if(intro?.active){finishIntro();return;}if(!state.playing){stopAudio();return;}state.playing=false;clearInput();document.exitPointerLock?.();document.body.classList.remove('playing');$('hud').hidden=true;$('menu').hidden=true;$('menu-footer').hidden=true;$('pause-panel').hidden=false;$('pause-objective').textContent=$('objective').textContent;stopAudio();$('resume').focus();}
function giveOrder(escort){state.escort=escort;start();say(escort?'escort':'hold');}
function endRun(){
  state.playing=false;clearInput();stopAudio();document.exitPointerLock?.();
  document.body.classList.remove('playing');$('hud').hidden=true;$('menu').hidden=true;$('menu-footer').hidden=true;
  $('caught').hidden=false;$('retry').focus();
}
function start(){
  if(state.caught)return;
  const firstStart=!state.started;
  $('pause-panel').hidden=true;$('guard-panel').hidden=true;$('restart-confirm').hidden=true;
  state.playing=true;state.started=true;$('menu').hidden=true;$('hud').hidden=false;$('menu-footer').hidden=true;
  document.body.classList.add('playing');last=performance.now();if(soundOn)ensureAudio();
  if(!matchMedia('(pointer: coarse), (max-width:900px)').matches){
    try{const request=canvas.requestPointerLock?.();request?.catch(()=>caption('Drag to look. WASD to move. E to interact.'));}
    catch{caption('Drag to look. WASD to move. E to interact.');}
  }
  if(firstStart)caption('You’re home. The guards are at the front door.');
}
// AUDIO START: prepared samples need no network or decoding during the Enter tap.
const rainSamples=new Float32Array(22050*2);
for(let i=0;i<rainSamples.length;i++)rainSamples[i]=Math.random()*2-1;
let musicGain=null,musicFilter=null,musicNextTime=0,musicStep=0,activeVoice=null,pendingDialogue=null,hasGreeted=false;
let scoreGain=null,scoreNextTime=0,scoreStep=0;
let cinemaGain=null,cinemaNextTime=0,cinemaStep=0;
let masterGain=null,audioWanted=false,audioPending=false,audioFailed=false,audioAttempt=0;
try{soundOn=localStorage.getItem('apartment-sound')!=='off';}catch{}
function updateSoundUI(){
  const running=audio?.state==='running'&&audioWanted&&!audioFailed;
  const label=audioPending?'Starting…':running?'🔊':audioFailed?'Retry sound':'Enable sound';
  for(const id of ['sound','hud-sound','intro-sound','pause-sound']){
    const button=$(id);if(!button)continue;
    button.textContent=id==='pause-sound'?(soundOn?'Sound: on':'Sound: off'):label;
    button.setAttribute('aria-pressed',String(soundOn));
    button.setAttribute('aria-label',id==='pause-sound'?(soundOn?'Mute sound':'Enable sound'):!soundOn?'Enable sound':running?'Mute sound':'Enable sound');
  }
}
function stopAudio(){
  audioWanted=false;audioAttempt++;audioPending=false;cancelVoice();musicNextTime=0;scoreNextTime=0;cinemaNextTime=0;
  if(masterGain&&audio)masterGain.gain.setValueAtTime(0,audio.currentTime);
  if(audio&&audio.state!=='closed')audio.suspend().catch(()=>{});
  updateSoundUI();
}
function ensureAudio(){
  if(!soundOn||audioPending)return;
  audioWanted=true;
  try{
    // A failed or interrupted iOS context can require replacement on a new tap.
    if(audio&&(audioFailed||audio.state==='interrupted'||audio.state==='closed')){
      audio.onstatechange=null;
      if(audio.state!=='closed')audio.close().catch(()=>{});
      audio=null;
    }
    if(!audio){
      const Context=window.AudioContext||window.webkitAudioContext;
      if(!Context)throw new Error('Web Audio unavailable');
      try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}
      audio=new Context();musicNextTime=0;musicStep=0;scoreNextTime=0;scoreStep=0;cinemaNextTime=0;cinemaStep=0;cancelVoice();
      masterGain=audio.createGain();masterGain.gain.value=0;masterGain.connect(audio.destination);
      const buffer=audio.createBuffer(1,rainSamples.length,22050);
      buffer.getChannelData(0).set(rainSamples);
      const source=audio.createBufferSource();source.buffer=buffer;source.loop=true;
      const filter=audio.createBiquadFilter();rainFilter=filter;filter.type='lowpass';filter.frequency.value=550;
      rainGain=audio.createGain();rainGain.gain.value=.018;
      source.connect(filter).connect(rainGain).connect(masterGain);source.start();
      cinemaGain=audio.createGain();cinemaGain.gain.value=0;cinemaGain.connect(masterGain);
      scoreGain=audio.createGain();scoreGain.gain.value=0;scoreGain.connect(masterGain);
      musicGain=audio.createGain();musicGain.gain.value=0;
      musicFilter=audio.createBiquadFilter();musicFilter.type='lowpass';musicFilter.frequency.value=750;
      musicFilter.connect(musicGain).connect(masterGain);
      prepareVoices(audio);
      audio.onstatechange=()=>updateSoundUI();
    }
    const context=audio,attempt=++audioAttempt;
    audioFailed=false;audioPending=true;updateSoundUI();
    // Call resume synchronously inside the user's click, before any await.
    const resume=context.resume();
    const timeout=setTimeout(()=>{
      if(attempt!==audioAttempt)return;
      audioAttempt++;audioPending=false;audioFailed=true;updateSoundUI();
    },2000);
    Promise.resolve(resume).then(()=>{
      clearTimeout(timeout);
      if(attempt!==audioAttempt||context!==audio||!audioWanted||!soundOn)return;
      audioPending=false;audioFailed=context.state!=='running';
      if(!audioFailed){masterGain.gain.setValueAtTime(1,context.currentTime);tone(523.25,.15,.025);if(pendingDialogue)playDialogue(pendingDialogue.id);}
      updateSoundUI();
    }).catch(()=>{
      clearTimeout(timeout);
      if(attempt!==audioAttempt)return;
      audioPending=false;audioFailed=true;updateSoundUI();
    });
  }catch{
    audioPending=false;audioFailed=true;updateSoundUI();
    caption('Sound couldn’t start. Tap the sound button to try again.');
  }
}
function toggleSound(){
  if(soundOn&&(audioPending||(audioWanted&&audio?.state==='running'&&!audioFailed))){soundOn=false;stopAudio();}
  else{soundOn=true;ensureAudio();}
  try{localStorage.setItem('apartment-sound',soundOn?'on':'off');}catch{}
  updateSoundUI();
}
function tone(frequency,duration=.2,volume=.025,type='sine',output=masterGain,when=audio?.currentTime){
  if(!soundOn||!audioWanted||!audio||audio.state!=='running'||audioFailed)return;
  const o=audio.createOscillator(),g=audio.createGain();
  o.type=type;o.frequency.value=frequency;
  g.gain.setValueAtTime(volume,when);g.gain.exponentialRampToValueAtTime(.0001,when+duration);
  o.connect(g).connect(output);o.onended=()=>{o.disconnect();g.disconnect();};o.start(when);o.stop(when+duration);
}
const dialogue={
  welcome:['BODYGUARD',"Evening. We're watching the street. Stay inside if you hear that music."],
  escort:['BODYGUARD',"We'll cover you outside. Stay close."],
  hold:['BODYGUARD',"We'll hold the entrance. He's not getting inside."],
  warning:['BODYGUARD','Back off. This family is under our protection.'],
  incoming:['DISPATCH','Backup is on the way. Stay with your guards.'],
  waiting:['DISPATCH','The team is approaching. Hold tight.'],
  secure:['SECURITY',"Perimeter secure. He won't be back tonight. Make yourself at home."],
};
const introBeats=[
  {
    "id": "story-pushy-01",
    "speaker": "NARRATOR",
    "title": "A birthday booking.",
    "chapter": "THE BOOKING",
    "line": "For your son's birthday, you called a local clown service.",
    "from": [
      2,
      1.8,
      0.5
    ],
    "to": [
      2.6,
      1.5,
      -0.1
    ],
    "look": [
      3.8,
      1.15,
      -1.7
    ]
  },
  {
    "id": "story-pushy-02",
    "speaker": "NARRATOR",
    "title": "He knew your address.",
    "chapter": "THE CALL",
    "line": "The clown was pushy. Strange. He knew your address before you gave it to him.",
    "from": [
      1.6,
      1.65,
      3.4
    ],
    "to": [
      2.3,
      1.4,
      3.9
    ],
    "look": [
      3.2,
      1.2,
      4.9
    ]
  },
  {
    "id": "story-pushy-03",
    "speaker": "YOU",
    "title": "Booking canceled.",
    "chapter": "THE CANCELLATION",
    "line": "Something felt wrong. You told him the booking was canceled.",
    "from": [
      3.4,
      1.8,
      3.1
    ],
    "to": [
      3.4,
      1.5,
      3.6
    ],
    "look": [
      3.2,
      1.2,
      4.9
    ]
  },
  {
    "id": "story-pushy-04",
    "speaker": "THE CLOWN",
    "title": "Too late.",
    "chapter": "THE ANSWER",
    "line": "Too late.",
    "from": [
      -4,
      1.8,
      11.4
    ],
    "to": [
      -4,
      1.75,
      12.4
    ],
    "look": [
      -4,
      1.65,
      15
    ]
  },
  {
    "id": "story-pushy-05",
    "speaker": "NARRATOR",
    "title": "Nobody gets inside.",
    "chapter": "THE GUARDS",
    "line": "You hired two bodyguards and stationed them at the entrance. The clown would not be allowed inside.",
    "from": [
      1,
      2.4,
      14
    ],
    "to": [
      1,
      2.1,
      13
    ],
    "look": [
      1,
      1.2,
      7
    ]
  },
  {
    "id": "story-pushy-06",
    "speaker": "NARRATOR",
    "title": "Then the music started.",
    "chapter": "THAT NIGHT",
    "line": "That night, the circus music started outside your house.",
    "from": [
      -5.4,
      1.8,
      -0.1
    ],
    "to": [
      -4.6,
      1.7,
      0.2
    ],
    "look": [
      -2.4,
      1.55,
      6
    ]
  }
];
for(const beat of introBeats)dialogue[beat.id]=[beat.speaker,beat.line];
const tauntLines=[
  "One little step. One little smile.",
  "Come closer. The best jokes are whispered.",
  "Your bodyguards cannot laugh for you.",
  "The rain is lovely. Come dance in it.",
  "You canceled the party. Not the fun.",
  "Knock, knock. Your turn to come out.",
  "I saved you a front row seat.",
  "Just to the curb. I promise a good punchline.",
  "All those windows. Such a shy audience.",
  "Come on out. Make an old clown smile.",
  "The door is open. That must be my invitation.",
  "One step past the suits. There you are.",
  "You look braver from across the street.",
  "No tickets needed. Just a little courage.",
  "I brought the music. You bring the applause.",
  "Why watch the show when you can be in it?",
  "Peekaboo. I can wait longer than you.",
  "Big house. Tiny little steps.",
  "Let the serious men rest. Come play.",
  "It is only rain. What are you really afraid of?",
  "I know a shortcut to the grand finale.",
  "Come closer. This trick needs a volunteer.",
  "Smile for me. No, a little closer.",
  "The sidewalk is our stage tonight.",
  "Last call for the bravest guest."
];
const tauntIds=tauntLines.map((line,i)=>'taunt-'+String(i+1).padStart(2,'0'));
for(let i=0;i<tauntIds.length;i++)dialogue[tauntIds[i]]=['THE CLOWN',tauntLines[i]];
let activeVoiceId=null,tauntWait=9,lastTaunt=null;
const dialogueQueue=[],tauntBag=[];
const isTaunt=id=>id?.startsWith('taunt-');
const voiceBuffers=new Map();
// Decode each clip as soon as its own request finishes; a slow taunt download
// must never hold up an already-loaded guard line.
const voiceDownloads=new Map(Object.keys(dialogue).map(id=>[id,(async()=>{
  try{
    const response=await fetch(`apartment/voices/${id}.wav`);
    if(!response.ok)throw new Error(`Voice ${id}: ${response.status}`);
    return await response.arrayBuffer();
  }catch(error){console.warn('Dialogue could not preload:',error);return null;}
})()]));
async function prepareVoices(context){
  voiceBuffers.clear();
  await Promise.all([...voiceDownloads].map(async([id,download])=>{
    try{
      const bytes=await download;
      if(!bytes||context!==audio)return;
      const buffer=await context.decodeAudioData(bytes.slice(0));
      if(context!==audio)return;
      voiceBuffers.set(id,buffer);
      if(pendingDialogue?.id===id)playDialogue(id);
    }catch(error){console.warn('Dialogue could not decode:',error);}
  }));
}
function cancelVoice(clearQueue=true){
  pendingDialogue=null;activeVoiceId=null;
  if(clearQueue)dialogueQueue.length=0;
  if(activeVoice){activeVoice.onended=null;try{activeVoice.stop();}catch{}activeVoice.disconnect();activeVoice=null;}
}
function playDialogue(id){
  if(!soundOn||!audioWanted||!audio||audio.state!=='running')return;
  if(activeVoice)return;
  if(pendingDialogue&&pendingDialogue.expires<Date.now()){pendingDialogue=null;return;}
  const buffer=voiceBuffers.get(id);
  if(!buffer){pendingDialogue={id,expires:Date.now()+10000};return;}
  pendingDialogue=null;
  const [speaker,line]=dialogue[id];caption(`${speaker}: ${line}`);
  const source=audio.createBufferSource();source.buffer=buffer;
  // A brighter voice with a modest pitch lift; guards retain their normal voice.
  source.playbackRate.value=dialogue[id][0]==='THE CLOWN'?1.08:1;
  source.connect(masterGain);activeVoice=source;activeVoiceId=id;
  source.onended=()=>{
    source.disconnect();
    if(activeVoice!==source)return;
    activeVoice=null;activeVoiceId=null;
    tauntWait=Math.max(tauntWait,5);
    const next=dialogueQueue.shift();if(next)say(next);
  };
  state.captionTime=state.captionDuration=Math.max(state.captionTime,buffer.duration/source.playbackRate.value+.5);source.start();
}
function say(id){
  if(pendingDialogue?.expires<Date.now())pendingDialogue=null;
  const clown=isTaunt(id);
  // Background taunts never interrupt or queue in front of important dialogue.
  if(clown&&(activeVoice||pendingDialogue||dialogueQueue.length))return false;
  if(!clown){
    if(isTaunt(activeVoiceId)||isTaunt(pendingDialogue?.id))cancelVoice(false);
    if(activeVoice||pendingDialogue){
      if(activeVoiceId!==id&&pendingDialogue?.id!==id&&!dialogueQueue.includes(id)&&dialogueQueue.length<3)dialogueQueue.push(id);
      return true;
    }
  }
  const [speaker,line]=dialogue[id];caption(`${speaker}: ${line}`);
  if(!soundOn)return true;
  if(audio?.state!=='running')ensureAudio();
  pendingDialogue={id,expires:Date.now()+10000};playDialogue(id);
  return true;
}
function updateTaunts(dt){
  if(pendingDialogue?.expires<Date.now()){
    pendingDialogue=null;
    const next=dialogueQueue.shift();if(next)say(next);
  }
  const c=state.clown;
  if(['flee','blocked','stunned','gone','caught'].includes(c.mode)){
    if(isTaunt(activeVoiceId)||isTaunt(pendingDialogue?.id))cancelVoice(false);
    tauntWait=Math.max(tauntWait,7);return;
  }
  if(!soundOn||!audioWanted||audio?.state!=='running')return;
  if(activeVoice||pendingDialogue||dialogueQueue.length||state.captionTime>0)return;
  const p=state.player;
  const nearDoor=Math.hypot(p.x-1,p.z-6)<4.5;
  const nearClown=p.z>6&&Math.hypot(p.x-c.x,p.z-c.z)<13;
  if(!nearDoor&&!nearClown)return;
  tauntWait-=dt;
  if(tauntWait>0)return;
  if(!tauntBag.length){
    tauntBag.push(...tauntIds);
    for(let i=tauntBag.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[tauntBag[i],tauntBag[j]]=[tauntBag[j],tauntBag[i]];}
    if(tauntBag.at(-1)===lastTaunt)[tauntBag[0],tauntBag[tauntBag.length-1]]=[tauntBag.at(-1),tauntBag[0]];
  }
  const id=tauntBag.pop();
  if(say(id)){lastTaunt=id;tauntWait=12+Math.random()*8;}
}
// An original minor-key calliope waltz. Schedule ahead on the audio clock so
// frame-rate dips cannot skip notes. Door distance controls gain and filtering.
const circusMelody=[69,72,76,75,72,71,69,64,68,71,74,72,69,72,77,76,72,71,68,71,76,74,71,68];
function musicSettings(player,doorOpen){
  const near=Math.max(0,1-Math.hypot(player.x-1,player.z-6)/7);
  const outside=player.z>6;
  return {gain:outside?.72:.04+near*(doorOpen?.62:.42),cutoff:outside?5200:doorOpen?3200:650+near*900};
}
function updateMusic(player,doorOpen,present){
  if(!soundOn||!audioWanted||!audio||audio.state!=='running'||!musicGain)return;
  const settings=musicSettings(player,doorOpen);
  musicGain.gain.setTargetAtTime(present?settings.gain*(activeVoice?.22:1):0,audio.currentTime,.22);
  musicFilter.frequency.setTargetAtTime(settings.cutoff,audio.currentTime,.22);
  if(!present){musicNextTime=0;return;}
  if(musicNextTime<audio.currentTime)musicNextTime=audio.currentTime;
  while(musicNextTime<audio.currentTime+.12){
    const index=musicStep%circusMelody.length;
    const hz=440*2**((circusMelody[index]-69)/12);
    tone(hz,.27,.11,'triangle',musicFilter,musicNextTime);
    tone(hz*2,.19,.025,'sine',musicFilter,musicNextTime);
    const bass=index<6||index>=12&&index<18?110:164.81;
    if(musicStep%3===0)tone(bass,.24,.095,'triangle',musicFilter,musicNextTime);
    else{tone(bass*2,.16,.035,'triangle',musicFilter,musicNextTime);tone(bass*3,.16,.025,'triangle',musicFilter,musicNextTime);}
    musicStep++;musicNextTime+=.32;
  }
}
// Original slow D-minor theme: soft bell arpeggios with a suspended melody.
const nightChords=[[50,57,65,69],[46,53,62,65],[53,60,64,69],[45,52,61,67]];
const nightMelody=[77,76,74,69,72,74,77,76,81,79,77,76,73,76,74,69];
function updateScore(level=.5){
  if(!soundOn||!audioWanted||audio?.state!=='running'||!scoreGain)return;
  scoreGain.gain.setTargetAtTime(level*(activeVoice?.2:1),audio.currentTime,.5);
  if(level<=0){scoreNextTime=0;return;}
  if(scoreNextTime<audio.currentTime)scoreNextTime=audio.currentTime;
  while(scoreNextTime<audio.currentTime+.12){
    const chord=nightChords[Math.floor(scoreStep/8)%4];
    const note=chord[scoreStep%4];
    tone(440*2**((note-69)/12),1.8,.045,'sine',scoreGain,scoreNextTime);
    if(scoreStep%2===0)tone(440*2**((nightMelody[Math.floor(scoreStep/2)%16]-69)/12),2.1,.035,'sine',scoreGain,scoreNextTime);
    if(scoreStep%8===0)tone(440*2**((chord[0]-81)/12),4,.035,'triangle',scoreGain,scoreNextTime);
    scoreStep++;scoreNextTime+=.6;
  }
}
// A separate nostalgic F-major/D-minor score for the story: felt-piano-like
// overtones above slow, warm string swells. Notes release and disconnect naturally.
const cinemaChords=[[53,60,64,69],[57,60,64,67],[50,57,60,65],[46,53,57,62]];
const cinemaMelody=[77,76,72,69,72,76,79,76,77,76,74,72,69,72,74,77];
function cinematicNote(note,when,duration,volume,pad=false){
  const frequency=440*2**((note-69)/12);
  for(const [multiple,weight] of (pad?[[1,1],[2,.16]]:[[1,1],[2,.3],[3,.08]])){
    const oscillator=audio.createOscillator(),envelope=audio.createGain();
    oscillator.type='sine';oscillator.frequency.value=frequency*multiple;
    envelope.gain.setValueAtTime(.0001,when);
    envelope.gain.exponentialRampToValueAtTime(volume*weight,when+(pad?.9:.025));
    envelope.gain.exponentialRampToValueAtTime(.0001,when+duration);
    oscillator.connect(envelope).connect(cinemaGain);
    oscillator.onended=()=>{oscillator.disconnect();envelope.disconnect();};
    oscillator.start(when);oscillator.stop(when+duration+.05);
  }
}
function updateCinema(active,ending=false){
  if(!soundOn||!audioWanted||audio?.state!=='running'||!cinemaGain)return;
  cinemaGain.gain.setTargetAtTime(active?(ending?.24:.65)*(activeVoice?.28:1):0,audio.currentTime,.45);
  if(!active){cinemaNextTime=0;return;}
  if(cinemaNextTime<audio.currentTime)cinemaNextTime=audio.currentTime;
  while(cinemaNextTime<audio.currentTime+.12){
    const chord=cinemaChords[Math.floor(cinemaStep/8)%4];
    cinematicNote(chord[cinemaStep%4]+12,cinemaNextTime,2.4,.027);
    if(cinemaStep%2===0)cinematicNote(cinemaMelody[Math.floor(cinemaStep/2)%16],cinemaNextTime,3.2,.047);
    if(cinemaStep%8===0)for(const note of chord)cinematicNote(note,cinemaNextTime,4.8,.017,true);
    cinemaStep++;cinemaNextTime+=.44;
  }
}
// AUDIO END
function spray(){if(!state.playing)return;if(!state.spray){caption('Clown repellent is on the entry console, beside the phone.');return;}if(state.sprayCooldown>0)return;state.sprayCooldown=1.5;const c=state.clown;const distance=Math.hypot(c.x-state.player.x,c.z-state.player.z);camera.getWorldDirection(forward);const facing=((c.x-state.player.x)*forward.x+(c.z-state.player.z)*forward.z)/Math.max(distance,.01);if(distance<6 && facing>.6 && c.mode!=='gone' && hasClearPath(state.player,c,world.colliders,state.doorOpen)){c.mode='flee';c.timer=12;caption('The clown recoils and retreats.');}else caption('A cloud of repellent. Aim at the clown with a clear line of sight.');tone(170,.5,.025,'sawtooth');$('inventory').textContent='REPELLENT · SPRAYING';}
function interact(){if(!state.playing)return;if(state.seated){state.seated=null;caption('Back on your feet.');return;}if(!aimed)return;const a=aimed;
  if(!reducedMotion)$("interact").animate([{background:"#d7e7a5",color:"#142127"},{background:"#142127cc",color:"#e8e5d6"}],{duration:350});
  switch(a.action){
    case 'door':if(state.doorOpen&&Math.abs(state.player.z-6)<.5&&state.player.x>-.3&&state.player.x<2.3){caption('Step clear of the doorway before closing it.');break;}state.doorOpen=!state.doorOpen;tone(state.doorOpen?150:110,.2);break;
    case 'pickup':state.spray=true;world.views.get('spray').visible=false;caption('Repellent equipped. Use Spray when the clown gets close. Unlimited refills.');break;
    case 'guard':pause();$('pause-panel').hidden=true;$('guard-panel').hidden=false;$('guard-follow').focus();break;
    case 'phone':if(state.backup==='idle'){state.backup='called';state.backupTime=0;tone(660,.12);say('incoming');}else say(state.backup==='arrived'?'secure':'waiting');break;
    case 'tv':state.tv=!state.tv;world.screen.material.emissiveIntensity=state.tv?.65:0;world.screen.material.color.set(state.tv?'#80a29e':'#142325');break;
    case 'sit':state.seated='sofa';caption('A moment of quiet. Choose Stand up when you’re ready.');break;
    case 'rest':state.seated='bed';caption('You close your eyes, but the rain keeps you awake. Choose Stand up to get up.');break;
    case 'coffee':caption('Cold coffee. It’s going to be a long night.');break;
    case 'card':caption('“Happy birthday, kiddo. We’ll find a better clown next year.”');break;
  }
}
function blocksInteraction(object,target){
  for(let parent=object;parent;parent=parent.parent){
    if(!parent.visible||parent===target||parent===held)return false;
  }
  return object.isMesh&&object.material.opacity>=1;
}
function aim(){
  aimed=null;camera.getWorldDirection(forward);let best=.87;
  for(const t of world.targets){if(t.id==='spray'&&state.spray)continue;delta.copy(t.position).sub(camera.position);const distance=delta.length();if(distance>2.65)continue;const alignment=delta.normalize().dot(forward);if(alignment<best)continue;
    // The ray must reach the target before crossing static walls or furniture.
    ray.set(camera.position,delta);ray.far=Math.max(0,distance-.45);const hits=ray.intersectObjects(scene.children,true);if(hits.some(h=>blocksInteraction(h.object,world.views.get(t.id))))continue;
    best=alignment;aimed=t;
  }
  $('interact').hidden=!aimed&&!state.seated;
  let label=aimed?.label;
  if(aimed?.action==='guard')label='Talk';
  if(aimed?.action==='pickup')label='Pick up';
  if(aimed?.id==='door')label=state.doorOpen?'Close door':'Open door';
  if(aimed?.id==='tv')label=state.tv?'Turn TV off':'Turn TV on';
  if(state.seated)label='Stand up';
  $('interact').querySelector('span').textContent=label||'';
}
function jump(){if(state.playing && state.player.y===0 && !state.seated){state.player.velocity=3.6;}}
function look(dx,dy){state.player.yaw-=dx*.0025*lookSensitivity;state.player.pitch=THREE.MathUtils.clamp(state.player.pitch-dy*.0025*lookSensitivity,-1.3,1.3);}
// Optional cinematic: it only changes the view, never the live simulation state.
function startIntro(){
  if(!world||intro?.active)return;
  if(state.playing)pause();
  clearInput();cancelVoice();cinemaStep=0;cinemaNextTime=0;
  intro={active:true,index:0,elapsed:0,time:0,position:camera.position.clone(),rotation:camera.quaternion.clone(),door:world.door.rotation.y,held:held.visible,mist:mist.visible};
  $('menu').hidden=true;$('menu-footer').hidden=true;$('hud').hidden=true;$('intro').hidden=false;
  document.body.classList.add('in-intro');held.visible=false;mist.visible=false;
  if(soundOn)ensureAudio();
  showIntroBeat(0);$('intro-skip').focus();
}
function showIntroBeat(index){
  cancelVoice();
  intro.index=index;intro.elapsed=0;
  const beat=introBeats[index];
  $('intro').dataset.beat=String(index);
  $('intro-chapter').textContent=`${String(index+1).padStart(2,'0')} / ${String(introBeats.length).padStart(2,'0')} · ${beat.chapter}`;
  $('intro-title').textContent=beat.title;$('intro-speaker').textContent=beat.speaker;$('intro-subtitle').textContent=beat.line;
  $('intro-mark').textContent=index===2?'CANCELED':'';
  $('intro-next').textContent=index===introBeats.length-1?'Finish intro →':'Next scene →';
  if(!reducedMotion)$('intro-title').animate([{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'translateY(0)'}],{duration:650});
  say(beat.id);
}
function finishIntro(){
  if(!intro?.active)return;
  stopAudio();
  camera.position.copy(intro.position);camera.quaternion.copy(intro.rotation);world.door.rotation.y=intro.door;
  held.visible=intro.held;mist.visible=intro.mist;
  intro.active=false;document.body.classList.remove('in-intro');$('intro').hidden=true;$('menu').hidden=false;$('menu-footer').hidden=false;
  $('start').focus();
}
function nextIntroBeat(){
  if(!intro?.active)return;
  if(intro.index+1>=introBeats.length)finishIntro();else showIntroBeat(intro.index+1);
}
function updateIntro(dt){
  updateScore(0);updateCinema(true,intro.index===introBeats.length-1);
  const beat=introBeats[intro.index],buffer=voiceBuffers.get(beat.id);
  const duration=Math.max(6,buffer?buffer.duration/(beat.speaker==='THE CLOWN'?1.08:1)+1:beat.line.length/12);
  // Hold the shot while its narration unlocks/downloads; fall back to subtitles
  // after a bounded wait rather than trapping the player on a failed asset.
  intro.time+=dt;
  if(pendingDialogue&&pendingDialogue.expires<Date.now())pendingDialogue=null;
  if(!(soundOn&&(audioPending||pendingDialogue)))intro.elapsed+=dt;
  const t=Math.min(1,intro.elapsed/duration),ease=t*t*(3-2*t);
  camera.position.fromArray(beat.from);
  if(!reducedMotion)camera.position.lerp(new THREE.Vector3(...beat.to),ease);
  camera.lookAt(...beat.look);
  world.door.rotation.y=0;world.clown.visible=true;world.clown.position.set(-4,0,15);world.clown.rotation.y=Math.PI;
  animateCharacter(world.clown,intro.time,dt,'watch');
  world.guards.forEach((g,i)=>{g.position.set(i?2.65:-.65,0,7);g.rotation.y=0;animateCharacter(g,intro.time,dt);});
  const positions=world.positions;
  for(let i=0;i<positions.length;i+=6){positions[i+1]-=dt*9;positions[i+4]-=dt*9;if(positions[i+1]<0){positions[i+1]=15;positions[i+4]=14.7;}}
  world.rain.geometry.attributes.position.needsUpdate=true;
  if(rainGain&&audio?.state==='running')rainGain.gain.setTargetAtTime(.025,audio.currentTime,.3);
  if(intro.index===5)updateMusic({x:1,z:5},true,true);
  else if(musicGain&&audio?.state==='running')musicGain.gain.setTargetAtTime(0,audio.currentTime,.2);
  const progress=(intro.index+t)/introBeats.length*100;
  $('intro-progress').setAttribute('aria-valuenow',String(Math.round(progress)));$('intro-progress').firstElementChild.style.width=progress+'%';
  if(intro.elapsed>=duration&&!activeVoice)nextIntroBeat();
}
function bindInput(){
  $('resume').onclick=start;$('pause-sound').onclick=()=>{
    soundOn=!soundOn;if(!soundOn)stopAudio();
    try{localStorage.setItem('apartment-sound',soundOn?'on':'off');}catch{}
    updateSoundUI();
  };
  $('guard-follow').onclick=()=>giveOrder(true);$('guard-hold').onclick=()=>giveOrder(false);$('guard-cancel').onclick=start;
  $('sensitivity').value=lookSensitivity;$('sensitivity').oninput=e=>{lookSensitivity=Number(e.target.value);try{localStorage.setItem('apartment-sensitivity',String(lookSensitivity));}catch{}};
  $('restart').onclick=()=>{$('restart-confirm').hidden=false;$('restart-no').focus();};$('restart-no').onclick=()=>{$('restart-confirm').hidden=true;$('restart').focus();};$('restart-yes').onclick=()=>location.reload();
  for(const id of ['pause-panel','guard-panel'])$(id).addEventListener('keydown',e=>{
    if(e.code==='Escape'){e.preventDefault();e.stopPropagation();start();return;}
    if(e.code==='Tab'){const items=[...$(id).querySelectorAll('button,input,summary')].filter(el=>!el.closest('[hidden]'));const first=items[0],last=items.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
  });
  $('intro-button').onclick=startIntro;
  $('intro-skip').onclick=finishIntro;
  $('intro-next').onclick=nextIntroBeat;
  $('intro-sound').onclick=()=>{toggleSound();if(soundOn&&intro?.active)showIntroBeat(intro.index);};
  $('retry').onclick=()=>location.reload();
  $('intro').addEventListener('keydown',event=>{
    if(event.code==='Escape'){event.preventDefault();finishIntro();}
    if(event.code==='Tab'){
      const buttons=[$('intro-sound'),$('intro-skip'),$('intro-next')],index=buttons.indexOf(document.activeElement);
      if(event.shiftKey&&index<=0){event.preventDefault();buttons.at(-1).focus();}
      else if(!event.shiftKey&&index===buttons.length-1){event.preventDefault();buttons[0].focus();}
    }
  });


  $('start').onclick=start;$('pause').onclick=pause;$('interact').onclick=interact;$('spray').onclick=spray;$('jump').onclick=jump;$('crouch').onclick=()=>{state.crouched=!state.crouched;};
  $('help-toggle').onclick=()=>{$('help').hidden=!$('help').hidden;$('help-toggle').setAttribute('aria-expanded',String(!$('help').hidden));};
  $('sound').onclick=toggleSound;
  $('hud-sound').onclick=toggleSound;
  updateSoundUI();
  document.addEventListener('click',event=>{
    if(event.target.closest('button,a'))return;
    if(state.playing&&soundOn&&audio?.state!=='running')ensureAudio();
  });
  addEventListener('keydown',e=>{if(!state.playing)return;if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyA','KeyS','KeyD'].includes(e.code))e.preventDefault();keys.add(e.code);if(e.repeat)return;if(e.code==='KeyE')interact();if(e.code==='KeyF')spray();if(e.code==='KeyC')state.crouched=!state.crouched;if(e.code==='Space')jump();if(e.code==='Escape')pause();});
  addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',pause);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement&&state.playing)pause();});
  document.addEventListener('mousemove',e=>{if(state.playing&&document.pointerLockElement===canvas)look(e.movementX,e.movementY);});
  canvas.addEventListener('pointerdown',e=>{if(!state.playing||document.pointerLockElement)return;drag={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!drag||!state.playing)return;look(e.clientX-drag.x,e.clientY-drag.y);drag={x:e.clientX,y:e.clientY};});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,()=>drag=null);
  const stick=$('stick');stick.onpointerdown=e=>{if(!state.playing||stickId!==null)return;stickId=e.pointerId;stick.setPointerCapture(e.pointerId);};stick.onpointermove=e=>{if(e.pointerId!==stickId)return;const r=stick.getBoundingClientRect();let x=e.clientX-r.left-r.width/2,z=e.clientY-r.top-r.height/2;const length=Math.hypot(x,z);if(length>35){x*=35/length;z*=35/length;}touchX=x/35;touchZ=z/35;$('knob').style.transform=`translate(${x}px,${z}px)`;};
  for(const type of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(type,e=>{if(e.pointerId!==stickId)return;stickId=null;touchX=0;touchZ=0;$('knob').style.transform='';});
  const pad=$('touch-look');let lx=0,ly=0;pad.onpointerdown=e=>{if(!state.playing||lookId!==null)return;lookId=e.pointerId;lx=e.clientX;ly=e.clientY;pad.setPointerCapture(e.pointerId);};pad.onpointermove=e=>{if(e.pointerId!==lookId)return;look((e.clientX-lx)*1.5,(e.clientY-ly)*1.5);lx=e.clientX;ly=e.clientY;};for(const type of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(type,e=>{if(e.pointerId===lookId)lookId=null;});
}
function resize(){renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}
function update(dt){
  if(intro?.active){updateIntro(dt);return;}
  updateCinema(false);updateScore(state.playing?0:.45);
  if(state.playing||!state.started)state.time+=dt;const p=state.player;
  if(state.playing){
    let x=touchX+Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
    let z=touchZ+Number(keys.has('KeyS')||keys.has('ArrowDown'))-Number(keys.has('KeyW')||keys.has('ArrowUp'));
    const length=Math.hypot(x,z);if(length>1){x/=length;z/=length;}
    const speed=state.crouched?1.35:(keys.has('ShiftLeft')||keys.has('ShiftRight'))?4.1:2.5;
    if(!state.seated)movePlayer(p,(x*Math.cos(p.yaw)+z*Math.sin(p.yaw))*speed*dt,(-x*Math.sin(p.yaw)+z*Math.cos(p.yaw))*speed*dt,world.colliders,state.doorOpen);
    p.velocity-=9.8*dt;p.y=Math.max(0,p.y+p.velocity*dt);if(p.y===0)p.velocity=0;
    const eye=state.seated?(state.seated==='bed'?1.25:1.18):state.crouched?1.04:1.68;
    const seat=state.seated==='sofa'?[-5.4,1.45]:state.seated==='bed'?[-5.8,-4.3]:[p.x,p.z];camera.position.set(seat[0],THREE.MathUtils.lerp(camera.position.y,eye+p.y,1-Math.exp(-14*dt)),seat[1]);camera.rotation.set(p.pitch,p.yaw,0,'YXZ');
    if(state.backup==='called'){state.backupTime+=dt;world.van.visible=true;world.van.position.set(16-Math.min(18,state.backupTime*2),0,11);if(state.backupTime>=9){state.backup='arrived';say('secure');}}
    updateGuards(state,dt,world.colliders);
    const encounter=updateClown(state,dt,world.colliders);
    if(encounter==='guard'){tone(85,.16,.12,'triangle');say('warning');}
    if(encounter==='caught'){endRun();return;}
    state.captionTime-=dt;if(captionParts.length&&state.captionTime>0)$('caption').textContent=captionParts[Math.min(captionParts.length-1,Math.floor((1-state.captionTime/state.captionDuration)*captionParts.length))];if(state.captionTime<=0)$('caption').classList.remove('show');state.sprayCooldown=Math.max(0,state.sprayCooldown-dt);
    held.visible=state.spray;
    mist.visible=state.sprayCooldown>.8;
    mist.material.opacity=Math.max(0,(state.sprayCooldown-.8)*.45);
    mist.scale.setScalar(1+(1.5-state.sprayCooldown)*2);
    $('room').textContent=roomAt(p.x,p.z);$('status').textContent=state.backup==='arrived'?'The street is secure':isProtected(state,world.colliders)?'Guard nearby · stay close':!isIndoors(p)?'Exposed · stay near a guard':'Sheltered · watch the entrance';
    const objective=state.backup==='arrived'?'You’re safe. Make yourself at home.':state.backup==='called'?'Backup is approaching. Stay near the guards.':!isIndoors(p)?'The phone inside can call security backup.':'Explore your home. Check the front entrance.';
    if(objective!==lastObjective){lastObjective=objective;objectiveTime=5;$('objective').textContent=objective;}
    if(state.captionTime<=0)objectiveTime=Math.max(0,objectiveTime-dt);
    $('objective').hidden=state.captionTime>0||(state.backup!=='called'&&objectiveTime===0);
    $('status').hidden=isIndoors(p)&&!isProtected(state,world.colliders)&&state.backup!=='arrived';
    $('spray').hidden=!state.spray;$('crouch').textContent=state.crouched?'Stand':'Crouch';
    $('inventory').textContent=state.spray?(state.sprayCooldown>0?'REPELLENT · SPRAYING':'REPELLENT READY · F'):'NO ITEM EQUIPPED';
    updateMusic(p,state.doorOpen,state.clown.mode!=='gone');
    if(!hasGreeted&&Math.hypot(p.x-1,p.z-6)<2.4){hasGreeted=true;say('welcome');}
    updateTaunts(dt);
  } else if(!state.started){camera.position.set(-5.4,1.8,-.1);camera.lookAt(-1.7+Math.sin(state.time*.08)*.2,1.45,5.8);}
  world.door.rotation.y=THREE.MathUtils.lerp(world.door.rotation.y,state.doorOpen?-Math.PI*.51:0,1-Math.exp(-7*dt));
  const c=state.clown;world.clown.visible=c.mode!=='gone';world.clown.position.set(c.x,0,c.z);const facing=['blocked','stunned'].includes(c.mode)?state.guards[c.defender]||p:p;world.clown.rotation.y=c.mode==='flee'?Math.atan2(3,2):Math.atan2(facing.x-c.x,facing.z-c.z);
  animateCharacter(world.clown,state.time,state.playing?dt:0,c.mode);
  world.guards.forEach((g,i)=>{const guard=state.guards[i];g.position.set(guard.x,0,guard.z);g.rotation.y=Math.atan2(c.x-guard.x,c.z-guard.z);world.targets.find(t=>t.id==='guard'+i).position.set(guard.x,1.5,guard.z);});
  world.guards.forEach((g,i)=>animateCharacter(g,state.time,state.playing?dt:0,'watch',state.guards[i].punch||0));
  if(state.playing){
    scene.updateMatrixWorld(true);
    world.targets.find(t=>t.id==='door').position.copy(world.door.localToWorld(new THREE.Vector3(1,1.35,-.15)));
    aim();
  }
  const positions=world.positions;for(let i=0;i<positions.length;i+=6){positions[i+1]-=dt*9;positions[i+4]-=dt*9;if(positions[i+1]<0){positions[i+1]=15;positions[i+4]=14.7;}}world.rain.geometry.attributes.position.needsUpdate=true;
  const flash=!reducedMotion&&state.time%19>.1&&state.time%19<.23;moon.intensity=flash?3.5:.8;
  if(rainGain&&audio?.state==='running'){
    const rain=state.playing?rainSettings(p,state.doorOpen):{gain:.024,cutoff:850};
    rainGain.gain.setTargetAtTime(rain.gain,audio.currentTime,.4);
    rainFilter.frequency.setTargetAtTime(rain.cutoff,audio.currentTime,.4);
  }
}
try{
  scene=new THREE.Scene();scene.background=new THREE.Color('#182d36');scene.fog=new THREE.FogExp2('#182d36',.019);
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
  camera=new THREE.PerspectiveCamera(67,1,.07,95);camera.position.set(-3,1.68,1.5);
  scene.add(new THREE.HemisphereLight('#afc9d0','#64563d',1.35));moon=new THREE.DirectionalLight('#a1c8e1',.8);moon.position.set(-7,12,15);moon.castShadow=true;moon.shadow.mapSize.set(1024,1024);Object.assign(moon.shadow.camera,{left:-12,right:12,top:12,bottom:-12});moon.shadow.bias=-.001;scene.add(moon);
  world=buildWorld(scene);
  scene.add(camera);
  held=new THREE.Group();camera.add(held);held.visible=false;
  const bottle=new THREE.Mesh(new THREE.CylinderGeometry(.055,.055,.25,10),new THREE.MeshStandardMaterial({color:'#b4c594'}));bottle.position.set(.3,-.28,-.55);bottle.rotation.z=-.15;held.add(bottle);
  const nozzle=new THREE.Mesh(new THREE.BoxGeometry(.05,.045,.06),new THREE.MeshStandardMaterial({color:'#28332f'}));nozzle.position.set(.315,-.145,-.55);held.add(nozzle);
  const mistPoints=new Float32Array(90);for(let i=0;i<90;i+=3){mistPoints[i]=(Math.random()-.5)*.3;mistPoints[i+1]=(Math.random()-.5)*.3;mistPoints[i+2]=-Math.random()*.65;}
  const mistGeo=new THREE.BufferGeometry();mistGeo.setAttribute('position',new THREE.BufferAttribute(mistPoints,3));mist=new THREE.Points(mistGeo,new THREE.PointsMaterial({color:'#d7e7a5',size:.07,transparent:true,opacity:.4,depthWrite:false}));mist.position.set(.27,-.12,-.7);camera.add(mist);mist.visible=false;
  $('intro-button').disabled=false;bindInput();resize();addEventListener('resize',resize);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();pause();fail('The graphics context was interrupted. Reload to return to the apartment.');});
  $('start').disabled=false;$('start').textContent='Enter the apartment  →';
  renderer.setAnimationLoop(now=>{const dt=Math.min((now-(last||now))/1000,.04);last=now;if(!document.hidden){update(dt);renderer.render(scene,camera);}});
  if('serviceWorker'in navigator)navigator.serviceWorker.register('apartment-sw.js').catch(()=>{});
}catch(error){console.error(error);fail('The apartment could not load. Please reload with WebGL enabled.');}

