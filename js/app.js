import { Brain, STOPWORDS } from './brain.js';
import { EMOTION_META } from './emotions.js';
import { compose } from './language.js';
import { cortexReply, describeError, MODELS } from './cortex.js';
import { Ears, speak, voiceSupport } from './voice.js';
import * as D from './dashboard.js';
import { BabyFace, SKIN, EYES, HAIR } from './face.js';
import { RealFace } from './realface.js';
import { Eyes, WordVision } from './vision.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const SETTINGS_KEY = 'aibaby.settings.v2';
const settings = Object.assign({ speak: false, lang: 'en-US', apiKey: '', model: 'claude-opus-5-5', faceMode: 'real', look: { skin: 'medium', eyes: 'brown', hair: 'black' } },
  JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

const brain = Brain.load(localStorage);
const net = new D.NeuralNet($('netCanvas'), $('moodTip'));
let busy = false;
let view = 'talk';

// ---------- Face (real photo rig, or illustrated fallback) ----------
const FACE_PHOTO_KEY = 'aibaby.facephoto.v1';
let faces = [];
let realFace = null;
let bundledFace = null;
const eachFace = fn => faces.forEach(fn);
const faceState = { emotion: 'calm', intensity: 0.5, holdUntil: 0 };

async function loadBundledFace() {
  try {
    const r = await fetch('faces/manifest.json', { cache: 'no-cache' });
    if (!r.ok) return null;
    const m = await r.json();
    if (!m.photo) return null;
    const landmarks = m.landmarks ? await (await fetch(`faces/${m.landmarks}`)).json() : null;
    return { src: `faces/${m.photo}`, landmarks };
  } catch { return null; }
}
function facePhoto() {
  const up = localStorage.getItem(FACE_PHOTO_KEY);
  return up ? { src: up, landmarks: null } : bundledFace;
}
async function buildFaces() {
  eachFace(f => f.destroy && f.destroy());
  faces = []; realFace = null;
  const photo = settings.faceMode === 'real' ? facePhoto() : null;
  if (photo) {
    $('faceBig').innerHTML = '<div class="face-loading">waking up… 👶</div>';
    try {
      realFace = await RealFace.create($('faceBig'), { ...photo, mirrors: [$('avatar'), $('facePreview')] });
      faces = [realFace];
    } catch (e) { toast(e.message || 'Could not build the real face, using the illustration.'); }
  }
  if (!realFace) faces = [['avatar', false], ['faceBig', true], ['facePreview', true]].map(([id, body]) => new BabyFace($(id), { body }));
  eachFace(f => { f.setLook(settings.look); f.setStage(brain.stage().id); f.setEmotion(faceState.emotion, faceState.intensity); f.setChem && f.setChem(brain.chem.levels); });
  fillFaceNote();
}
function setFaceEmotion(e, intensity, holdMs = 0) {
  faceState.emotion = e; faceState.intensity = intensity;
  if (holdMs) faceState.holdUntil = performance.now() + holdMs;
  eachFace(f => f.setEmotion(e, intensity));
}
function faceTalk(text) {
  eachFace(f => (f.say ? f.say(text) : f.talk(true)));
  clearTimeout(faceTalk.t);
  faceTalk.t = setTimeout(() => eachFace(f => f.talk(false)), Math.min(9000, 600 + text.length * 70));
}

// ---------- Header ----------
function renderHeader() {
  const s = brain.stats();
  $('babyName').textContent = s.name;
  $('stageChip').textContent = `${s.stage.icon} ${s.stage.name}`;
  $('ageText').textContent = `Day ${Math.floor(s.ageDays) + 1} of 90`;
  $('growthFill').style.width = `${s.dev * 100}%`;
  $('growthPct').textContent = `${Math.round(s.dev * 100)}%`;
  eachFace(f => f.setStage(s.stage.id));
  $('modeHint').textContent = settings.apiKey
    ? `Talking through Claude (${settings.model}) · brain learns locally on this device`
    : 'Talking with its own brain (offline) · add a Claude key in Settings for richer conversation';
  document.title = `${s.name} · AI Baby Brain`;
}

// ---------- Chat ----------
function addMsg(role, text, meta = '', img = null) {
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  div.innerHTML = (img ? `<img src="${img}" alt="picture shown to the baby" />` : '') + esc(text) + (meta ? `<span class="meta">${esc(meta)}</span>` : '');
  $('chat').appendChild(div);
  $('chat').scrollTop = $('chat').scrollHeight;
  return div;
}

function typing() {
  const div = document.createElement('div');
  div.className = 'msg baby typing';
  div.innerHTML = '<span></span><span></span><span></span>';
  $('chat').appendChild(div);
  $('chat').scrollTop = $('chat').scrollHeight;
  return div;
}

function renderBabyMood(note) {
  const bm = brain.state.babyMood;
  const m = EMOTION_META[bm.e] || EMOTION_META.calm;
  const l = brain.chem.levels;
  const why = note || (l.cortisol > 0.5 ? 'Stressed (cortisol high)' : l.oxytocin > 0.55 ? 'Feeling close to you (oxytocin)' : l.dopamine > 0.55 ? 'Happy and playful (dopamine)' : l.noradrenaline > 0.55 ? 'Alert (noradrenaline)' : 'Feels what you feel');
  $('babyMood').innerHTML = `<span class="big">${m.emoji}</span><div><b>${m.label}</b><div class="muted small">${esc(why)}</div></div>`;
  document.documentElement.style.setProperty('--ring', m.color);
}

function renderUserMood(e, source = '') {
  const m = EMOTION_META[e.dominant];
  $('userMood').innerHTML = `<span class="big">${e.neutral ? '😐' : m.emoji}</span><div><b>${e.neutral ? 'Neutral' : m.label}</b> <span class="muted">${e.neutral ? '' : Math.round(e.intensity * 100) + '%'}</span><div class="muted small">${source || (e.cues.length ? 'from ' + e.cues.slice(0, 4).map(esc).join(', ') : 'no strong cues')}</div></div>`;
  $('valDot').style.left = `${50 + e.valence * 50}%`;
  $('aroFill').style.width = `${e.arousal * 100}%`;
}

function renderMood(th) {
  const e = th.p.emotion;
  renderUserMood(e);
  lastTextAt = performance.now();
  const bm = brain.state.babyMood;
  setFaceEmotion(bm.e, e.neutral ? 0.45 : Math.max(0.45, e.intensity), 6000);
  renderBabyMood(e.valence < -0.2 ? (th.dev > 0.5 ? 'Staying steady to comfort you' : 'Feels your pain with you') : null);
}

function renderLiveThoughts() { $('liveThoughts').innerHTML = D.thoughtItems(brain.state.thoughts, 12); }

async function handle(text, opts = {}) {
  text = text.trim();
  if (!text || busy) return;
  busy = true;
  addMsg('user', text);
  eyes.poke();
  let vis = null;
  try { vis = await visionTurn(text); } catch (e) { console.warn(e); }
  const th = brain.think(text, opts);
  renderMood(th);
  renderLiveThoughts();
  net.pulse([...th.p.concepts, ...th.activated.map(a => a.w)]);
  renderHeader();

  const dots = typing();
  $('avatar').classList.add('talking');
  let reply = '';
  let meta = '';
  if (vis) {
    await sleep(350 + Math.random() * 400);
    reply = vis.text;
    meta = vis.meta || 'sees';
    if (vis.emotion) setFaceEmotion(vis.emotion, 0.8, 4000);
  } else if (settings.apiKey) {
    let bubble = null;
    try {
      reply = await cortexReply(brain, th, {
        apiKey: settings.apiKey, model: settings.model,
        onText: t => {
          if (!bubble) { dots.remove(); bubble = addMsg('baby', ''); }
          bubble.textContent += t;
          $('chat').scrollTop = $('chat').scrollHeight;
        },
      });
      if (bubble) bubble.remove();
      meta = 'via Claude cortex';
    } catch (err) {
      if (bubble) bubble.remove();
      toast(describeError(err));
      reply = compose(brain, th);
      meta = 'own brain';
    }
  } else {
    await sleep(450 + Math.random() * 600);
    reply = compose(brain, th);
  }
  dots.remove();
  $('avatar').classList.remove('talking');
  addMsg('baby', reply || '…', meta);
  faceTalk(reply || '');
  brain.remember('baby', reply);
  if (th.grewUp) addMsg('milestone', `🎉 ${brain.state.name} grew into ${/^[AEIOU]/.test(th.grewUp.name) ? 'an' : 'a'} ${th.grewUp.name}! ${th.grewUp.icon}\n${th.grewUp.desc}`);
  if (settings.speak) speak(reply, { stageId: th.stage.id, lang: settings.lang, mood: brain.state.babyMood.v });
  brain.save();
  renderLiveThoughts();
  renderHeader();
  if (view === 'brain') renderDashboard();
  busy = false;
}

$('composer').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('input').value;
  $('input').value = '';
  handle(v);
});

/** A spontaneous reaction (not a reply): giggles, fussing, naming what it sees. */
let lastReact = 0;
function react(text, emotion = null, { force = false, hold = 3500 } = {}) {
  const now = performance.now();
  if (!force && (busy || now - lastReact < 2500)) return;
  lastReact = now;
  addMsg('baby', text, 'reacting');
  brain.remember('baby', text);
  if (emotion) setFaceEmotion(emotion, 0.85, hold);
  faceTalk(text);
  if (settings.speak) speak(text, { stageId: brain.stage().id, lang: settings.lang, mood: brain.state.babyMood.v });
  renderBabyMood();
}

// Stage-appropriate little phrases.
const P = (...byStage) => byStage[Math.min(byStage.length - 1, brain.stage().id)];
const SAY = {
  peekaboo: () => P('hehehe! 😆', 'hehe! boo! 😆', 'Boo! Hehe! Again! 😆', 'Peek-a-boo! I found you! 😆', 'Ha! Peek-a-boo! 😄'),
  hello: () => P('!! 👀', 'oh! hi! 😊', 'You! I see you! 😊', 'Hi! I can see you now! 😊', 'There you are. It\'s nice to see your face. 😊'),
  back: () => P('!! 😊', 'back! 😊', 'You came back! 😊', 'Yay, you came back! 😊', 'I\'m glad you\'re back. 😊'),
  where: () => P('…? 👀', 'where…? 🥺', 'Where you go? 🥺', 'Where did you go? 🥺', 'Hey… where did you go? 🥺'),
  still: () => P('…? 🥺', 'uh…? 🥺', 'Hello? Why no smile? 🥺', 'Are you okay? Why aren\'t you saying anything? 🥺', 'You went quiet and still… is something wrong? 🥺'),
  fuss: () => P('waaah 😭', 'uh… waaah! 😭', 'Waaah! Look at me! 😭', 'Please talk to me… 😢', 'That blank face makes me uneasy. Can you come back to me? 😢'),
  repair: () => P('😊!', 'hehe 😊', 'You back! Happy! 😊', 'Phew, there you are! 😊', 'Ah, there you are again. That feels better. 😊'),
  name: (w, sure) => sure ? P(`${w.slice(0, 2)}… ${w}! 👶`, `${w}! ${w}!`, `${cap(w)}! I know ${w}!`, `That's a ${w}! 😊`, `That's a ${w}. 😊`) : P(`${w}…? 👀`, `${w}?`, `${cap(w)}? 🤔`, `Is it a ${w}? 🤔`, `I think that's a ${w}… am I right? 🤔`),
  teach: w => P(`${w.slice(0, 2)}…${w}? 👀`, `${w}… ${w}!`, `${cap(w)}! New word! ${cap(w)}!`, `${cap(w)}! I'll remember what a ${w} looks like. 👀`, `Got it, that's a ${w}. I'll remember how it looks.`),
  correct: (w, wrong) => wrong ? P(`${w}! ${w}! 👶`, `${w}! not ${wrong}!`, `Oh! ${cap(w)}! Not ${wrong}!`, `Oh, it's a ${w}, not a ${wrong}. Got it! 👍`, `Ah, a ${w}, not a ${wrong}. Thanks for correcting me. 👍`) : SAY.teach(w),
  unknown: () => P('ooh? 👀', '?? what?', 'What is it? Tell me!', 'I don\'t know this one yet. What is it called?', 'I don\'t recognise that. What is it?'),
  curious: () => P('ooh! 👀', 'ooh! what? 👀', 'Ooh! What that? 👀', 'Ooh, what\'s that? 👀', 'Interesting! What is it? 👀'),
  yay: w => P('hehe! 😆', `${w}! hehe!`, `Yay! ${cap(w)}! 😄`, 'Yay, I got it right! 😄', 'Yes! I recognised it. 😄'),
  blind: () => P('hmm? 👀', 'see? 👀', 'I can\'t see! 👀', 'I can\'t see anything — turn on my eyes or show me a picture.', 'My eyes are off — turn on the camera or show me a picture.'),
};

// ---------- Eyes: camera senses ----------
let lastSeen = null;
let lastTextAt = 0;
let stillTimer = null, whereTimer = null;
const eyes = new Eyes({
  onEvent: onSee,
  onUpdate: s => {
    lastSeen = s;
    if (s.present) {
      if (s.stillFace) eachFace(f => f.lookAt && f.lookAt(Math.sin(performance.now() / 900) * 0.7, 0.5)); // looks away when upset
      else eachFace(f => f.lookAt && f.lookAt(-(s.x - 0.5) * 2.2, (s.y - 0.45) * 1.6));
    }
  },
});
function onSee(type, d) {
  const c = brain.chem;
  const st = $('seeStatus');
  switch (type) {
    case 'arrive':
      clearTimeout(whereTimer);
      c.release({ oxytocin: d.away > 60000 ? 0.3 : 0.12, dopamine: 0.1, noradrenaline: 0.1 });
      react(d.away > 6000 && d.away !== Infinity ? SAY.back() : SAY.hello(), 'joy');
      break;
    case 'peekaboo':
      clearTimeout(whereTimer);
      c.release({ dopamine: 0.42, noradrenaline: 0.25, oxytocin: 0.06 });
      react(SAY.peekaboo(), 'joy', { force: true, hold: 3000 });
      brain.addThought('Peek-a-boo! You vanished and came back. Dopamine burst. 😆', 'learn');
      break;
    case 'leave':
      eachFace(f => f.lookAway && f.lookAway());
      clearTimeout(whereTimer);
      whereTimer = setTimeout(() => { if (eyes.on && !lastSeen?.present) { c.release({ cortisol: 0.12 }); react(SAY.where(), 'sadness'); } }, 7000);
      break;
    case 'smile':
      c.release({ dopamine: 0.12, oxytocin: 0.08 });
      if (c.levels.cortisol < 0.55) setFaceEmotion('joy', 0.7, 2500); // smiles back (mimicry)
      break;
    case 'frown':
      c.release({ cortisol: 0.08, noradrenaline: 0.06 });
      break;
    case 'stillface':
      c.release({ cortisol: 0.16, noradrenaline: 0.12 });
      react(SAY.still(), 'fear', { force: true, hold: 5000 });
      brain.addThought('Still face: you stopped reacting. Cortisol rising. 🥺', 'think');
      clearTimeout(stillTimer);
      stillTimer = setTimeout(() => { if (lastSeen?.stillFace) { c.release({ cortisol: 0.28 }); react(SAY.fuss(), 'sadness', { force: true, hold: 6000 }); } }, 8000);
      break;
    case 'reengage':
      clearTimeout(stillTimer);
      c.release({ cortisol: -0.3, oxytocin: 0.25, dopamine: 0.15 });
      react(SAY.repair(), 'joy', { force: true });
      break;
  }
  if (st) renderSeeStatus();
}
function renderSeeStatus() {
  const s = lastSeen;
  if (!eyes.on) { $('seeStatus').textContent = 'Its eyes are closed. Turn on the camera so it can see you, play peek-a-boo and learn names of things you show it.'; return; }
  if (!s || !s.present) { $('seeStatus').textContent = 'Can\'t see you right now… 👀'; return; }
  const ex = { joy: 'smiling 😊', anger: 'frowning 😠', surprise: 'surprised 😲', sadness: 'looking sad 😢', calm: 'calm 😌' }[s.emotion];
  $('seeStatus').textContent = `Sees you · you look ${ex}${s.stillFace ? ' · still face!' : ''} · peek-a-boos: ${s.peekaboos}`;
}
async function toggleEyes() {
  if (eyes.on) {
    eyes.stop(); $('eyeBtn').textContent = '👁️ Let baby see you'; $('seeMini').hidden = true; $('seeBig').hidden = true;
    eachFace(f => f.lookAway && f.lookAway()); renderSeeStatus(); return;
  }
  $('eyeBtn').textContent = '⏳ Opening eyes…';
  try {
    await eyes.start();
    for (const v of [$('seeMini'), $('seeBig')]) { v.srcObject = eyes.stream; v.hidden = false; v.play().catch(() => {}); }
    $('eyeBtn').textContent = '🙈 Close its eyes';
    renderSeeStatus();
  } catch (e) {
    $('eyeBtn').textContent = '👁️ Let baby see you';
    toast(e && e.name === 'NotAllowedError' ? 'Camera permission was blocked. Allow it in your browser to let the baby see you.' : `Couldn't open the camera: ${e.message || e}`);
  }
}
$('eyeBtn').addEventListener('click', toggleEyes);

// Your face also tells the baby how you feel.
setInterval(() => {
  if (!eyes.on || !lastSeen || !lastSeen.present) return;
  if (performance.now() - lastTextAt < 8000) return;
  const s = lastSeen;
  const meta = EMOTION_META[s.emotion];
  const intensity = Math.max(s.expr.smile, s.expr.frown, s.expr.surprise, s.expr.sad);
  renderUserMood({ dominant: s.emotion, neutral: s.emotion === 'calm' && intensity < 0.2, intensity, valence: meta.valence * intensity, arousal: meta.arousal, cues: [] }, 'from your face (camera)');
  renderSeeStatus();
}, 1000);

// ---------- Learning names for things it sees ----------
const wv = new WordVision(brain.state.seen);
let pendingPic = null;   // a picture you showed it
let lastNamed = null;    // {word, ex, t}
let lastTeachAt = 0;
let lastSpont = { w: null, t: 0 };
const NOT_OBJECTS = new Set(['hi', 'hey', 'hello', 'bye', 'yes', 'no', 'ok', 'okay', 'lol', 'haha', 'hehe', 'thanks', 'thank', 'wow', 'yay', 'good', 'nice', 'cool', 'sorry', 'please', 'what', 'why', 'how', 'who', 'baby', 'love', 'happy', 'sad', 'night', 'morning', 'namaste']);
const TEACH = /^(?:look[,!]?\s*)?(?:this is|that is|that's|thats|it is|it's|its|here is|here's|see)\s+(?:a |an |the |my |your |some )?([\p{L}][\p{L}' -]{0,24}?)[.!]*$/iu;
const CORRECT = /^no[,!.]?\s+(?:it'?s |that'?s |this is |its )?(?:a |an |the )?([\p{L}][\p{L}' -]{0,24}?)[.!]*$/iu;
const SINGLE = /^([\p{L}]{3,20})[.!]*$/u;
const QUESTION = /\b(what(?:'s| is) (?:this|that|it)|what do you see|kya hai (?:ye|yeh)|ye kya hai)\b/i;
const PRAISE = /^(yes|yeah|yep|correct|right|good( job| baby| girl| boy)?|well done|that's right|clever|shabash)\b/i;

function visionSource() {
  if (eyes.on) return eyes.snapshot();
  if (pendingPic && pendingPic.uses > 0) { pendingPic.uses--; return pendingPic.canvas; }
  return null;
}
async function visionTurn(text) {
  const t = text.trim();
  let m;
  if (lastNamed && Date.now() - lastNamed.t < 30000 && PRAISE.test(t)) {
    if (lastNamed.ex) lastNamed.ex.n += 1;
    brain.chem.release({ dopamine: 0.25 });
    const w = lastNamed.word; lastNamed = null;
    return { text: SAY.yay(w), emotion: 'joy' };
  }
  if ((m = t.match(CORRECT)) && (eyes.on || pendingPic)) {
    const src = visionSource(); if (!src) return null;
    const word = m[1].trim().toLowerCase();
    const wrong = lastNamed && lastNamed.word !== word ? lastNamed.word : null;
    await wv.learn(word, src); lastTeachAt = Date.now(); lastNamed = null;
    brain.chem.release({ noradrenaline: 0.12, dopamine: 0.06 });
    brain.addThought(`Corrected: that is a "${word}"${wrong ? `, not a "${wrong}"` : ''}. Stored a new visual example.`, 'learn');
    return { text: SAY.correct(word, wrong), emotion: 'curiosity', meta: 'learned' };
  }
  const teach = t.match(TEACH) || ((eyes.on || pendingPic) && t.match(SINGLE));
  if (teach) {
    const word = teach[1].trim().toLowerCase();
    if (!NOT_OBJECTS.has(word) && !STOPWORDS.has(word) && (eyes.on || pendingPic)) {
      const src = visionSource(); if (!src) return null;
      await wv.learn(word, src); lastTeachAt = Date.now();
      brain.chem.release({ dopamine: 0.12, noradrenaline: 0.1 });
      brain.addThought(`Linked the word "${word}" to what I see (${wv.words().find(x => x.w === word).n} example${wv.words().find(x => x.w === word).n > 1 ? 's' : ''}).`, 'learn');
      if (view === 'brain') D.renderSeen(wv.words());
      return { text: SAY.teach(word), emotion: 'curiosity', meta: 'learned' };
    }
  }
  if (QUESTION.test(t)) {
    const src = visionSource();
    if (!src) return { text: SAY.blind(), emotion: 'curiosity' };
    const r = await wv.recognize(src);
    if (r && r.sim >= 0.62) { lastNamed = { word: r.word, ex: r.ex, t: Date.now() }; return { text: SAY.name(r.word, r.sim >= 0.74), emotion: 'joy', meta: `sees · ${Math.round(r.sim * 100)}% sure` }; }
    return { text: SAY.unknown(), emotion: 'curiosity' };
  }
  return null;
}

// Showing a picture.
$('picInput').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const canvas = await squareCanvas(file, 320);
  addMsg('user', '', '', canvas.toDataURL('image/jpeg', 0.85));
  pendingPic = { canvas, uses: 3 };
  eyes.poke();
  brain.chem.release({ noradrenaline: 0.15 });
  const r = wv.store.length ? await wv.recognize(canvas) : null;
  if (r && r.sim >= 0.62) { lastNamed = { word: r.word, ex: r.ex, t: Date.now() }; react(SAY.name(r.word, r.sim >= 0.74), 'joy', { force: true }); }
  else react(SAY.curious(), 'curiosity', { force: true });
});

async function squareCanvas(file, size) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  await img.decode();
  const s = Math.min(img.width, img.height);
  const c = document.createElement('canvas'); c.width = c.height = size;
  c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
  URL.revokeObjectURL(img.src);
  return c;
}

// While its eyes are open it names things it recognises, and learns what "just you" looks like.
setInterval(async () => {
  if (!eyes.on || busy || !wv.store.length) return;
  try {
    const snap = eyes.snapshot();
    const r = await wv.recognize(snap);
    if (r && r.sim > 0.8 && r.sim - r.bg > 0.06 && r.sim - r.second > 0.03 && (r.word !== lastSpont.w || Date.now() - lastSpont.t > 25000)) {
      lastSpont = { w: r.word, t: Date.now() };
      lastNamed = { word: r.word, ex: r.ex, t: Date.now() };
      brain.chem.release({ dopamine: 0.08 });
      react(SAY.name(r.word, true), 'joy');
    }
    if (lastSeen && lastSeen.present && lastSeen.emotion === 'calm' && Date.now() - lastTeachAt > 8000 && Math.random() < 0.35) await wv.learnBackground(snap);
  } catch { /* vision is best-effort */ }
}, 3000);

// ---------- Heartbeat: brain chemistry, mood, face ----------
let lastTick = performance.now(), lastSave = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = Math.min(5, (now - lastTick) / 1000);
  lastTick = now;
  if (eyes.on) {
    if (lastSeen && lastSeen.present) brain.chem.release({ oxytocin: 0.0015 * dt });       // company is comforting
    else if (lastSeen && now - (lastSeen.absentSince || now) > 15000) brain.chem.release({ cortisol: 0.004 * dt }); // missing you
  }
  brain.chem.tick(dt);
  eachFace(f => f.setChem && f.setChem(brain.chem.levels));
  if (!busy && now > faceState.holdUntil) {
    const mood = brain.chemFeel();
    if (mood.e !== faceState.emotion || Math.abs(mood.intensity - faceState.intensity) > 0.15) { setFaceEmotion(mood.e, mood.intensity); renderBabyMood(); }
  }
  if (view === 'brain') { D.renderChem(brain); D.renderMuscles(realFace ? realFace.muscles : null); D.renderSenses(eyes.on, lastSeen); }
  if (now - lastSave > 20000) { lastSave = now; brain.save(); }
}, 250);

// ---------- Voice ----------
const ears = new Ears({
  lang: settings.lang,
  onInterim: t => { $('input').value = t; },
  onFinal: (t, arousal) => { $('input').value = ''; handle(t, { voiceArousal: arousal }); },
  onState: on => $('micBtn').classList.toggle('listening', on),
});
$('micBtn').addEventListener('click', () => {
  if (!voiceSupport.listen) { toast('Voice input needs Chrome, Edge or Safari.'); return; }
  ears.lang = settings.lang;
  ears.listening ? ears.stop() : ears.start();
});

// ---------- Tabs ----------
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => show(b.dataset.view)));
function show(v) {
  view = v;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('active', s.id === `view-${v}`));
  if (v === 'brain') { renderDashboard(); net.start(); } else net.stop();
  if (v === 'settings') fillSettings();
}

function renderDashboard() {
  D.renderStats(brain);
  net.setData(brain.graph(60));
  D.renderRegions(brain);
  D.renderJourney(brain);
  D.renderRadar(brain);
  D.renderMood(brain);
  D.renderFacts(brain);
  D.renderInsights(brain);
  D.renderStyle(brain);
  D.renderMemories(brain);
  D.renderChem(brain);
  D.renderMuscles(realFace ? realFace.muscles : null);
  D.renderSenses(eyes.on, lastSeen);
  D.renderSeen(wv.words());
  $('thoughtJournal').innerHTML = D.thoughtItems(brain.state.thoughts, 40);
}
setInterval(() => { if (view === 'brain') D.renderRegions(brain); }, 2000);
window.addEventListener('resize', () => { if (view === 'brain') renderDashboard(); });

$('seenWords').addEventListener('click', e => {
  const w = e.target.closest('[data-forget]');
  if (!w) return;
  wv.forget(w.dataset.forget); brain.save(); D.renderSeen(wv.words());
});
let teachCanvas = null;
$('teachFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  teachCanvas = await squareCanvas(f, 320);
  toast('Picture ready. Type what it is and press Teach.');
  $('teachWord').focus();
});
$('teachBtn').addEventListener('click', async () => {
  const word = $('teachWord').value.trim().toLowerCase();
  if (!teachCanvas || !word) { toast('Choose a picture and type what it is.'); return; }
  $('teachBtn').disabled = true;
  try {
    await wv.learn(word, teachCanvas);
    brain.chem.release({ dopamine: 0.1 });
    brain.addThought(`Learned what a "${word}" looks like from a picture.`, 'learn');
    brain.save();
    D.renderSeen(wv.words());
    toast(`Learned "${word}" 👀`);
    teachCanvas = null; $('teachWord').value = '';
  } catch (err) { toast(`Couldn't learn that picture: ${err.message || err}`); }
  $('teachBtn').disabled = false;
});

// ---------- Settings ----------
function fillSettings() {
  $('setName').value = brain.state.name;
  $('setSpeak').checked = settings.speak;
  $('setLang').value = settings.lang;
  $('setKey').value = settings.apiKey;
  $('setModel').innerHTML = MODELS.map(m => `<option value="${m.id}">${m.label}</option>`).join('');
  $('setModel').value = settings.model;
  const opts = (sel, map, val) => { $(sel).innerHTML = Object.entries(map).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join(''); $(sel).value = val; };
  $('setFaceStyle').value = settings.faceMode;
  opts('setSkin', SKIN, settings.look.skin); opts('setEyes', EYES, settings.look.eyes); opts('setHair', HAIR, settings.look.hair);
  fillFaceNote();
  $('voiceSupportNote').textContent = `${voiceSupport.listen ? '🎙️ Voice input available.' : '🎙️ Voice input not supported in this browser (try Chrome/Edge/Safari).'} ${voiceSupport.speak ? '🔊 Speech available.' : ''}`;
}
function fillFaceNote() {
  const real = settings.faceMode === 'real';
  $('realOpts').hidden = !real;
  $('illusOpts').hidden = real && !!realFace;
  const own = !!localStorage.getItem(FACE_PHOTO_KEY);
  $('facePhotoNote').textContent = realFace
    ? (own ? 'Using your photo. Its face is moved by 19 virtual muscles.' : 'Using the built-in baby photo. Its face is moved by 19 virtual muscles.')
    : 'No baby photo yet, so the illustration is shown. Add a clear, front-facing baby photo with a calm expression and the muscles will bring it to life.';
  $('facePhotoClear').hidden = !own;
}
$('setName').addEventListener('change', e => { const n = e.target.value.trim(); if (n) { brain.state.name = n; brain.save(); renderHeader(); toast(`Hello, I'm ${n}!`); } });
$('setSpeak').addEventListener('change', e => { settings.speak = e.target.checked; saveSettings(); });
$('setLang').addEventListener('change', e => { settings.lang = e.target.value; saveSettings(); });
$('setKey').addEventListener('change', e => { settings.apiKey = e.target.value.trim(); saveSettings(); renderHeader(); toast(settings.apiKey ? 'Claude cortex connected.' : 'Using own brain.'); });
$('setModel').addEventListener('change', e => { settings.model = e.target.value; saveSettings(); renderHeader(); });
for (const [id, key] of [['setSkin', 'skin'], ['setEyes', 'eyes'], ['setHair', 'hair']]) {
  $(id).addEventListener('change', e => { settings.look = { ...settings.look, [key]: e.target.value }; saveSettings(); eachFace(f => f.setLook(settings.look)); });
}
$('setFaceStyle').addEventListener('change', async e => { settings.faceMode = e.target.value; saveSettings(); await buildFaces(); });
$('facePhotoInput').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const img = new Image(); img.src = URL.createObjectURL(file); await img.decode();
  const k = Math.min(1, 900 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(img.src);
  let url = c.toDataURL('image/jpeg', 0.88);
  try { localStorage.setItem(FACE_PHOTO_KEY, url); } catch { url = c.toDataURL('image/jpeg', 0.7); try { localStorage.setItem(FACE_PHOTO_KEY, url); } catch { toast('Not enough browser storage for that photo.'); return; } }
  settings.faceMode = 'real'; saveSettings(); $('setFaceStyle').value = 'real';
  toast('Finding the face in your photo…');
  await buildFaces();
  if (!realFace) localStorage.removeItem(FACE_PHOTO_KEY);
  else toast('Face is alive! 👶');
});
$('facePhotoClear').addEventListener('click', async () => { localStorage.removeItem(FACE_PHOTO_KEY); await buildFaces(); });
$('clearKey').addEventListener('click', () => { settings.apiKey = ''; $('setKey').value = ''; saveSettings(); renderHeader(); toast('Key removed. Using own brain.'); });

$('sleepBtn').addEventListener('click', () => {
  const r = brain.sleep();
  brain.save();
  addMsg('system', `😴 ${brain.state.name} slept: pruned ${r.pruned} weak connections${r.dream ? `, dreamed of ${r.dream}` : ''}.`);
  toast('Memories consolidated 🌙');
  renderLiveThoughts();
});

$('importChat').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  const text = await file.text();
  const n = brain.learnHistory(text.split(/\r?\n/), { onlyFrom: $('importFrom').value.trim() || null });
  brain.save();
  $('importResult').textContent = n ? `Learned from ${n} messages. Vocabulary is now ${Object.keys(brain.state.neurons).length} words.` : 'No matching messages found. Check the name filter.';
  renderHeader(); renderLiveThoughts();
  e.target.value = '';
});

$('exportBtn').addEventListener('click', () => {
  const blob = new Blob([brain.export()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${brain.state.name.toLowerCase()}-brain-day${Math.floor(brain.ageDays()) + 1}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});
$('importBrain').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  try { brain.import(await file.text()); brain.save(); location.reload(); }
  catch { toast('That file is not a valid brain backup.'); }
});

$('warpBtn').addEventListener('click', () => { brain.state.timeWarpDays += 7; brain.save(); renderHeader(); toast(`Simulated: now day ${Math.floor(brain.ageDays()) + 1}`); });
$('unwarpBtn').addEventListener('click', () => { brain.state.timeWarpDays = 0; brain.save(); renderHeader(); toast('Back to real time'); });
$('resetBtn').addEventListener('click', () => {
  if (!confirm(`Reset ${brain.state.name}'s brain? All memories and learning will be erased. Export a backup first if you want to keep it.`)) return;
  brain.reset(); brain.save(); location.reload();
});

// ---------- Toast ----------
let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3600);
}

// ---------- Boot ----------
async function boot() {
  D.renderLegend();
  D.bindMoodHover();
  const hist = brain.state.shortTerm.slice(-30);
  for (const m of hist) addMsg(m.role === 'user' ? 'user' : 'baby', m.text);
  if (!brain.state.messages) {
    addMsg('system', '✨ A new AI brain was just born. It knows nothing yet — every word you say becomes a neuron.\nTell it your name, how you feel, what you love. Turn on its eyes so it can see you. In 90 days it will grow into a mature, human-like mind shaped by you.');
    addMsg('baby', 'goo goo... 👶');
  } else if (brain.needsSleep()) {
    const r = brain.sleep();
    brain.save();
    addMsg('system', `😴 While you were away, ${brain.state.name} slept, pruned ${r.pruned} weak connections${r.dream ? ` and dreamed: ${r.dream}` : ''}.`);
  }
  brain._lastStage = brain.stage().id;
  faceState.emotion = brain.state.babyMood.e || 'calm';
  renderHeader();
  renderLiveThoughts();
  renderBabyMood();
  $('input').focus();
  bundledFace = await loadBundledFace();
  await buildFaces();
}
boot();

// For debugging in the browser console.
window.babyDebug = { brain, eyes, wv, get face() { return realFace; }, buildFaces };
