// Virtual facial muscles. The brain (emotion + chemistry + what it sees) sets target
// activations; each muscle contracts and relaxes with its own speed, like real muscle.
// The face renderer reads the activations every frame. Pure module (no DOM).

export const MUSCLES = {
  zygomaticL:   { label: 'Zygomaticus major (L)',   role: 'Smile',            up: 9,  down: 4 },
  zygomaticR:   { label: 'Zygomaticus major (R)',   role: 'Smile',            up: 9,  down: 4 },
  depressorL:   { label: 'Depressor anguli oris (L)', role: 'Sad mouth',      up: 5,  down: 3 },
  depressorR:   { label: 'Depressor anguli oris (R)', role: 'Sad mouth',      up: 5,  down: 3 },
  frontalisInL: { label: 'Frontalis, inner (L)',    role: 'Worried brow',     up: 7,  down: 3 },
  frontalisInR: { label: 'Frontalis, inner (R)',    role: 'Worried brow',     up: 7,  down: 3 },
  frontalisOutL:{ label: 'Frontalis, outer (L)',    role: 'Raised brow',      up: 8,  down: 3 },
  frontalisOutR:{ label: 'Frontalis, outer (R)',    role: 'Raised brow',      up: 8,  down: 3 },
  corrugatorL:  { label: 'Corrugator (L)',          role: 'Frown',            up: 6,  down: 3 },
  corrugatorR:  { label: 'Corrugator (R)',          role: 'Frown',            up: 6,  down: 3 },
  oculiL:       { label: 'Orbicularis oculi (L)',   role: 'Squint, cheek up', up: 7,  down: 4 },
  oculiR:       { label: 'Orbicularis oculi (R)',   role: 'Squint, cheek up', up: 7,  down: 4 },
  lidL:         { label: 'Eyelid close (L)',        role: 'Blink',            up: 30, down: 14 },
  lidR:         { label: 'Eyelid close (R)',        role: 'Blink',            up: 30, down: 14 },
  levatorLid:   { label: 'Levator palpebrae',       role: 'Wide eyes',        up: 10, down: 4 },
  levatorLabii: { label: 'Levator labii',           role: 'Upper lip raise',  up: 6,  down: 3 },
  orbOris:      { label: 'Orbicularis oris',        role: 'Pucker, "O"',      up: 10, down: 6 },
  mentalis:     { label: 'Mentalis',                role: 'Pout, chin up',    up: 5,  down: 3 },
  jaw:          { label: 'Jaw (masseter relax)',    role: 'Mouth open',       up: 16, down: 12 },
};
export const MUSCLE_KEYS = Object.keys(MUSCLES);

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const sym = (o, k, v) => { o[k + 'L'] = v; o[k + 'R'] = v; };

// Facial Action Coding inspired presets.
function preset(emotion) {
  const t = {};
  switch (emotion) {
    case 'joy':      sym(t, 'zygomatic', 0.95); sym(t, 'oculi', 0.6); t.jaw = 0.38; sym(t, 'frontalisOut', 0.15); break;
    case 'love':     sym(t, 'zygomatic', 0.7); sym(t, 'oculi', 0.45); t.jaw = 0.06; break;
    case 'sadness':  sym(t, 'depressor', 0.85); sym(t, 'frontalisIn', 0.8); sym(t, 'corrugator', 0.35); t.mentalis = 0.6; sym(t, 'lid', 0.22); t.jaw = 0.08; break;
    case 'fear':     sym(t, 'frontalisIn', 0.75); sym(t, 'frontalisOut', 0.6); sym(t, 'corrugator', 0.35); t.levatorLid = 0.8; sym(t, 'depressor', 0.35); t.jaw = 0.22; break;
    case 'anger':    sym(t, 'corrugator', 0.95); sym(t, 'oculi', 0.35); t.levatorLabii = 0.45; t.orbOris = 0.3; sym(t, 'depressor', 0.3); t.mentalis = 0.3; break;
    case 'surprise': sym(t, 'frontalisIn', 0.8); sym(t, 'frontalisOut', 1); t.levatorLid = 0.9; t.jaw = 0.55; t.orbOris = 0.35; break;
    case 'curiosity': t.frontalisOutL = 0.55; t.frontalisInL = 0.3; sym(t, 'zygomatic', 0.22); t.levatorLid = 0.25; break;
    default:         sym(t, 'zygomatic', 0.16); break; // calm: faint relaxed smile
  }
  return t;
}

export class Muscles {
  constructor() {
    this.act = Object.fromEntries(MUSCLE_KEYS.map(k => [k, 0]));
    this.base = {};      // from emotion
    this.extra = {};     // from chemistry / mimicry / reflexes
    this.gaze = { x: 0, y: 0, tx: 0, ty: 0 };
    this.head = { tilt: 0, turn: 0, nod: 0, tTilt: 0, tTurn: 0, tNod: 0 };
    this.blinkT = 0; this.nextBlink = 1.5; this.blinkDouble = false;
    this.speech = null;
    this.saccadeT = 0;
    this.watching = false; // looking at a real person (camera)
    this.time = 0;
  }

  setEmotion(emotion, intensity = 0.6) {
    const k = 0.35 + 0.65 * clamp(intensity);
    const p = preset(emotion);
    this.base = Object.fromEntries(Object.entries(p).map(([m, v]) => [m, v * k]));
    this.emotion = emotion;
    this.head.tTilt = emotion === 'curiosity' ? -7 : emotion === 'love' ? 4 : emotion === 'sadness' ? 2 : 0;
    this.head.tNod = emotion === 'sadness' ? 3 : emotion === 'joy' ? -1.5 : 0;
  }

  /** Chemistry adds tone on top of the expression (e.g. stress tenses the brow). */
  setChem(l) {
    const e = {};
    const over = (v, b) => Math.max(0, v - b);
    sym(e, 'zygomatic', over(l.dopamine, 0.45) * 0.8 + over(l.oxytocin, 0.4) * 0.5);
    sym(e, 'oculi', over(l.dopamine, 0.5) * 0.5);
    sym(e, 'corrugator', over(l.cortisol, 0.35) * 0.9);
    sym(e, 'frontalisIn', over(l.cortisol, 0.35) * 0.8);
    sym(e, 'depressor', over(l.cortisol, 0.45) * 0.7);
    e.levatorLid = over(l.noradrenaline, 0.4) * 1.1;
    this.extra = e;
    this.alert = l.noradrenaline;
  }

  /** Look at a point: x,y in -1..1 (screen space, + is right/down). */
  lookAt(x, y) { this.gaze.tx = clamp(x, -1, 1); this.gaze.ty = clamp(y, -1, 1); this.watching = true; }
  lookAway() { this.watching = false; }

  blink() { if (this.blinkT <= 0) this.blinkT = 0.2; }

  /** Lip-sync: drive jaw/lips from text for roughly the time it takes to say it. */
  say(text) {
    const clean = text.replace(/\p{Extended_Pictographic}|\*[^*]*\*/gu, '').toLowerCase();
    const frames = [];
    for (const ch of clean) {
      if ('aeiá'.includes(ch)) frames.push({ jaw: 0.55, oris: 0 });
      else if ('ou'.includes(ch)) frames.push({ jaw: 0.35, oris: 0.7 });
      else if ('mbp'.includes(ch)) frames.push({ jaw: 0.0, oris: 0.1 });
      else if (ch === ' ' || ',.!?'.includes(ch)) frames.push({ jaw: 0.05, oris: 0 });
      else if (/\p{L}/u.test(ch)) frames.push({ jaw: 0.25, oris: 0.05 });
    }
    this.speech = frames.length ? { frames, i: 0, t: 0, rate: 14 } : null;
  }
  get speaking() { return !!this.speech; }
  stopSpeaking() { this.speech = null; }

  step(dt) {
    this.time += dt;
    // Blinks: babies blink rarely (every 3–8 s), sometimes twice; more when alert.
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blink();
      this.blinkDouble = Math.random() < 0.18;
      this.nextBlink = (this.blinkDouble ? 0.35 : 3 + Math.random() * 5) * (this.alert > 0.6 ? 0.6 : 1);
    }
    let blinkClose = 0;
    if (this.blinkT > 0) { this.blinkT -= dt; const ph = 1 - this.blinkT / 0.2; blinkClose = ph < 0.4 ? ph / 0.4 : Math.max(0, 1 - (ph - 0.4) / 0.6); }

    // Speech frames.
    let sJaw = 0, sOris = 0;
    if (this.speech) {
      const sp = this.speech;
      sp.t += dt * sp.rate;
      const i = Math.floor(sp.t);
      if (i >= sp.frames.length) this.speech = null;
      else {
        const a = sp.frames[i], b = sp.frames[Math.min(i + 1, sp.frames.length - 1)], f = sp.t - i;
        sJaw = a.jaw + (b.jaw - a.jaw) * f; sOris = a.oris + (b.oris - a.oris) * f;
      }
    }

    // Idle life: tiny saccades and breathing-like drift when not tracking a person.
    this.saccadeT -= dt;
    if (this.saccadeT <= 0) {
      this.saccadeT = 0.6 + Math.random() * 2.2;
      if (!this.watching) { this.gaze.tx = (Math.random() - 0.5) * 0.9; this.gaze.ty = (Math.random() - 0.5) * 0.5; }
      else { this.gaze.jx = (Math.random() - 0.5) * 0.08; this.gaze.jy = (Math.random() - 0.5) * 0.06; }
    }
    const gk = 1 - Math.exp(-dt * 18);
    this.gaze.x += ((this.gaze.tx + (this.gaze.jx || 0)) - this.gaze.x) * gk;
    this.gaze.y += ((this.gaze.ty + (this.gaze.jy || 0)) - this.gaze.y) * gk;
    const hk = 1 - Math.exp(-dt * 2.5);
    this.head.tilt += (this.head.tTilt + Math.sin(this.time * 0.5) * 0.8 - this.head.tilt) * hk;
    this.head.turn += (this.gaze.x * 4 - this.head.turn) * hk;
    this.head.nod += (this.head.tNod + this.gaze.y * 2 + Math.sin(this.time * 1.6) * 0.25 - this.head.nod) * hk;

    for (const m of MUSCLE_KEYS) {
      let target = clamp((this.base[m] || 0) + (this.extra[m] || 0));
      if (m === 'lidL' || m === 'lidR') target = Math.max(target, blinkClose);
      if (m === 'jaw' && this.speech) target = Math.max(target * 0.4, sJaw);
      if (m === 'orbOris' && this.speech) target = Math.max(target * 0.5, sOris);
      if (m === 'levatorLid' && (this.act.lidL > 0.3)) target = 0;
      const { up, down } = MUSCLES[m];
      const rate = target > this.act[m] ? up : down;
      this.act[m] += (target - this.act[m]) * (1 - Math.exp(-dt * rate));
    }
    return this.act;
  }
}
