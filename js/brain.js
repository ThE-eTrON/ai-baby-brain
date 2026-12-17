// The AI Baby Brain: perceives, feels, remembers, learns and grows over 90 days.
// Pure ES module (no DOM), so it runs in the browser and in Node tests.

import { detectEmotion, tokenize, EMOTIONS, EMOTION_META, emptyVector } from './emotions.js';
import { Chemistry, newChemState } from './chemistry.js';

export const DAY = 86400000;
export const MATURITY_DAYS = 90;
export const XP_TARGET = 2500;

export const STAGES = [
  { id: 0, name: 'Newborn',     icon: '👶', from: 0.00, desc: 'Babbles, copies sounds and feels your mood.' },
  { id: 1, name: 'Infant',      icon: '🍼', from: 0.08, desc: 'Says single words and short pairs; knows your name.' },
  { id: 2, name: 'Toddler',     icon: '🧸', from: 0.25, desc: 'Short sentences, asks "why?", remembers facts about you.' },
  { id: 3, name: 'Child',       icon: '🎒', from: 0.50, desc: 'Real conversations, recalls past moments, shows empathy.' },
  { id: 4, name: 'Adolescent',  icon: '🎧', from: 0.75, desc: 'Reasons about patterns in your feelings; has opinions.' },
  { id: 5, name: 'Mature Mind', icon: '🧠', from: 0.97, desc: 'Thinks, reflects and understands you like a close human.' },
];

export const REGIONS = {
  amygdala:    { label: 'Amygdala',      role: 'Feels emotions' },
  hippocampus: { label: 'Hippocampus',   role: 'Stores memories' },
  wernicke:    { label: "Wernicke's",    role: 'Understands words' },
  broca:       { label: "Broca's",       role: 'Forms speech' },
  temporal:    { label: 'Temporal lobe', role: 'Vocabulary' },
  prefrontal:  { label: 'Prefrontal',    role: 'Reasoning & insight' },
  cerebellum:  { label: 'Cerebellum',    role: 'Habits & style' },
};

const STOPWORDS = new Set(('a an the and or but if then so of to in on at by for with from up down is am are was were be been ' +
  'being i me my mine you your yours he she it its we our they them their this that these those there here what which who whom ' +
  'do does did doing have has had having will would can could should shall may might must just very too also not no yes ok okay ' +
  'im i\'m it\'s dont don\'t its u ur r ya yeah hmm hm oh ah um like get got go going gonna wanna about into than as all any some ' +
  'more most much many how why when where s t ll ve re d m name called today feel feeling really hai hain ka ki ke ko se me mein ho tha thi aur bhi to na ye wo kya').split(/\s+/));

const LIMITS = { neurons: 4000, synapses: 16000, episodic: 400, shortTerm: 40, thoughts: 80, moods: 3000, dreams: 30 };

export function dateKey(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function clamp(x, a = 0, b = 1) { return Math.max(a, Math.min(b, x)); }
function pairKey(a, b) { return a < b ? `${a}|${b}` : `${b}|${a}`; }
function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

export function newBrainState(now = Date.now()) {
  return {
    version: 2,
    name: 'Baby',
    birth: now,
    timeWarpDays: 0,
    xp: 0,
    messages: 0,
    neurons: {},          // word -> {c, first, last, emo:{}}
    synapses: {},         // "a|b" -> weight (Hebbian)
    shortTerm: [],        // recent dialogue
    episodic: [],         // emotionally important memories
    facts: { userName: null, likes: [], dislikes: [], people: {}, places: [], work: null, favorites: {}, age: null, misc: [] },
    style: { msgs: 0, avgLen: 0, emojiRate: 0, questionRate: 0, exclaimRate: 0, capsRate: 0, hours: Array(24).fill(0), phrases: {} },
    moodHistory: [],      // user's mood: {t, e, i, v, a}
    babyMood: { v: 0.3, a: 0.4, e: 'calm' },
    regions: Object.fromEntries(Object.keys(REGIONS).map(r => [r, { act: 0, dev: 0.02, last: now }])),
    daily: {},            // dateKey -> {msgs, newWords, emo:{}, v}
    thoughts: [],
    dreams: [],
    sleeps: 0,
    lastSleepDay: dateKey(now),
    pruned: 0,
    chem: newChemState(),
    seen: [],             // visual words: {w, q (embedding), thumb, t, n}
  };
}

export class Brain {
  constructor(state = null, { storage = null, clock = () => Date.now() } = {}) {
    this.storage = storage;
    this.clock = clock;
    this.state = state ? migrate(state) : newBrainState(clock());
    this.wireChem();
  }

  static load(storage, key = 'aibaby.brain.v2', opts = {}) {
    let state = null;
    try { const raw = storage && storage.getItem(key); if (raw) state = JSON.parse(raw); } catch { state = null; }
    const b = new Brain(state, { storage, ...opts });
    b.key = key;
    return b;
  }

  save() {
    if (!this.storage) return;
    try { this.storage.setItem(this.key || 'aibaby.brain.v2', JSON.stringify(this.state)); }
    catch { this.prune(true); try { this.storage.setItem(this.key || 'aibaby.brain.v2', JSON.stringify(this.state)); } catch { /* full */ } }
  }

  wireChem() { this.chem = new Chemistry(this.state.chem); this.state.chem = this.chem.state; }

  now() { return this.clock() + this.state.timeWarpDays * DAY; }

  // ---------- Growth ----------
  ageDays() { return (this.now() - this.state.birth) / DAY; }

  development() {
    const time = clamp(this.ageDays() / MATURITY_DAYS);
    const exp = clamp(this.state.xp / XP_TARGET);
    // Time sets the pace (3 months), experience fills the brain. Both are needed for full maturity.
    return clamp(0.6 * time + 0.4 * exp);
  }

  stage() {
    const d = this.development();
    let s = STAGES[0];
    for (const st of STAGES) if (d >= st.from) s = st;
    return s;
  }

  nextStage() { return STAGES[this.stage().id + 1] || null; }

  // ---------- Perception + learning ----------
  personalLexicon() {
    const lex = {};
    for (const [w, n] of Object.entries(this.state.neurons)) {
      if (n.c < 3 || STOPWORDS.has(w)) continue;
      const total = EMOTIONS.reduce((s, e) => s + (n.emo[e] || 0), 0);
      if (total < 1) continue;
      const dist = {};
      let max = 0;
      for (const e of EMOTIONS) { dist[e] = (n.emo[e] || 0) / total; max = Math.max(max, dist[e]); }
      if (max >= 0.5) lex[w] = dist;
    }
    return lex;
  }

  /** Emotional trigger words the brain has learned are personal to you. */
  triggers(limit = 12) {
    const out = [];
    for (const [w, dist] of Object.entries(this.personalLexicon())) {
      const e = EMOTIONS.reduce((a, b) => (dist[b] > dist[a] ? b : a), EMOTIONS[0]);
      out.push({ word: w, emotion: e, strength: dist[e], count: this.state.neurons[w].c });
    }
    return out.sort((a, b) => b.count * b.strength - a.count * a.strength).slice(0, limit);
  }

  perceive(text, { voiceArousal = null } = {}) {
    const personalWeight = 0.15 + 0.45 * this.development();
    const emotion = detectEmotion(text, this.personalLexicon(), personalWeight, voiceArousal);
    const tokens = tokenize(text);
    const concepts = tokens.filter(w => w.length > 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
    const facts = extractFacts(text, this.state.facts.userName);
    const known = tokens.filter(w => this.state.neurons[w]).length;
    return { text, tokens, concepts, emotion, facts, familiarity: tokens.length ? known / tokens.length : 0 };
  }

  /** Learn from a message you wrote. `weight` < 1 for bulk-imported history. */
  learn(p, { weight = 1, record = true } = {}) {
    const s = this.state;
    const t = this.now();
    let newWords = 0;
    const emo = p.emotion;

    // Temporal lobe: vocabulary neurons, each tagged with the feelings it appeared with.
    for (const w of p.tokens) {
      let n = s.neurons[w];
      if (!n) { n = s.neurons[w] = { c: 0, first: t, last: t, emo: {} }; newWords++; }
      n.c += weight;
      n.last = t;
      if (!emo.neutral) n.emo[emo.dominant] = (n.emo[emo.dominant] || 0) + emo.intensity * weight;
    }

    // Hebbian learning: concepts that fire together wire together. Dopamine strengthens it, stress weakens it.
    const gain = this.chem.learningGain();
    const cs = [...new Set(p.concepts)].slice(0, 14);
    for (let i = 0; i < cs.length; i++) {
      for (let j = i + 1; j < Math.min(cs.length, i + 5); j++) {
        const k = pairKey(cs[i], cs[j]);
        s.synapses[k] = Math.min(50, (s.synapses[k] || 0) + weight * (1 + emo.intensity) * gain);
      }
    }

    // Communication style (cerebellum): an exponential moving average of how you talk.
    const st = s.style;
    const a = Math.max(0.02, 1 / (st.msgs + 1)) * weight;
    const emojiCount = (p.text.match(/\p{Extended_Pictographic}/gu) || []).length;
    const letters = p.text.replace(/[^A-Za-z]/g, '');
    st.avgLen += (p.tokens.length - st.avgLen) * a;
    st.emojiRate += ((emojiCount > 0 ? 1 : 0) - st.emojiRate) * a;
    st.questionRate += ((p.text.includes('?') ? 1 : 0) - st.questionRate) * a;
    st.exclaimRate += ((p.text.includes('!') ? 1 : 0) - st.exclaimRate) * a;
    st.capsRate += ((letters.length > 3 && letters === letters.toUpperCase() ? 1 : 0) - st.capsRate) * a;
    st.msgs += weight;
    if (record) st.hours[new Date(t).getHours()] += 1;
    for (let i = 0; i + 1 < p.tokens.length; i++) {
      const ph = `${p.tokens[i]} ${p.tokens[i + 1]}`;
      if (STOPWORDS.has(p.tokens[i]) && STOPWORDS.has(p.tokens[i + 1])) continue;
      st.phrases[ph] = (st.phrases[ph] || 0) + weight;
    }

    // Facts about you.
    const f = s.facts;
    const fx = p.facts;
    if (fx.userName) f.userName = fx.userName;
    if (fx.babyName) s.name = fx.babyName;
    if (fx.age) f.age = fx.age;
    if (fx.work) f.work = fx.work;
    for (const l of fx.likes) { if (!f.likes.includes(l)) f.likes.push(l); f.dislikes = f.dislikes.filter(x => x !== l); }
    for (const l of fx.dislikes) { if (!f.dislikes.includes(l)) f.dislikes.push(l); f.likes = f.likes.filter(x => x !== l); }
    for (const u of fx.unlikes) f.likes = f.likes.filter(x => !similar(x, u));
    for (const w of fx.forget) this.forget(w);
    for (const pl of fx.places) if (!f.places.includes(pl)) f.places.push(pl);
    Object.assign(f.people, fx.people);
    Object.assign(f.favorites, fx.favorites);
    f.likes = f.likes.slice(-40); f.dislikes = f.dislikes.slice(-40); f.places = f.places.slice(-20);

    // Your mood timeline.
    if (record) {
      s.moodHistory.push({ t, e: emo.dominant, i: +emo.intensity.toFixed(2), v: +emo.valence.toFixed(2), a: +emo.arousal.toFixed(2), n: emo.neutral ? 1 : 0 });
      if (s.moodHistory.length > LIMITS.moods) s.moodHistory.splice(0, s.moodHistory.length - LIMITS.moods);
    }

    // Hippocampus: emotionally strong or fact-bearing moments become episodic memories.
    const hasFact = fx.any && !fx.forget.length; // "forget X" should not itself become a memory
    const novelty = p.tokens.length ? newWords / p.tokens.length : 0;
    const importance = emo.intensity * 0.6 + (hasFact ? 0.5 : 0) + novelty * 0.15;
    if (record && (importance > 0.35 || hasFact)) {
      s.episodic.push({ t, text: p.text.slice(0, 280), e: emo.dominant, i: +emo.intensity.toFixed(2), imp: +importance.toFixed(2), c: cs.slice(0, 8), r: 0 });
      if (s.episodic.length > LIMITS.episodic) {
        s.episodic.sort((x, y) => (y.imp + y.r * 0.1) - (x.imp + x.r * 0.1));
        s.episodic.length = LIMITS.episodic;
        s.episodic.sort((x, y) => x.t - y.t);
      }
    }

    // Daily diary.
    const dk = dateKey(t);
    const day = s.daily[dk] || (s.daily[dk] = { msgs: 0, newWords: 0, emo: {}, v: 0 });
    if (record) {
      day.msgs += 1;
      day.v += (emo.valence - day.v) / day.msgs;
      if (!emo.neutral) day.emo[emo.dominant] = (day.emo[emo.dominant] || 0) + emo.intensity;
    }
    day.newWords += newWords;

    // Experience: every message teaches; new words and feelings teach more.
    const gained = weight * (1 + newWords * 0.4 + emo.intensity * 0.5 + (hasFact ? 1 : 0)) * gain;
    s.xp += gained;
    if (record) s.messages += 1;

    // Region activity + development.
    this.stimulate({
      temporal: clamp(newWords / 4 + 0.2),
      wernicke: clamp(0.3 + p.familiarity * 0.7),
      amygdala: clamp(emo.intensity),
      hippocampus: importance > 0.35 || hasFact ? clamp(0.4 + importance) : 0.15,
      cerebellum: 0.35,
    }, weight);

    if (Object.keys(s.neurons).length > LIMITS.neurons || Object.keys(s.synapses).length > LIMITS.synapses) this.prune();
    return { newWords, xp: gained };
  }

  stimulate(map, weight = 1) {
    const t = this.now();
    const dev = this.development();
    for (const [r, v] of Object.entries(map)) {
      const reg = this.state.regions[r];
      if (!reg) continue;
      reg.act = clamp(this.regionActivity(r) * 0.4 + v * 0.8);
      reg.last = t;
      // A region can't develop far beyond the whole brain, like real neural maturation.
      reg.dev = Math.min(clamp(dev + 0.15), reg.dev + 0.004 * v * weight);
    }
  }

  regionActivity(r) {
    const reg = this.state.regions[r];
    const mins = (this.now() - reg.last) / 60000;
    return reg.act * Math.exp(-mins / 3);
  }

  // ---------- Thinking ----------
  /** Spreading activation through synapses from the concepts you just mentioned. */
  activate(concepts, depth = 2, limit = 8) {
    const act = {};
    let frontier = Object.fromEntries([...new Set(concepts)].map(c => [c, 1]));
    const adj = this.adjacency();
    for (let d = 0; d < depth; d++) {
      const next = {};
      for (const [c, energy] of Object.entries(frontier)) {
        for (const [nb, w] of adj[c] || []) {
          if (concepts.includes(nb)) continue;
          const e = energy * Math.min(1, w / 6) * 0.7;
          if (e < 0.05) continue;
          next[nb] = (next[nb] || 0) + e;
        }
      }
      for (const [k, v] of Object.entries(next)) act[k] = (act[k] || 0) + v;
      frontier = next;
    }
    return Object.entries(act).sort((a, b) => b[1] - a[1]).slice(0, limit).map(([w, e]) => ({ w, e }));
  }

  adjacency() {
    if (this._adjCache && this._adjCache.n === Object.keys(this.state.synapses).length && this._adjCache.x === this.state.xp) return this._adjCache.adj;
    const adj = {};
    for (const [k, w] of Object.entries(this.state.synapses)) {
      const [a, b] = k.split('|');
      (adj[a] || (adj[a] = [])).push([b, w]);
      (adj[b] || (adj[b] = [])).push([a, w]);
    }
    for (const list of Object.values(adj)) list.sort((x, y) => y[1] - x[1]);
    this._adjCache = { n: Object.keys(this.state.synapses).length, x: this.state.xp, adj };
    return adj;
  }

  recall(concepts, limit = 2) {
    const set = new Set(concepts);
    const now = this.now();
    return this.state.episodic
      .map(m => {
        const overlap = m.c.filter(c => set.has(c)).length;
        const ageDays = (now - m.t) / DAY;
        return { m, score: overlap * 1.2 + m.imp * 0.5 - Math.min(ageDays, 60) * 0.005 };
      })
      // Don't bring up the same memory again for a while (avoids repeating itself).
      .filter(x => x.score > 1 && (now - x.m.t) > 30000 && now - (x.m.lr || 0) > 20 * 60000)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(x => { x.m.r += 1; x.m.lr = now; return x.m; });
  }

  /** Empathy: the baby's own mood moves toward yours, and with maturity learns to soothe. */
  feel(emotion) {
    const bm = this.state.babyMood;
    const dev = this.development();
    const contagion = 0.6 - dev * 0.35;
    let targetV = emotion.valence;
    if (emotion.valence < -0.2) targetV = emotion.valence * (1 - dev) + 0.3 * dev; // learns to stay steady for you
    bm.v = clamp(bm.v + (targetV - bm.v) * contagion, -1, 1);
    bm.a = clamp(bm.a + (emotion.arousal - bm.a) * contagion);
    if (emotion.neutral) bm.e = bm.v > 0.2 ? 'joy' : 'calm';
    else if (emotion.valence < -0.2) bm.e = dev > 0.5 ? 'love' : emotion.dominant;
    else bm.e = emotion.dominant;
    // The baby's own chemistry has the final say when it is strong.
    const ca = this.chem.affect();
    bm.v = clamp(bm.v * 0.55 + ca.valence * 0.45, -1, 1);
    bm.a = clamp(bm.a * 0.6 + ca.arousal * 0.4);
    if (ca.emotion !== 'calm' && ca.intensity > 0.5 && !(bm.e === 'love' && ca.emotion === 'sadness')) bm.e = ca.emotion;
    return bm;
  }

  /** Deliberately forget something you asked it to forget. */
  forget(word) {
    const s = this.state, f = s.facts;
    const sim = x => typeof x === 'string' && similar(x, word);
    f.likes = f.likes.filter(x => !sim(x)); f.dislikes = f.dislikes.filter(x => !sim(x)); f.places = f.places.filter(x => !sim(x));
    if (sim(f.work)) f.work = null;
    for (const [k, v] of Object.entries(f.favorites)) if (sim(v) || sim(k)) delete f.favorites[k];
    for (const [k, v] of Object.entries(f.people)) if (sim(v) || sim(k)) delete f.people[k];
    const parts = tokenize(word);
    const hit = t => tokenize(t).some(x => parts.some(p => similar(x, p)));
    const before = s.episodic.length;
    s.episodic = s.episodic.filter(m => !hit(m.text));
    for (const w of Object.keys(s.neurons)) if (parts.some(p => similar(w, p))) s.neurons[w].c *= 0.1;
    for (const k of Object.keys(s.synapses)) if (k.split('|').some(w => parts.some(p => similar(w, p)))) delete s.synapses[k];
    this._adjCache = null;
    this.addThought(`Forgot "${word}" as you asked (${before - s.episodic.length} memories let go).`, 'sleep');
  }

  /** Mood driven only by chemistry (used between messages, e.g. while it watches you). */
  chemFeel() {
    const bm = this.state.babyMood;
    const ca = this.chem.affect();
    bm.v = clamp(bm.v * 0.8 + ca.valence * 0.2, -1, 1);
    bm.a = clamp(bm.a * 0.8 + ca.arousal * 0.2);
    if (ca.intensity > 0.5 || ca.emotion === 'calm') bm.e = ca.emotion === 'calm' && bm.e === 'curiosity' ? 'curiosity' : ca.emotion;
    return { ...bm, intensity: ca.intensity };
  }

  /** What a message does to the baby's chemistry. */
  chemReact(p) {
    const e = p.emotion;
    const t = p.text.toLowerCase();
    const d = {};
    const add = (k, v) => { d[k] = (d[k] || 0) + v; };
    if (!e.neutral) {
      if (e.valence > 0) { add('dopamine', 0.18 * e.intensity); add('serotonin', 0.03); }
      if (e.dominant === 'love') add('oxytocin', 0.25 * e.intensity + 0.05);
      if (e.dominant === 'joy') add('oxytocin', 0.06);
      if (e.valence < 0) { add('cortisol', 0.14 * e.intensity); add('oxytocin', 0.04); } // feels your pain, wants to be close
      if (e.dominant === 'anger') add('noradrenaline', 0.15 * e.intensity);
      if (e.dominant === 'surprise' || e.arousal > 0.75) add('noradrenaline', 0.2 * e.arousal);
    }
    if (/(good (baby|boy|girl|job)|well done|clever|smart|proud of you|great job|shabash|bravo|you did it|yes!|correct|that's right)/.test(t)) add('dopamine', 0.32);
    if (this.state.name && t.includes(this.state.name.toLowerCase())) { add('oxytocin', 0.08); add('noradrenaline', 0.08); }
    const away = this.state.shortTerm.length ? this.now() - this.state.shortTerm[this.state.shortTerm.length - 1].t : Infinity;
    if (away > 6 * 3600000) { add('oxytocin', 0.3); add('dopamine', 0.15); } // you came back
    add('noradrenaline', 0.05); // any contact gets attention
    this.chem.release(d);
    return d;
  }

  /** Higher reasoning: patterns the brain has noticed about you. */
  insights() {
    const s = this.state;
    const out = [];
    const moods = s.moodHistory.filter(m => !m.n);
    if (moods.length >= 8) {
      const byPart = { morning: [], afternoon: [], evening: [], night: [] };
      for (const m of moods) {
        const h = new Date(m.t).getHours();
        (h < 5 ? byPart.night : h < 12 ? byPart.morning : h < 17 ? byPart.afternoon : h < 22 ? byPart.evening : byPart.night).push(m.v);
      }
      const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
      const parts = Object.entries(byPart).filter(([, v]) => v.length >= 3).map(([k, v]) => [k, avg(v)]);
      if (parts.length >= 2) {
        parts.sort((a, b) => b[1] - a[1]);
        out.push({ kind: 'time', text: `You seem happiest in the ${parts[0][0]} and lowest in the ${parts[parts.length - 1][0]}.` });
      }
      const recent = moods.filter(m => m.t > this.now() - 7 * DAY);
      const prior = moods.filter(m => m.t <= this.now() - 7 * DAY && m.t > this.now() - 14 * DAY);
      if (recent.length >= 4 && prior.length >= 4) {
        const d = avg(recent.map(m => m.v)) - avg(prior.map(m => m.v));
        if (Math.abs(d) > 0.1) out.push({ kind: 'trend', text: d > 0 ? 'Your mood this week is brighter than last week. 🌤️' : 'This week feels heavier for you than last week. I am here. 🤍' });
      }
      const counts = {};
      for (const m of moods.slice(-60)) counts[m.e] = (counts[m.e] || 0) + m.i;
      const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      if (top) out.push({ kind: 'dominant', text: `Lately your strongest feeling is ${EMOTION_META[top[0]].label.toLowerCase()} ${EMOTION_META[top[0]].emoji}.` });
    }
    for (const tr of this.triggers(3)) {
      out.push({ kind: 'trigger', text: `When you talk about "${tr.word}", you usually feel ${EMOTION_META[tr.emotion].label.toLowerCase()} ${EMOTION_META[tr.emotion].emoji}.` });
    }
    const st = s.style;
    if (st.msgs >= 10) {
      const bits = [];
      bits.push(st.avgLen < 6 ? 'short, quick messages' : st.avgLen < 15 ? 'medium-length messages' : 'long, detailed messages');
      if (st.emojiRate > 0.3) bits.push('lots of emoji');
      if (st.questionRate > 0.35) bits.push('many questions');
      if (st.exclaimRate > 0.3) bits.push('energy (!)');
      out.push({ kind: 'style', text: `Your style: ${bits.join(', ')}.` });
    }
    return out;
  }

  addThought(text, kind = 'think') {
    this.state.thoughts.push({ t: this.now(), text, kind });
    if (this.state.thoughts.length > LIMITS.thoughts) this.state.thoughts.splice(0, this.state.thoughts.length - LIMITS.thoughts);
  }

  /** Full cognitive cycle for one message. Returns everything the speech layer needs. */
  think(text, opts = {}) {
    const p = this.perceive(text, opts);
    const learned = this.learn(p);
    const chem = this.chemReact(p);
    const babyMood = this.feel(p.emotion);
    const activated = this.activate(p.concepts);
    const memories = this.recall(p.concepts);
    const dev = this.development();
    this.stimulate({ prefrontal: clamp(activated.length / 8 * dev + (memories.length ? 0.3 : 0)), hippocampus: memories.length ? 0.8 : 0.1 });

    const parts = [];
    if (!p.emotion.neutral) parts.push(`Felt your ${p.emotion.dominant} ${EMOTION_META[p.emotion.dominant].emoji} (${Math.round(p.emotion.intensity * 100)}%) from ${p.emotion.cues.slice(0, 3).map(c => `"${c}"`).join(', ') || 'your tone'}.`);
    if (learned.newWords) parts.push(`Learned ${learned.newWords} new word${learned.newWords > 1 ? 's' : ''}.`);
    if (activated.length) parts.push(`Thinking of: ${activated.slice(0, 4).map(a => a.w).join(' → ')}.`);
    if (memories.length) parts.push(`Remembered: "${memories[0].text.slice(0, 60)}${memories[0].text.length > 60 ? '…' : ''}"`);
    if (p.facts.any) parts.push(`Stored a fact about you.`);
    if (parts.length) this.addThought(parts.join(' '));

    const before = this._lastStage ?? this.stage().id;
    const st = this.stage();
    let grewUp = null;
    if (st.id > before) { grewUp = st; this.addThought(`I grew into ${/^[AEIOU]/.test(st.name) ? 'an' : 'a'} ${st.name}! ${st.icon}`, 'milestone'); }
    this._lastStage = st.id;

    this.state.shortTerm.push({ role: 'user', text, t: this.now(), e: p.emotion.dominant });
    if (this.state.shortTerm.length > LIMITS.shortTerm) this.state.shortTerm.splice(0, this.state.shortTerm.length - LIMITS.shortTerm);
    return { p, learned, babyMood, chem, activated, memories, stage: st, dev, grewUp };
  }

  remember(role, text) {
    this.state.shortTerm.push({ role, text, t: this.now() });
    if (role === 'baby') this.stimulate({ broca: clamp(0.3 + tokenize(text).length / 25) });
    if (this.state.shortTerm.length > LIMITS.shortTerm) this.state.shortTerm.splice(0, this.state.shortTerm.length - LIMITS.shortTerm);
  }

  /** Bulk-learn from your past chats (e.g. an exported chat .txt). */
  learnHistory(lines, { onlyFrom = null } = {}) {
    let n = 0;
    for (let raw of lines) {
      // WhatsApp style: "12/31/24, 9:41 PM - Name: message"
      const m = raw.match(/^\[?\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4},?\s+[\d:]+\s*(?:[AaPp][Mm])?\]?\s*[-–]?\s*([^:]{1,40}):\s(.*)$/);
      if (m) {
        if (onlyFrom && m[1].trim().toLowerCase() !== onlyFrom.trim().toLowerCase()) continue;
        raw = m[2];
      } else if (onlyFrom) continue;
      const text = raw.trim();
      if (!text || text.length < 2 || /<media omitted>|this message was deleted/i.test(text)) continue;
      const p = this.perceive(text);
      this.learn(p, { weight: 0.25, record: false });
      n++;
    }
    if (n) this.addThought(`Studied ${n} of your past messages to learn how you talk.`, 'learn');
    return n;
  }

  // ---------- Sleep: memory consolidation + synaptic pruning + dreams ----------
  needsSleep() { return this.state.lastSleepDay !== dateKey(this.now()); }

  sleep() {
    const s = this.state;
    let pruned = 0;
    for (const [k, w] of Object.entries(s.synapses)) {
      const nw = w * 0.92;               // forgetting curve
      if (nw < 0.6) { delete s.synapses[k]; pruned++; } else s.synapses[k] = +nw.toFixed(3);
    }
    // Consolidate: memories recalled or important get stronger, trivial ones fade.
    for (const m of s.episodic) m.imp = +clamp(m.imp * 0.97 + m.r * 0.03, 0, 2).toFixed(3);
    s.episodic = s.episodic.filter(m => m.imp > 0.2 || m.r > 0);
    // Style phrases: keep only habits.
    const ph = Object.entries(s.style.phrases).sort((a, b) => b[1] - a[1]).slice(0, 300);
    s.style.phrases = Object.fromEntries(ph);

    const dream = this.dream();
    if (dream) { s.dreams.push({ t: this.now(), text: dream }); if (s.dreams.length > LIMITS.dreams) s.dreams.shift(); }
    s.sleeps += 1;
    s.pruned += pruned;
    s.lastSleepDay = dateKey(this.now());
    this._adjCache = null;
    for (const r of Object.values(s.regions)) r.dev = Math.min(clamp(this.development() + 0.15), r.dev + 0.01);
    this.addThought(`Slept and consolidated memories. Pruned ${pruned} weak synapses.${dream ? ' Dreamed: ' + dream : ''}`, 'sleep');
    return { pruned, dream };
  }

  dream() {
    const adj = this.adjacency();
    const nodes = Object.keys(adj);
    if (nodes.length < 3) return null;
    const strong = nodes.sort((a, b) => (this.state.neurons[b]?.c || 0) - (this.state.neurons[a]?.c || 0)).slice(0, 25);
    let cur = strong[Math.floor(Math.random() * strong.length)];
    const path = [cur];
    for (let i = 0; i < 5; i++) {
      const opts = (adj[cur] || []).filter(([w]) => !path.includes(w)).slice(0, 5);
      if (!opts.length) break;
      cur = opts[Math.floor(Math.random() * opts.length)][0];
      path.push(cur);
    }
    return path.join('… ') + ' 🌙';
  }

  prune(aggressive = false) {
    const s = this.state;
    const nKeep = aggressive ? LIMITS.neurons * 0.6 : LIMITS.neurons * 0.85;
    const neurons = Object.entries(s.neurons);
    if (neurons.length > nKeep) {
      neurons.sort((a, b) => (b[1].c + b[1].last / 1e12) - (a[1].c + a[1].last / 1e12));
      s.neurons = Object.fromEntries(neurons.slice(0, nKeep));
    }
    const syn = Object.entries(s.synapses);
    const sKeep = aggressive ? LIMITS.synapses * 0.6 : LIMITS.synapses * 0.85;
    if (syn.length > sKeep) {
      syn.sort((a, b) => b[1] - a[1]);
      s.pruned += syn.length - sKeep;
      s.synapses = Object.fromEntries(syn.slice(0, sKeep));
    }
    if (aggressive) { s.moodHistory = s.moodHistory.slice(-1500); s.episodic = s.episodic.slice(-250); }
    this._adjCache = null;
  }

  // ---------- Dashboard data ----------
  stats() {
    const s = this.state;
    return {
      name: s.name,
      ageDays: this.ageDays(),
      dev: this.development(),
      stage: this.stage(),
      next: this.nextStage(),
      neurons: Object.keys(s.neurons).length,
      synapses: Object.keys(s.synapses).length,
      memories: s.episodic.length,
      messages: s.messages,
      xp: s.xp,
      sleeps: s.sleeps,
      pruned: s.pruned,
    };
  }

  emotionProfile(days = 30) {
    const since = this.now() - days * DAY;
    const v = emptyVector();
    for (const m of this.state.moodHistory) if (m.t >= since && !m.n) v[m.e] += m.i;
    const max = Math.max(...Object.values(v), 0.0001);
    for (const e of EMOTIONS) v[e] /= max;
    return v;
  }

  moodByDay(days = 30) {
    const out = [];
    const now = this.now();
    for (let i = days - 1; i >= 0; i--) {
      const k = dateKey(now - i * DAY);
      const d = this.state.daily[k];
      let dom = null;
      if (d && Object.keys(d.emo).length) dom = Object.entries(d.emo).sort((a, b) => b[1] - a[1])[0][0];
      out.push({ day: k, msgs: d ? d.msgs : 0, v: d && d.msgs ? d.v : null, dom });
    }
    return out;
  }

  graph(limit = 60) {
    const s = this.state;
    const concepts = Object.entries(s.neurons)
      .filter(([w]) => w.length > 2 && !STOPWORDS.has(w) && !/^\d+$/.test(w))
      .sort((a, b) => b[1].c - a[1].c)
      .slice(0, limit);
    const set = new Set(concepts.map(([w]) => w));
    const nodes = concepts.map(([w, n]) => {
      let e = null, best = 0;
      for (const k of EMOTIONS) if ((n.emo[k] || 0) > best) { best = n.emo[k]; e = k; }
      return { id: w, c: n.c, e };
    });
    const links = [];
    for (const [k, w] of Object.entries(s.synapses)) {
      const [a, b] = k.split('|');
      if (set.has(a) && set.has(b)) links.push({ a, b, w });
    }
    links.sort((x, y) => y.w - x.w);
    return { nodes, links: links.slice(0, limit * 3) };
  }

  topPhrases(n = 8) {
    return Object.entries(this.state.style.phrases).filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, n).map(([p, c]) => ({ p, c }));
  }

  vocabularySample(n = 60) {
    return Object.entries(this.state.neurons).sort((a, b) => b[1].c - a[1].c).slice(0, n).map(([w]) => w);
  }

  export() { return JSON.stringify(this.state); }
  import(json) { this.state = migrate(JSON.parse(json)); this.wireChem(); this._adjCache = null; this._lastStage = null; }
  reset() { this.state = newBrainState(this.clock()); this.wireChem(); this._adjCache = null; this._lastStage = null; }
}

function migrate(state) {
  const fresh = newBrainState(state.birth || Date.now());
  const out = { ...fresh, ...state };
  out.facts = { ...fresh.facts, ...(state.facts || {}) };
  out.style = { ...fresh.style, ...(state.style || {}) };
  out.regions = { ...fresh.regions, ...(state.regions || {}) };
  out.babyMood = { ...fresh.babyMood, ...(state.babyMood || {}) };
  return out;
}

// ---------- Fact extraction ----------
const NAME = "([A-Za-z\\u00C0-\\u024F\\u0900-\\u097F][\\w\\u0900-\\u097F'-]{1,24})";
const THING = "([^.,!?;\\n]{2,40})";
const PEOPLE = 'mom|mother|mum|mummy|maa|dad|father|papa|brother|bro|sister|sis|wife|husband|friend|best friend|girlfriend|boyfriend|son|daughter|boss|teacher|partner|grandma|grandpa|dog|cat';
const NOT_NAMES = new Set(['not', 'so', 'very', 'feeling', 'tired', 'happy', 'sad', 'fine', 'good', 'okay', 'ok', 'here', 'going', 'just', 'a', 'an', 'the', 'back', 'sorry', 'busy', 'sure']);

function cleanThing(s) {
  return s.trim().replace(/^(to |the |a |an |my )/i, '').replace(/\s+(so much|a lot|very much|too|really)$/i, '').trim().toLowerCase();
}

/** Loose match that tolerates small typos ("cricet" ~ "cricket"). */
export function similar(a, b) {
  a = String(a).toLowerCase().trim(); b = String(b).toLowerCase().trim();
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  if (a.slice(0, 3) !== b.slice(0, 3) || Math.abs(a.length - b.length) > 2) return false;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length] <= 2;
}

export function extractFacts(text, userName = null) {
  const f = { userName: null, babyName: null, likes: [], dislikes: [], unlikes: [], forget: [], people: {}, places: [], favorites: {}, work: null, age: null, any: false };
  const subj = userName ? `(?:i|${userName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})` : 'i';
  let m;
  if ((m = text.match(new RegExp(`\\b(?:my name is|my name's|call me|i am called|mera naam)\\s+${NAME}`, 'i')))) f.userName = cap(m[1]);
  else if ((m = text.match(new RegExp(`^(?:hi|hello|hey)?[,!\\s]*(?:i am|i'm)\\s+${NAME}[.!]?$`, 'i'))) && !NOT_NAMES.has(m[1].toLowerCase())) f.userName = cap(m[1]);
  if ((m = text.match(new RegExp(`\\b(?:your name is|i(?:'ll| will) call you|i name you|tumhara naam)\\s+${NAME}`, 'i')))) f.babyName = cap(m[1]);
  const likeRe = new RegExp(`\\b${subj}\\s+(?:really\\s+|totally\\s+|absolutely\\s+|also\\s+)?(love|loves|like|likes|enjoy|enjoys|adore|adores)\\s+([^.,!?;\\n]{2,40})`, 'gi');
  while ((m = likeRe.exec(text))) { const t = cleanThing(m[2]); if (t && !/^(you|it|this|that)$/.test(t)) f.likes.push(t); }
  const dislikeRe = /\bi\s+(?:really\s+)?(?:hate|dislike|can't stand|don't like|do not like)\s+([^.,!?;\n]{2,40})/gi;
  while ((m = dislikeRe.exec(text))) { const t = cleanThing(m[1]); if (t && !/^(you|it|this|that)$/.test(t)) f.dislikes.push(t); }
  const pplRe = new RegExp(`\\bmy (${PEOPLE})(?:'s name)? (?:is called|is named|named|called|is) ${NAME}`, 'gi');
  while ((m = pplRe.exec(text))) if (!NOT_NAMES.has(m[2].toLowerCase())) f.people[m[1].toLowerCase()] = cap(m[2]);
  if ((m = text.match(new RegExp(`\\bi (?:live|stay) in ${THING}`, 'i')))) f.places.push(cleanThing(m[1]));
  if ((m = text.match(new RegExp(`\\bi(?:'m| am) from ${THING}`, 'i')))) f.places.push(cleanThing(m[1]));
  if ((m = text.match(new RegExp(`\\bi (?:work|study) (?:at|in|as|for) ${THING}`, 'i')))) f.work = cleanThing(m[1]);
  if ((m = text.match(/\bi(?:'m| am) (\d{1,2}) (?:years? old|yrs?)\b/i))) f.age = +m[1];
  const favRe = /\bmy fav(?:ou?rite)? ([a-z ]{2,20}?) is ([^.,!?;\n]{2,40})/gi;
  while ((m = favRe.exec(text))) f.favorites[m[1].trim().toLowerCase()] = cleanThing(m[2]);
  // Corrections: "no, you don't love cricket, you love coding" (you = the person, echoing the baby).
  if (/^\s*no\b/i.test(text)) {
    const youLike = /\byou\s+(?:really\s+)?(love|like|enjoy|adore)\s+([^.,!?;\n]{2,40})/gi;
    while ((m = youLike.exec(text))) { const t = cleanThing(m[2]); if (t) f.likes.push(t); }
  }
  const unlikeRe = new RegExp(`\\b(?:${subj}|you)\\s+(?:don'?t|do not|doesn'?t|does not|no longer)\\s+(?:really\\s+)?(?:love|like|enjoy)\\s+([^.,!?;\\n]{2,30}?)(?=\\s+(?:you|i|but)\\b|[.,!?;\\n]|$)`, 'gi');
  while ((m = unlikeRe.exec(text))) { const t = cleanThing(m[1]); if (t) f.unlikes.push(t); }
  f.likes = f.likes.map(l => l.replace(/\s+(?:you|i|but)\s+.*$/, '')).filter(l => !f.unlikes.some(u => similar(u, l)));
  const forgetRe = /\bforget(?:\s+about)?\s+(?:the |my |that |all about )?([^.,!?;\n]{2,30})/gi;
  while ((m = forgetRe.exec(text))) { const t = cleanThing(m[1]); if (t && !/^(it|me|that|this|everything)$/.test(t)) f.forget.push(t); }
  f.any = !!(f.unlikes.length || f.forget.length || f.userName || f.babyName || f.likes.length || f.dislikes.length || Object.keys(f.people).length || f.places.length || f.work || f.age || Object.keys(f.favorites).length);
  return f;
}

export { STOPWORDS };
