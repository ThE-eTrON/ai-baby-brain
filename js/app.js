import { Brain } from './brain.js';
import { EMOTION_META } from './emotions.js';
import { compose } from './language.js';
import { cortexReply, describeError, MODELS } from './cortex.js';
import { Ears, speak, voiceSupport } from './voice.js';
import * as D from './dashboard.js';
import { BabyFace, SKIN, EYES, HAIR } from './face.js';
import { PhotoFace, PHOTO_SLOTS, loadUploadedPhotos, saveUploadedPhotos, loadBundledPhotos, fileToSquareDataUrl } from './photoface.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SETTINGS_KEY = 'aibaby.settings.v2';
const settings = Object.assign({ speak: false, lang: 'en-US', apiKey: '', model: 'claude-opus-5-5', faceStyle: 'illustrated', look: { skin: 'medium', eyes: 'brown', hair: 'black' } },
  JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'));
const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

const brain = Brain.load(localStorage);
const net = new D.NeuralNet($('netCanvas'), $('moodTip'));
let busy = false;
let faces = [];
const eachFace = fn => faces.forEach(fn);
const faceState = { emotion: 'calm', intensity: 0.5 };
let bundledPhotos = {};
let uploadedPhotos = loadUploadedPhotos();
const photoSet = () => ({ ...bundledPhotos, ...uploadedPhotos });
function buildFaces() {
  eachFace(f => f.destroy && f.destroy());
  const photos = photoSet();
  const usePhoto = settings.faceStyle === 'photo' && photos.calm;
  faces = [['avatar', false], ['faceBig', true], ['facePreview', true]].map(([id, body]) =>
    usePhoto ? new PhotoFace($(id), { photos }) : new BabyFace($(id), { body }));
  eachFace(f => { f.setLook(settings.look); f.setStage(brain.stage().id); f.setEmotion(faceState.emotion, faceState.intensity); });
}
buildFaces();
loadBundledPhotos().then(b => { bundledPhotos = b; if (Object.keys(b).length) buildFaces(); });
function faceTalk(text) {
  eachFace(f => f.talk(true));
  clearTimeout(faceTalk.t);
  faceTalk.t = setTimeout(() => eachFace(f => f.talk(false)), Math.min(9000, 600 + text.length * 55));
}
let view = 'talk';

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
function addMsg(role, text, meta = '') {
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  div.innerHTML = esc(text) + (meta ? `<span class="meta">${esc(meta)}</span>` : '');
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

function renderMood(th) {
  const e = th.p.emotion;
  const m = EMOTION_META[e.dominant];
  $('userMood').innerHTML = `<span class="big">${e.neutral ? '😐' : m.emoji}</span><div><b>${e.neutral ? 'Neutral' : m.label}</b> <span class="muted">${e.neutral ? '' : Math.round(e.intensity * 100) + '%'}</span><div class="muted small">${e.cues.length ? 'from ' + e.cues.slice(0, 4).map(esc).join(', ') : 'no strong cues'}</div></div>`;
  $('valDot').style.left = `${50 + e.valence * 50}%`;
  $('aroFill').style.width = `${e.arousal * 100}%`;
  const bm = brain.state.babyMood;
  const bmeta = EMOTION_META[bm.e] || EMOTION_META.calm;
  faceState.emotion = bm.e; faceState.intensity = e.neutral ? 0.4 : e.intensity;
  eachFace(f => f.setEmotion(bm.e, faceState.intensity));
  $('babyMood').innerHTML = `<span class="big">${bmeta.emoji}</span><div><b>${bmeta.label}</b><div class="muted small">${e.valence < -0.2 ? (th.dev > 0.5 ? 'Staying steady to comfort you' : 'Feels your pain with you') : 'Feels what you feel'}</div></div>`;
}

function renderLiveThoughts() { $('liveThoughts').innerHTML = D.thoughtItems(brain.state.thoughts, 12); }

async function handle(text, opts = {}) {
  text = text.trim();
  if (!text || busy) return;
  busy = true;
  addMsg('user', text);
  const th = brain.think(text, opts);
  renderMood(th);
  renderLiveThoughts();
  net.pulse([...th.p.concepts, ...th.activated.map(a => a.w)]);
  renderHeader();

  const dots = typing();
  $('avatar').classList.add('talking');
  let reply = '';
  let meta = '';
  if (settings.apiKey) {
    let bubble = null;
    try {
      reply = await cortexReply(brain, th, {
        apiKey: settings.apiKey, model: settings.model,
        onText: t => {
          if (!bubble) { dots.remove(); bubble = addMsg('baby', ''); eachFace(f => f.talk(true)); }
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
    await new Promise(r => setTimeout(r, 450 + Math.random() * 600));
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
  $('thoughtJournal').innerHTML = D.thoughtItems(brain.state.thoughts, 40);
}
setInterval(() => { if (view === 'brain') D.renderRegions(brain); }, 2000);
window.addEventListener('resize', () => { if (view === 'brain') renderDashboard(); });

// ---------- Settings ----------
function fillSettings() {
  $('setName').value = brain.state.name;
  $('setSpeak').checked = settings.speak;
  $('setLang').value = settings.lang;
  $('setKey').value = settings.apiKey;
  $('setModel').innerHTML = MODELS.map(m => `<option value="${m.id}">${m.label}</option>`).join('');
  $('setModel').value = settings.model;
  const opts = (sel, map, val) => { $(sel).innerHTML = Object.entries(map).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join(''); $(sel).value = val; };
  $('setFaceStyle').value = settings.faceStyle;
  togglePhotoOpts();
  opts('setSkin', SKIN, settings.look.skin); opts('setEyes', EYES, settings.look.eyes); opts('setHair', HAIR, settings.look.hair);
  $('voiceSupportNote').textContent = `${voiceSupport.listen ? '🎙️ Voice input available.' : '🎙️ Voice input not supported in this browser (try Chrome/Edge/Safari).'} ${voiceSupport.speak ? '🔊 Speech available.' : ''}`;
}
$('setName').addEventListener('change', e => { const n = e.target.value.trim(); if (n) { brain.state.name = n; brain.save(); renderHeader(); toast(`Hello, I'm ${n}!`); } });
$('setSpeak').addEventListener('change', e => { settings.speak = e.target.checked; saveSettings(); });
$('setLang').addEventListener('change', e => { settings.lang = e.target.value; saveSettings(); });
$('setKey').addEventListener('change', e => { settings.apiKey = e.target.value.trim(); saveSettings(); renderHeader(); toast(settings.apiKey ? 'Claude cortex connected.' : 'Using own brain.'); });
$('setModel').addEventListener('change', e => { settings.model = e.target.value; saveSettings(); renderHeader(); });
for (const [id, key] of [['setSkin', 'skin'], ['setEyes', 'eyes'], ['setHair', 'hair']]) {
  $(id).addEventListener('change', e => { settings.look = { ...settings.look, [key]: e.target.value }; saveSettings(); eachFace(f => f.setLook(settings.look)); });
}
function togglePhotoOpts() {
  const photo = settings.faceStyle === 'photo';
  $('photoOpts').hidden = !photo;
  $('illusOpts').hidden = photo;
  const all = photoSet();
  $('photoSlots').innerHTML = PHOTO_SLOTS.map(s => `<label class="photo-slot ${all[s] ? '' : 'empty'}" style="${all[s] ? `background-image:url('${all[s]}')` : ''}" title="Upload ${s} photo"><input type="file" accept="image/*" data-slot="${s}" /><span>${s === 'calm' ? 'Calm *' : s.charAt(0).toUpperCase() + s.slice(1)}</span></label>`).join('');
}
$('setFaceStyle').addEventListener('change', e => {
  settings.faceStyle = e.target.value; saveSettings(); togglePhotoOpts(); buildFaces();
  if (settings.faceStyle === 'photo' && !photoSet().calm) toast('Add at least a Calm photo to show a real face.');
});
$('photoSlots').addEventListener('change', async e => {
  const slot = e.target.dataset.slot; const file = e.target.files[0];
  if (!slot || !file) return;
  try {
    uploadedPhotos[slot] = await fileToSquareDataUrl(file);
    if (!saveUploadedPhotos(uploadedPhotos)) { delete uploadedPhotos[slot]; toast('Not enough browser storage for that photo.'); return; }
    togglePhotoOpts(); buildFaces(); toast(`${slot} photo saved`);
  } catch { toast('Could not read that image.'); }
});
$('clearPhotos').addEventListener('click', () => { uploadedPhotos = {}; saveUploadedPhotos({}); togglePhotoOpts(); buildFaces(); toast('Uploaded photos removed.'); });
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
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

// ---------- Boot ----------
function boot() {
  D.renderLegend();
  D.bindMoodHover();
  const hist = brain.state.shortTerm.slice(-30);
  for (const m of hist) addMsg(m.role === 'user' ? 'user' : 'baby', m.text);
  if (!brain.state.messages) {
    addMsg('system', '✨ A new AI brain was just born. It knows nothing yet — every word you say becomes a neuron.\nTell it your name, how you feel, what you love. In 90 days it will grow into a mature, human-like mind shaped by you.');
    addMsg('baby', 'goo goo... 👶');
  } else if (brain.needsSleep()) {
    const r = brain.sleep();
    brain.save();
    addMsg('system', `😴 While you were away, ${brain.state.name} slept, pruned ${r.pruned} weak connections${r.dream ? ` and dreamed: ${r.dream}` : ''}.`);
  }
  brain._lastStage = brain.stage().id;
  faceState.emotion = brain.state.babyMood.e || 'calm';
  eachFace(f => f.setEmotion(faceState.emotion, 0.5));
  renderHeader();
  renderLiveThoughts();
  $('input').focus();
}
boot();
