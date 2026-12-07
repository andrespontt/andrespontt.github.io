// Local DOM integration checks, with the actual pinned VexFlow SVG renderer.
// Setup: npm install --prefix artifacts/perfect-pitch-check --no-save --package-lock=false jsdom@26 vexflow@4.2.3
// Run: node tools/test-perfect-pitch.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const deps = path.resolve(__dirname, '../artifacts/perfect-pitch-check/node_modules');
const { JSDOM } = require(path.join(deps, 'jsdom'));
const source = fs.readFileSync(path.resolve(__dirname, '../apps/perfect-pitch.html'), 'utf8');
const dom = new JSDOM(source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, ''), {
  url:'https://pitch.test/', runScripts:'outside-only', pretendToBeVisual:true
});
const w = dom.window, d = w.document;
const evaluate = code => vm.runInContext(code, dom.getInternalVMContext());
const runtimeErrors=[]; w.addEventListener('error', event => runtimeErrors.push(event.error));
// jsdom has no text layout engine. Only text metrics are stubbed; score
// construction, formatting, glyph paths, SVG creation and app events are real.
w.HTMLCanvasElement.prototype.getContext = () => ({
  measureText: text => ({width:String(text).length * 7, actualBoundingBoxAscent:10, actualBoundingBoxDescent:3}),
  save(){}, restore(){}, set font(value){}
});
const timers = new Map(); let nextTimer = 0;
w.setTimeout = fn => { timers.set(++nextTimer, fn); return nextTimer; };
w.clearTimeout = id => timers.delete(id);
function advance() { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); }
const audioNode = () => ({connect(){},disconnect(){},start(){},stop(){},frequency:{value:0},gain:{value:0,setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}}});
const playedFrequencies = [];
w.AudioContext = class { constructor(){ this.state='running';this.currentTime=0; } createOscillator(){const node=audioNode();node.start=()=>playedFrequencies.push(node.frequency.value);return node;} createGain(){return audioNode();} };
evaluate(fs.readFileSync(path.join(deps, 'vexflow/build/cjs/vexflow.js'), 'utf8'));
for (const match of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
  if (!match[1].includes('src=')) evaluate(match[2]);
}
evaluate(fs.readFileSync(path.resolve(__dirname, '../apps/perfect-pitch-reading.js'), 'utf8'));
const click = selector => { const el=d.querySelector(selector); assert.ok(el, selector);if(el.click)el.click();else el.dispatchEvent(new w.MouseEvent('click',{bubbles:true})); };
const read = expression => evaluate(expression);
function verifySelectionProtection(selector) {
  const element=d.querySelector(selector);assert.ok(element,selector);
  for(const type of ['selectstart','contextmenu']) {
    const event=new w.Event(type,{bubbles:true,cancelable:true});
    element.dispatchEvent(event);
    assert.equal(event.defaultPrevented,true,`${type} blocked on ${selector}`);
  }
  for(const type of ['pointerdown','touchstart','touchmove']) {
    const event=new w.Event(type,{bubbles:true,cancelable:true});
    element.dispatchEvent(event);
    assert.equal(event.defaultPrevented,false,`${type} remains native on ${selector}`);
  }
}
verifySelectionProtection('#noteGrid .note-btn');
verifySelectionProtection('#noteGrid .accidental');
verifySelectionProtection('#play svg path');
for(const type of ['selectstart','contextmenu']) {
  const event=new w.Event(type,{bubbles:true,cancelable:true});
  d.querySelector('#volumeNumber').dispatchEvent(event);
  assert.equal(event.defaultPrevented,false,'volume text field remains editable');
}
const css=fs.readFileSync(path.resolve(__dirname,'../apps/perfect-pitch.css'),'utf8');
const touchStyle=css.slice(css.indexOf('button,button *'),css.indexOf('button,input,select'));
assert.match(touchStyle,/-webkit-user-select\s*:\s*none/,'Safari text selection disabled');
assert.match(touchStyle,/-webkit-touch-callout\s*:\s*none/,'Safari copy menu disabled');
assert.match(d.querySelector('link[rel="stylesheet"]').getAttribute('href'),/\?v=/,'stylesheet update bypasses old asset URL');
function mode(name) { click(`[data-mode="${name}"]`); }
function answer(hand, correct=true) {
  if(read('selectedHand') !== hand) click(`[data-hand="${hand}"]`);
  const item = read(`reading.${hand}`);
  click(`#readingKeys [data-note="${correct?item.note:'A'}${item.octave}"]`);
  click(`#fingers button:nth-child(${item.finger})`);
}
function solveSingle() {
  const item=read('reading[selectedHand]');
  click(`#readingKeys [data-note="${item.note}${item.octave}"]`);
  click(`#fingers button:nth-child(${item.finger})`);
}
assert.equal(d.querySelectorAll('#noteGrid button').length,12,'full piano octave drawn');
assert.equal(d.querySelectorAll('#noteGrid .accidental').length,5,'black keys drawn in natural mode');
assert.equal(d.querySelectorAll('#noteGrid button:disabled').length,5,'only unused black keys disabled');
click('#noteGrid [data-note="C#"]');
assert.equal(read('state.attempts'),0,'disabled black keys cannot submit guesses');
const firstRound=JSON.stringify(read('current'));
mode('pitch');assert.equal(JSON.stringify(read('current')),firstRound,'active mode tab does not reset the round');
for(const options of [{repeat:true},{ctrlKey:true},{metaKey:true},{altKey:true}]) {
  d.dispatchEvent(new w.KeyboardEvent('keydown',{key:read('current.note'),bubbles:true,...options}));
}
assert.equal(read('state.attempts'),0,'held keys and application shortcuts cannot count as guesses');
mode('reading');
assert.equal(d.querySelector('.intro'),null,'no decorative introductory header');
assert.ok(d.querySelector('.screen').classList.contains('reading-mode'),'reading uses compact layout');
assert.ok(d.querySelector('.reading-toolbar #handPicker'),'hand picker shares the round toolbar');
assert.equal(d.querySelectorAll('#readingKeys button').length,12,'compact keyboard actually initializes');
assert.equal(d.querySelectorAll('#fingers button').length,5);
assert.equal(d.querySelector('#handPicker').hidden,false,'left hand reachable on easy');
assert.equal(read('scoreReady'),true,'real VexFlow renderer succeeds');
assert.ok(d.querySelector('#scoreSvg svg path'),'real notation glyphs generated');
verifySelectionProtection('#readingKeys .piano-key');
verifySelectionProtection('#fingers button small');
verifySelectionProtection('#scoreSvg .score-play-target');
assert.equal(d.querySelector('#readRound').textContent,'1');
const standardHz = {C3:130.812783,D3:146.832384,E3:164.813778,F3:174.614116,G3:195.997718,C4:261.625565,D4:293.664768,E4:329.627557,F4:349.228231,G4:391.995436};
function verifyScorePlayback(hand, keyboard=false, tuning=440) {
  const item=read(`reading.${hand}`), previousChoices=JSON.stringify(read('readChoice'));
  const before=playedFrequencies.length, feedback=d.querySelector('#readFeedback').textContent;
  const target=d.querySelector(`.score-play-target[data-hand="${hand}"]`);
  assert.ok(target,'staff has a large playback target');
  if(keyboard)target.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  else click(`.score-play-target[data-hand="${hand}"]`);
  assert.equal(playedFrequencies.length,before+2,'tap starts fundamental and harmonic');
  assert.ok(Math.abs(playedFrequencies.at(-2)-standardHz[item.note+item.octave]*tuning/440)<0.00001,'correct staff note and octave');
  assert.equal(playedFrequencies.at(-1),playedFrequencies.at(-2)*2);
  assert.equal(JSON.stringify(read('readChoice')),previousChoices,'listening does not select an answer');
  assert.equal(d.querySelector('#readFeedback').textContent,feedback,'keyboard playback does not submit answer');
  assert.ok(target.classList.contains('playing'),'tap has visual feedback');
}
verifyScorePlayback('right');verifyScorePlayback('right',true);
click('[data-hand="left"]');verifyScorePlayback('left');
click('#tuningSeg [data-value="432"]');verifyScorePlayback('left',false,432);
click('#tuningSeg [data-value="440"]');
click('[data-hand="right"]');
function verifyKeySound(key, expectedHz) {
  const before=playedFrequencies.length;
  click(`#readingKeys [data-note="${key}"]`);
  assert.equal(playedFrequencies.length,before+2,'key plays one tone with its harmonic');
  assert.ok(Math.abs(playedFrequencies.at(-2)-expectedHz)<0.00001,`${key} sounds its own pitch`);
  assert.equal(playedFrequencies.at(-1),playedFrequencies.at(-2)*2);
}
verifyKeySound('C4',261.625565);verifyKeySound('C#4',277.182631);verifyKeySound('B4',493.883301);
assert.equal(read('readMisses'),0,'playing keys while awaiting a finger does not add guesses');
click('[data-hand="left"]');
verifyKeySound('C3',130.812783);verifyKeySound('F#3',184.997211);verifyKeySound('G3',195.997718);
click('#tuningSeg [data-value="432"]');verifyKeySound('C3',130.812783*432/440);
click('#tuningSeg [data-value="440"]');click('[data-hand="right"]');
assert.equal(d.querySelector('#checkReading').hidden,true,'no manual answer-check button');
answer('right',false); assert.match(d.querySelector('#readFeedback').textContent,/Try again/);
for (const hand of ['right','left']) {
  click(`[data-hand="${hand}"]`);
  for (let sample=0;sample<100;sample++) {
    const item=read(`reading.${hand}`);
    assert.ok(item.finger>=1 && item.finger<=5,'valid finger');
    assert.ok(d.querySelector(`#readingKeys [data-note="${item.note}${item.octave}"]`),'target is available');
    assert.ok(d.querySelector('#scoreSvg svg').textContent.includes(String(item.finger)),'finger printed in score');
    solveSingle();assert.ok(d.querySelector('#readFeedback').classList.contains('good'));
    solveSingle(); assert.equal(timers.size,1,'only one advance per solved round');
    advance(); assert.equal(read('readingSolved'),false);
  }
}
mode('duet');
assert.equal(d.querySelectorAll('.score-play-target').length,2,'each staff has its own target');
verifyScorePlayback('right');verifyScorePlayback('left',true);
answer('right'); assert.match(d.querySelector('#readFeedback').textContent,/Now the left hand/);
assert.equal(read('readingSolved'),false,'round waits for both hands');
const rightSelection=JSON.stringify(read('readChoice.right'));
answer('left'); assert.equal(JSON.stringify(read('readChoice.right')),rightSelection,'hand switching preserves answers');
assert.ok(d.querySelector('#readFeedback').classList.contains('good'));
assert.equal(d.querySelector('#scoreSvg svg').getAttribute('height'),'270');
mode('pitch'); assert.equal(timers.size,0,'mode change cancels advance');
assert.equal(d.querySelector('.intro'),null,'ear training also omits decorative copy');
assert.equal(d.querySelector('.screen').classList.contains('reading-mode'),false,'compact layout clears when leaving reading');
assert.equal(d.querySelector('#pitchPanel').hidden,false);
const key=read('current.note');
d.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true}));
assert.equal(d.querySelector('#attempts').textContent,'1','keyboard answer counted once');
click(`#noteGrid [data-note="${key}"]`);assert.equal(d.querySelector('#attempts').textContent,'1','repeat answer blocked');
advance();
const focusNote=read('current.note');
d.querySelector('#play').dispatchEvent(new w.KeyboardEvent('keydown',{key:focusNote,bubbles:true}));
assert.equal(d.querySelector('#attempts').textContent,'2','note shortcuts work after a button has focus');
advance();
click('#difficultySeg [data-value="hard"]');
const current=read('current');
assert.equal(d.querySelector('#octaveRow'),null,'no octave selector');
assert.equal(d.querySelector('#submit'),null,'no manual submit button');
click(`#noteGrid [data-note="${current.note}"]`);assert.match(d.querySelector('#feedback').textContent,/Correct/,'hard checks the note immediately too');
const solvedChoice=read('state.selectedNote');
click(`#noteGrid [data-note="${solvedChoice==='A'?'B':'A'}"]`);
assert.equal(read('state.selectedNote'),solvedChoice,'solved highlight cannot be changed');
evaluate('globalThis.savedRandom = Math.random');
for(const level of ['easy','medium','hard']) {
  click(`#difficultySeg [data-value="${level}"]`);
  for(const random of [.01,.45,.99]) {
    evaluate(`globalThis.pitchRandomValues = [.2,${random}]; Math.random = () => globalThis.pitchRandomValues.shift() ?? .5; pickNote()`);
    assert.equal(read('current.octave'),random===.01?3:random===.45?4:5,'every difficulty spans all three octaves');
    assert.equal(read('current.note'),'D','same note name exercised in each octave');
    click('#noteGrid [data-note="D"]');
    assert.match(d.querySelector('#feedback').textContent,/Correct/,'same note-name key answers every octave');
  }
}
evaluate('Math.random = globalThis.savedRandom');
click('#difficultySeg [data-value="medium"]');
const mediumNote=read('current');
const wrongMediumNote=mediumNote.note==='A'?'B':'A';
click(`#noteGrid [data-note="${wrongMediumNote}"]`);
assert.ok(d.querySelector('#feedback').classList.contains('bad'),'wrong note name fails');
assert.equal(d.querySelector(`#noteGrid [data-note="${mediumNote.note}"]`).textContent,mediumNote.note,'key labels show letters without octave numbers');
assert.doesNotMatch(d.querySelector('#noteGrid').textContent,/\d/,'no numbers on the piano keys');
assert.equal(d.querySelector(`#noteGrid [data-note="${mediumNote.note}"]`).getAttribute('aria-label'),`Guess ${mediumNote.note}`,'accessible label asks only for note name');
click(`#noteGrid [data-note="${mediumNote.note}"]`);
assert.match(d.querySelector('#feedback').textContent,/Correct/,'note name succeeds without octave input');
click('#scaleSeg [data-value="complex"]');
assert.equal(d.querySelectorAll('#noteGrid .accidental:disabled').length,0,'chromatic mode enables black keys');
evaluate('Math.random = () => .09; pickNote(); Math.random = globalThis.savedRandom');
const sharpTarget=read('current');
assert.equal(sharpTarget.note,'C#');
click('#noteGrid [data-note="C#"]');
assert.match(d.querySelector('#feedback').textContent,/Correct/,'black key can be guessed in chromatic mode');
click('#scaleSeg [data-value="normal"]');
assert.equal(d.querySelectorAll('#noteGrid .accidental').length,5,'black key shapes remain after changing scale');
assert.equal(d.querySelectorAll('#noteGrid .accidental:disabled').length,5);
const beforeDisabledGuess=read('state.attempts');
click('#noteGrid [data-note="C#"]');
evaluate("selectNote('C#')");
assert.equal(read('state.attempts'),beforeDisabledGuess,'disabled notes rejected by UI and guess handler');
click('#difficultySeg [data-value="hard"]');
mode('reading');
assert.equal(timers.size,0,'pitch timer cannot interrupt reading');
for (const modeName of ['reading','duet']) {
  mode(modeName);
  const hands = modeName === 'duet' ? ['right','left'] : [read('selectedHand')];
  for(let miss=1;miss<=3;miss++) {
    answer(hands[0],false);
    assert.equal(read('readingRevealed'),miss===3,'reveal only on third complete wrong answer');
    if(miss<3) assert.equal(d.querySelector('#touchHand').children.length,0,'solution hand hidden before reveal');
  }
  assert.equal(timers.size,0,'solution stays until user continues');
  hands.forEach(hand => {
    if(modeName==='duet') click(`[data-hand="${hand}"]`);
    const item=read(`reading.${hand}`);
    assert.match(d.querySelector('#touchHand svg').getAttribute('aria-label'),new RegExp(`${hand} hand.*finger ${item.finger} touching ${item.note}`));
    assert.equal(d.querySelector('.piano-key.solution-key').dataset.note,item.note+item.octave);
    assert.equal(d.querySelector('#handIllustration .finger-number.chosen').textContent,String(item.finger));
    assert.match(d.querySelector('#scoreSvg svg').textContent,hand==='right'?/R.H./:/L.H./,'explicit hand annotation');
  });
  click('#checkReading');
  assert.equal(read('readingRevealed'),false,'next exercise clears solution');
  assert.equal(d.querySelector('#touchHand').children.length,0);
}
// Fingering can be removed, leaving a single tap to answer the note.
mode('reading');click('#fingerPractice');
assert.equal(read('fingeringEnabled'),false);
assert.equal(w.localStorage.getItem('perfect_pitch_fingering_v1'),'false','preference persisted');
assert.equal(d.querySelector('#handStage').hidden,true);
assert.equal(d.querySelector('#fingers').hidden,true);
assert.doesNotMatch(d.querySelector('#scoreSvg svg').textContent,/[1-5]/,'finger annotations removed');
assert.equal(d.querySelector('#checkReading').hidden,true);
for(const hand of ['right','left']) {
  click(`[data-hand="${hand}"]`);
  const item=read(`reading.${hand}`);
  click(`#readingKeys [data-note="${item.note}${item.octave}"]`);
  assert.equal(read('readingSolved'),true,'one key tap completes notes-only practice');
  assert.equal(read(`readChoice.${hand}.finger`),null,'finger is not required');
  advance();
}
mode('duet');
assert.equal(d.querySelector('#fingerPractice').checked,false,'preference survives mode change');
const rightItem=read('reading.right');
click('[data-hand="right"]');click(`#readingKeys [data-note="${rightItem.note}${rightItem.octave}"]`);
assert.equal(read('readPassed.right'),true);assert.equal(read('selectedHand'),'left');
assert.equal(read('readingSolved'),false,'both hands must answer even without fingering');
const leftItem=read('reading.left');
click(`#readingKeys [data-note="${leftItem.note}${leftItem.octave}"]`);
assert.equal(read('readingSolved'),true);advance();
mode('reading');
for(let miss=1;miss<=3;miss++) {
  const octave=read('reading[selectedHand].octave');
  click(`#readingKeys [data-note="A${octave}"]`);
  assert.equal(read('readMisses'),miss,'one key press counts one miss');
}
assert.equal(read('readingRevealed'),true);
const revealedChoices=JSON.stringify(read('readChoice')), revealedMisses=read('readMisses');
verifyKeySound(`C${read('reading[selectedHand].octave')}`,read('reading[selectedHand].octave')===4?261.625565:130.812783);
assert.equal(JSON.stringify(read('readChoice')),revealedChoices,'listening after reveal preserves solution');
assert.equal(read('readMisses'),revealedMisses,'replaying a solution does not add attempts');
assert.equal(d.querySelector('#touchHand').children.length,0,'notes-only solution does not restore hand');
assert.doesNotMatch(d.querySelector('#readFeedback').textContent,/finger|Thumb|Index|Middle|Ring|Little/);
click('#checkReading');assert.equal(read('readingRevealed'),false);
click('#fingerPractice');
assert.equal(d.querySelector('#handStage').hidden,false);
assert.equal(d.querySelector('#fingers').hidden,false);
assert.equal(w.localStorage.getItem('perfect_pitch_fingering_v1'),'true');
const testItem=read('reading[selectedHand]');
click(`#readingKeys [data-note="${testItem.note}${testItem.octave}"]`);
assert.equal(read('readingSolved'),false,'key alone waits for finger when enabled');
const wrongFinger=testItem.finger===1?2:1;
click(`#fingers button:nth-child(${wrongFinger})`);
assert.equal(read('readMisses'),1,'wrong finger automatically checks');
assert.equal(read('readChoice[selectedHand].note'),testItem.note+testItem.octave,'correct note retained');
click(`#fingers button:nth-child(${testItem.finger})`);
assert.equal(read('readingSolved'),true,'correcting finger completes answer');
advance();
const fingerFirstItem=read('reading[selectedHand]');
click(`#fingers button:nth-child(${fingerFirstItem.finger})`);
assert.equal(read('readingSolved'),false,'finger alone waits for key');
click(`#readingKeys [data-note="${fingerFirstItem.note}${fingerFirstItem.octave}"]`);
assert.equal(read('readingSolved'),true,'finger-first order also checks automatically');
mode('pitch');
const wrongNote=read('current.note')==='A'?'B':'A';
for(let miss=1;miss<=3;miss++) {
  click(`#noteGrid [data-note="${wrongNote}"]`);
  assert.equal(d.querySelectorAll('.note-btn.answer').length,miss===3?1:0);
}
assert.equal(d.querySelectorAll('.note-btn.active').length,1,'solution highlights only the correct note');
assert.equal(d.querySelector('.note-btn.active').dataset.note,read('current.note'));
assert.match(d.querySelector('#feedback').textContent,/The note is/);
assert.equal(timers.size,0,'pitch solution does not auto-dismiss');
click('#next');assert.equal(d.querySelectorAll('.note-btn.answer').length,0);
mode('reading');
for (const width of [240,288,343,440]) {
  Object.defineProperty(d.querySelector('#scoreSvg'),'clientWidth',{value:width,configurable:true});
  w.dispatchEvent(new w.Event('resize'));
  assert.equal(read('scoreReady'),true);
  assert.equal(Number(d.querySelector('#scoreSvg svg').getAttribute('width')),width,'score fits container');
  assert.equal(d.querySelectorAll('.score-play-target').length,1,'resize does not duplicate targets');
  verifyScorePlayback(read('selectedHand'));
}
const vf=w.Vex;w.Vex=undefined;click('#newReading');
assert.equal(d.querySelector('#checkReading').disabled,true,'missing CDN blocks invisible questions');
assert.match(d.querySelector('#scoreSvg').textContent,/Could not load/);
mode('pitch');assert.equal(d.querySelector('#noteGrid').children.length,12,'pitch survives missing CDN');
w.Vex=vf;
assert.equal(runtimeErrors.length,0,'no uncaught app errors');
assert.ok(!source.includes('checkGuess();\n        if'),'no duplicate keyboard scoring');
console.log('PASS: 200 single-hand rounds; both-hand completion and answer retention; real VexFlow SVG and R.H./L.H. finger annotations; four score widths; wrong/incomplete answers; third-miss solutions in all modes; correct hand/finger/key illustration; solution dismissal; timer cancellation; pitch keyboard scoring; missing-library fallback.');
console.log('Limit: jsdom checks DOM and SVG output. Browser layout, touch behavior and audible audio are not verified.');
console.log('PASS: selection/context menus suppressed on piano keys, nested finger labels, play icon and score; touch/pointer events and volume text editing remain native; Safari CSS protections and versioned stylesheet present.');
console.log('PASS: score tap and keyboard playback for both hands, correct oscillator frequencies/octaves, live 432/440 tuning, visual feedback, and no answer side effects.');
console.log('PASS: three generated octaves (3/4/5) at every difficulty; the same note-name key answers all three; no octave selector or submit button; letter-only labels.');
console.log('PASS: optional fingering, stored preference, automatic answers in either input order, automatic hand progression, notes-only solutions and correction of wrong fingers without resubmitting correct notes.');
console.log('PASS: tapped white/black keys play their own pitches in both octaves, respect tuning, and remain audible on revealed solutions without changing answers.');
console.log('PASS: black keys always drawn, disabled only for natural notes; chromatic guessing; stable solved highlights; repeated/modifier shortcuts ignored; active tab preserves round.');
if(process.argv.includes('--preview')) {
  const styles=fs.readFileSync(path.resolve(__dirname,'../apps/perfect-pitch.css'),'utf8');
  const handStyles=styles.slice(styles.indexOf('.hand-fill'),styles.indexOf('.finger-grid')).replace(/var\(--green\)/g,'#2c6350').replace(/var\(--sans\)/g,'Arial');
  const panels=['right','left'].map((hand,index)=>{
    const keys=Array.from({length:7},(_,i)=>`<rect x="${i*50}" y="28" width="49" height="112" rx="3" fill="${i===0?'#b1c798':'#fffef8'}" stroke="#c7c8bb"/>`).join('');
    const illustration=read(`handSvg('${hand}',${hand==='right'?1:5},true,'C')`).replace('<svg ','<svg x="0" y="0" width="350" height="225" ');
    return `<g transform="translate(${20+index*380} 50)"><text x="0" y="-15" font-family="Arial" fill="#253c35">${hand} hand · ${hand==='right'?'thumb':'little finger'} on C</text>${keys}${illustration}</g>`;
  }).join('');
  fs.writeFileSync(path.resolve(__dirname,'../artifacts/perfect-pitch-check/hands.svg'),`<svg xmlns="http://www.w3.org/2000/svg" width="780" height="310"><style>${handStyles}</style><rect width="780" height="310" fill="#fbf9f3"/>${panels}</svg>`);
}
w.close();
