// Introductory piano reading: a fixed C position makes both hands playable
// on a small keyboard. Finger numbers are printed on the score, not inferred
// as a universal fingering rule from pitch alone.
const readNotes = ['C', 'D', 'E', 'F', 'G'];
let selectedHand = 'right';
let readMisses = 0, readingRevealed = false;
let fingeringEnabled = true;
let readPassed = {right:false,left:false};
const FINGERING_SAVE_KEY = 'perfect_pitch_fingering_v1';
try { const saved = JSON.parse(localStorage.getItem(FINGERING_SAVE_KEY)); if(typeof saved === 'boolean') fingeringEnabled = saved; } catch (_) {}
const fingerNames = ['Thumb','Index','Middle','Ring','Little'];
const fingerTips = [[26,96],[59,43],[84,19],[111,32],[139,57]];
const handPath = 'M55 181 L55 139 C43 124 24 117 14 103 C3 88 18 79 29 88 L48 103 L48 45 C48 27 69 27 70 45 L73 87 L73 20 C73 2 95 2 95 20 L96 84 L100 32 C101 15 122 18 122 35 L121 91 L128 57 C131 40 151 45 148 63 L142 122 C140 144 130 155 127 181 Z';

function handSvg(hand, finger, touching = false, note = 'C') {
  const mirror = hand === 'left';
  const tip = fingerTips[(finger || 1) - 1];
  const tipX = mirror ? 164 - tip[0] : tip[0];
  const targetX = ['C','D','E','F','G','A','B'].indexOf(note) * 50 + 25;
  const transform = touching ? `translate(${targetX - tipX * .72} ${100 - tip[1] * .72}) scale(.72)` : 'translate(0 0)';
  return `<svg class="${touching ? 'touch-hand' : ''}" viewBox="0 0 ${touching ? '350 225' : '164 190'}" role="img" aria-label="${hand} hand${finger ? ', '+fingerNames[finger-1]+' finger '+finger : ''}${touching ? ' touching '+note : ''}"><g transform="${transform}"><g transform="${mirror ? 'translate(164 0) scale(-1 1)' : ''}"><path class="hand-fill" d="${handPath}"/><path class="hand-crease" d="M60 123 Q88 108 121 120 M65 145 Q88 132 115 140 M77 98 L77 110 M103 97 L103 108"/></g>${fingerTips.map(([x,y],index) => `<circle class="finger-dot ${finger === index+1 ? 'chosen' : ''}" cx="${mirror ? 164-x : x}" cy="${y+5}" r="9"/><text class="finger-number ${finger === index+1 ? 'chosen' : ''}" x="${mirror ? 164-x : x}" y="${y+5}">${index+1}</text>`).join('')}</g></svg>`;
}

function drawHand() {
  const finger = readChoice[selectedHand].finger;
  readEl('handIllustration').innerHTML = handSvg(selectedHand, finger);
  readEl('handName').textContent = selectedHand === 'right' ? 'Right hand · R.H.' : 'Left hand · L.H.';
  readEl('fingerName').textContent = finger ? `${finger} · ${fingerNames[finger-1]}` : 'Find your finger.';
  readEl('fingerHelp').textContent = readingRevealed ? 'This finger plays the highlighted key.' : 'Match the number above the note to your hand.';
  readEl('keyCaption').textContent = `One octave · ${selectedHand} hand`;
  readEl('handStage').hidden = !fingeringEnabled;
  readEl('fingers').hidden = !fingeringEnabled;
  readEl('keyboardArea').classList.toggle('demonstrating', readingRevealed && fingeringEnabled);
  readEl('touchHand').innerHTML = readingRevealed && fingeringEnabled ? handSvg(selectedHand,reading[selectedHand].finger,true,reading[selectedHand].note) : '';
}
const readEl = id => document.getElementById(id);
const handsForRound = () => activeMode === 'duet' ? ['right', 'left'] : [selectedHand];

function playReadingNote(hand, target) {
  if (activeMode === 'pitch' || !scoreReady || !handsForRound().includes(hand)) return;
  const item = reading[hand];
  playFreq(freqFor(item.note, item.octave, settings.tuning));
  readEl('scoreSvg').querySelectorAll('.playing').forEach(element => element.classList.remove('playing'));
  target.classList.remove('playing');
  void target.getBoundingClientRect();
  target.classList.add('playing');
}

function pressReadingKey(note, octave) {
  if(activeMode === 'pitch') return;
  // The sound belongs to the key that was pressed, even for a wrong answer
  // or while studying a solution. Locked rounds must not accept more guesses.
  playFreq(freqFor(note, octave, settings.tuning));
  if(readingSolved || readPassed[selectedHand] || !scoreReady) return;
  readChoice[selectedHand].note = note + octave;
  drawReadChoices();
  checkReading();
}

function buildReadChoices() {
  const keys = readEl('readingKeys'), fingers = readEl('fingers');
  keys.replaceChildren(); fingers.replaceChildren();
  const octave = selectedHand === 'right' ? 4 : 3;
  // C through B provides context without displaying the entire piano.
  ['C','D','E','F','G','A','B'].forEach(note => {
    const button = document.createElement('button');
    button.className = 'piano-key'; button.dataset.note = note + octave;
    button.textContent = note === 'C' ? 'C' + octave : '';
    button.setAttribute('aria-label', note + octave);
    button.onclick = () => pressReadingKey(note, octave);
    keys.appendChild(button);
  });
  [0,1,3,4,5].forEach(index => {
    const button = document.createElement('button');
    const noteName = ['C','D','E','F','G','A','B'][index] + '#';
    const note = noteName + octave;
    button.className = 'piano-key black'; button.dataset.note = note;
    button.style.left = `${(index + 1) * 100 / 7 - 4}%`;
    button.setAttribute('aria-label', note);
    button.onclick = () => pressReadingKey(noteName, octave);
    keys.appendChild(button);
  });
  for (let finger = 1; finger <= 5; finger++) {
    const button = document.createElement('button');
    button.className = 'choice-btn'; button.innerHTML = `${finger}<small>${fingerNames[finger-1]}</small>`;
    button.setAttribute('aria-label', `Finger ${finger}`);
    button.onclick = () => {
      if (readingSolved || readPassed[selectedHand] || !scoreReady || !fingeringEnabled) return;
      readChoice[selectedHand].finger = finger; drawReadChoices();
      checkReading();
    };
    fingers.appendChild(button);
  }
  drawReadChoices();
}

function drawReadChoices() {
  const choice = readChoice[selectedHand];
  document.querySelectorAll('.piano-key').forEach(button => {
    const selected = button.dataset.note === choice.note;
    button.classList.toggle('selected', selected);
    button.classList.toggle('solution-key', readingRevealed && button.dataset.note === reading[selectedHand].note + reading[selectedHand].octave);
    button.setAttribute('aria-pressed', String(selected));
  });
  document.querySelectorAll('#fingers .choice-btn').forEach((button, index) => {
    const selected = choice.finger === index + 1;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  readEl('readingPrompt').textContent = readingRevealed ? 'See it. Then try it yourself.' : fingeringEnabled ? 'Choose the key and finger.' : 'Choose the key.';
  document.querySelectorAll('#handPicker button').forEach(button => {
    const selected = button.dataset.hand === selectedHand;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-pressed', String(selected));
    button.textContent = `${button.dataset.hand === 'right' ? 'Right' : 'Left'}${activeMode === 'duet' && readPassed[button.dataset.hand] ? ' ✓' : ''}`;
  });
  drawHand();
}

function renderScore() {
  const host = readEl('scoreSvg'); host.replaceChildren(); scoreReady = false;
  const VF = window.Vex?.Flow;
  readEl('handLabel').textContent = activeMode === 'duet' ? 'Advanced · both hands' : 'Easy · one hand';
  readEl('handPicker').hidden = false;
  readEl('clefCaption').textContent = activeMode === 'duet' ? 'R.H. treble · L.H. bass' : selectedHand === 'right' ? 'Treble clef · R.H.' : 'Bass clef · L.H.';
  try {
    if (!VF) throw new Error('Notation library unavailable');
    const renderer = new VF.Renderer(host, VF.Renderer.Backends.SVG);
    const width = Math.min(440, Math.max(240, host.clientWidth || 320));
    renderer.resize(width, activeMode === 'duet' ? 270 : 155);
    const context = renderer.getContext();
    const staves = [];
    handsForRound().forEach((hand, index) => {
      const clef = hand === 'right' ? 'treble' : 'bass';
      const stave = new VF.Stave(28, 24 + index * 112, width - 38);
      stave.addClef(clef).setContext(context).draw();
      context.setFont('Arial',9,'normal');
      context.fillText(hand === 'right' ? 'R.H.' : 'L.H.',4,78 + index * 112);
      const item = reading[hand];
      const note = new VF.StaveNote({clef, keys: [`${item.note.toLowerCase()}/${item.octave}`], duration:'q'});
      if(fingeringEnabled) note.addModifier(new VF.Annotation(String(item.finger)).setVerticalJustification(VF.Annotation.VerticalJustify.TOP), 0);
      VF.Formatter.FormatAndDraw(context, stave, [note]);
      staves.push(stave);
    });
    if (staves.length === 2) new VF.StaveConnector(staves[0],staves[1]).setType(VF.StaveConnector.type.BRACE).setContext(context).draw();
    // Large transparent targets cover each staff, including the note and clef.
    // SVG coordinates keep the hit areas aligned when the score scales on a phone.
    const svg = host.querySelector('svg');
    handsForRound().forEach((hand, index) => {
      const target = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      target.setAttribute('x','0');
      target.setAttribute('y',String(index * 136));
      target.setAttribute('width',String(width));
      target.setAttribute('height',String(activeMode === 'duet' ? (index === 0 ? 136 : 134) : 155));
      target.setAttribute('rx','8');
      target.setAttribute('fill','transparent');
      target.setAttribute('class','score-play-target');
      target.setAttribute('role','button');
      target.setAttribute('tabindex','0');
      target.setAttribute('aria-label',`Listen to the ${hand}-hand note`);
      target.dataset.hand = hand;
      target.addEventListener('click',() => playReadingNote(hand,target));
      target.addEventListener('keydown',event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault(); event.stopPropagation();
        playReadingNote(hand,target);
      });
      target.addEventListener('animationend',() => target.classList.remove('playing'));
      svg.appendChild(target);
    });
    host.setAttribute('aria-label', `${activeMode === 'duet' ? 'Treble and bass clefs' : selectedHand === 'right' ? 'Treble clef' : 'Bass clef'} with a quarter note${fingeringEnabled ? ' and finger number' : ''}`);
    scoreReady = true;
  } catch (error) {
    host.replaceChildren();
    const message = document.createElement('p');
    message.className = 'notation-error';
    message.textContent = 'Could not load the score. Reconnect and reload to practice sight reading. Perfect Pitch is still available.';
    host.appendChild(message);
  }
  readEl('checkReading').disabled = !scoreReady;
}

function newReading() {
  stopTone();
  clearTimeout(readingTimer); readingSolved = false;
  readMisses = 0; readingRevealed = false;
  readEl('checkReading').hidden = true;
  readPassed = {right:false,left:false};
  readEl('readRound').textContent = ++readRound;
  const make = hand => {
    const index = Math.floor(Math.random() * readNotes.length);
    return {note:readNotes[index], octave:hand === 'right' ? 4 : 3, finger:hand === 'right' ? index + 1 : 5 - index};
  };
  reading = {right:make('right'), left:make('left')};
  readChoice = {right:{note:null,finger:null}, left:{note:null,finger:null}};
  readEl('readFeedback').textContent = ''; readEl('readFeedback').className = 'feedback';
  renderScore(); buildReadChoices();
}

function checkReading() {
  if (activeMode === 'pitch' || readingSolved || readPassed[selectedHand] || !scoreReady) return;
  const feedback = readEl('readFeedback'), hands = handsForRound();
  const hand = selectedHand, choice = readChoice[hand], item = reading[hand];
  if(!choice.note || (fingeringEnabled && !choice.finger)) return;
  const noteCorrect = choice.note === item.note + item.octave;
  const fingerCorrect = !fingeringEnabled || choice.finger === item.finger;
  const correct = noteCorrect && fingerCorrect;
  if (!correct) readMisses++;
  feedback.textContent = correct ? 'Beautiful. You found it.' : `Try again. ${3-readMisses} ${3-readMisses === 1 ? 'try' : 'tries'} before we show you.`;
  feedback.className = `feedback ${correct ? 'good' : 'bad'}`;
  if (!correct && readMisses >= 3) {
    readingSolved = true; readingRevealed = true;
    hands.forEach(hand => { readChoice[hand] = {note:reading[hand].note+reading[hand].octave,finger:reading[hand].finger}; });
    feedback.textContent = hands.map(hand => `${hand === 'right' ? 'R.H.' : 'L.H.'}: ${reading[hand].note}${reading[hand].octave}${fingeringEnabled ? ' · '+fingerNames[reading[hand].finger-1]+' ('+reading[hand].finger+')' : ''}`).join(' / ');
    feedback.className = 'feedback solution';
    readEl('checkReading').hidden = false;
    drawReadChoices();
  } else if (!correct) {
    // Keep a correct component so the next tap only needs to fix the mistake.
    if(!noteCorrect) choice.note = null;
    if(!fingerCorrect) choice.finger = null;
    drawReadChoices();
  }
  if (correct) {
    readPassed[hand] = true;
    if(hands.every(hand => readPassed[hand])) {
      readingSolved = true;
      drawReadChoices();
      readingTimer = setTimeout(() => { if (activeMode !== 'pitch') newReading(); }, 1100);
    } else {
      selectedHand = hands.find(hand => !readPassed[hand]);
      feedback.textContent = `${hand === 'right' ? 'Right' : 'Left'} hand correct. Now the ${selectedHand} hand.`;
      renderScore(); buildReadChoices();
    }
  }
}

document.querySelectorAll('.mode-switch button').forEach(button => button.addEventListener('click', () => {
  if(activeMode === button.dataset.mode) return;
  clearTimeout(pitchTimer); clearTimeout(readingTimer); stopTone();
  activeMode = button.dataset.mode;
  document.querySelector('.screen').classList.toggle('reading-mode',activeMode !== 'pitch');
  document.querySelector('.intro').hidden = activeMode !== 'pitch';
  readEl('practiceTitle').textContent = activeMode === 'pitch' ? 'Find your note.' : activeMode === 'duet' ? 'Bring it together.' : 'Read. Reach. Play.';
  readEl('practiceSubtitle').textContent = activeMode === 'pitch' ? 'Listen closely. Let your ear lead the way.' : activeMode === 'duet' ? 'Two hands, one little moment of harmony.' : 'From the page to your fingertips, one note at a time.';
  document.querySelectorAll('.mode-switch button').forEach(item => {
    const selected = item === button;
    item.classList.toggle('active', selected); item.setAttribute('aria-selected', String(selected));
  });
  readEl('pitchPanel').hidden = activeMode !== 'pitch'; readEl('readingPanel').hidden = activeMode === 'pitch';
  document.querySelector('.subtitle-stats').hidden = activeMode !== 'pitch';
  readEl('readingGuide').textContent = activeMode === 'duet' ? 'Read both staves. Complete one hand to move to the other automatically.' : 'C position: right hand C4–G4, left hand C3–G3. Start with either hand.';
  if (activeMode !== 'pitch') { readRound = 0; newReading(); } else pickNote();
}));
document.querySelectorAll('#handPicker button').forEach(button => button.onclick = () => {
  if(selectedHand === button.dataset.hand) return;
  selectedHand = button.dataset.hand;
  if (activeMode === 'reading') newReading(); else { renderScore(); buildReadChoices(); }
});
readEl('newReading').onclick = newReading;
readEl('checkReading').onclick = () => { if(readingRevealed) newReading(); };
readEl('fingerPractice').checked = fingeringEnabled;
readEl('fingerPractice').addEventListener('change',event => {
  fingeringEnabled = event.target.checked;
  try { localStorage.setItem(FINGERING_SAVE_KEY,JSON.stringify(fingeringEnabled)); } catch (_) {}
  if(activeMode !== 'pitch') newReading();
});
window.addEventListener('resize', () => { if (activeMode !== 'pitch') renderScore(); });
