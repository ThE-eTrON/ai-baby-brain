// Emotion engine: reads feelings from text (words, emoji, punctuation, negation,
// intensifiers) and blends in a personal lexicon the brain learns over time.

// Fixed order = fixed colour slot. Never reorder: dashboard colours follow this.
export const EMOTIONS = ['sadness', 'surprise', 'calm', 'joy', 'love', 'curiosity', 'fear', 'anger'];

export const EMOTION_META = {
  sadness:   { emoji: '😢', label: 'Sadness',   color: '#338ced', valence: -0.7, arousal: 0.3 },
  surprise:  { emoji: '😲', label: 'Surprise',  color: '#e76624', valence: 0.2,  arousal: 0.8 },
  calm:      { emoji: '😌', label: 'Calm',      color: '#00a888', valence: 0.4,  arousal: 0.1 },
  joy:       { emoji: '😄', label: 'Joy',       color: '#d28e05', valence: 0.9,  arousal: 0.7 },
  love:      { emoji: '🥰', label: 'Love',      color: '#e24d8b', valence: 0.95, arousal: 0.5 },
  curiosity: { emoji: '🤔', label: 'Curiosity', color: '#0aac23', valence: 0.3,  arousal: 0.55 },
  fear:      { emoji: '😰', label: 'Fear',      color: '#9887ef', valence: -0.75, arousal: 0.8 },
  anger:     { emoji: '😠', label: 'Anger',     color: '#eb6263', valence: -0.8, arousal: 0.9 },
};

// Base lexicon (English + common Hinglish). Values are strength 0..1.
const LEXICON = {
  sadness: {
    sad: 1, unhappy: 1, cry: 0.9, crying: 0.9, cried: 0.9, tears: 0.8, lonely: 0.9, alone: 0.6,
    depressed: 1, depression: 1, miss: 0.6, missing: 0.6, hurt: 0.7, heartbroken: 1, broken: 0.6,
    lost: 0.5, down: 0.4, upset: 0.8, sorry: 0.4, grief: 1, empty: 0.7, hopeless: 1, tired: 0.4,
    exhausted: 0.5, disappointed: 0.8, failed: 0.7, fail: 0.6, sick: 0.5, pain: 0.7, dukhi: 1,
    udaas: 1, rona: 0.9, akela: 0.9, bura: 0.6, thak: 0.4, sigh: 0.5, miserable: 1, gloomy: 0.8,
  },
  surprise: {
    wow: 1, whoa: 1, omg: 0.9, unbelievable: 0.9, unexpected: 0.9, suddenly: 0.6, shocked: 1,
    shocking: 0.9, surprised: 1, surprise: 0.9, amazing: 0.5, really: 0.3, seriously: 0.4,
    what: 0.15, incredible: 0.7, finally: 0.4, arre: 0.6, accha: 0.3, sachi: 0.5,
  },
  calm: {
    calm: 1, peaceful: 1, peace: 0.9, relaxed: 1, relax: 0.8, chill: 0.8, fine: 0.4, okay: 0.3,
    ok: 0.25, rest: 0.6, quiet: 0.6, serene: 1, content: 0.7, easy: 0.4, comfortable: 0.7,
    sleep: 0.4, sleepy: 0.5, meditate: 0.9, meditation: 0.9, breathe: 0.7, shanti: 1, aaram: 0.9,
    theek: 0.4, thik: 0.4, safe: 0.6, balanced: 0.8,
  },
  joy: {
    happy: 1, happiness: 1, glad: 0.9, great: 0.7, awesome: 0.9, excellent: 0.8, fun: 0.8,
    excited: 0.9, exciting: 0.8, yay: 1, haha: 0.8, hahaha: 0.9, lol: 0.7, lmao: 0.8, good: 0.5,
    nice: 0.5, wonderful: 0.9, fantastic: 0.9, best: 0.6, celebrate: 0.9, won: 0.8, win: 0.7,
    success: 0.8, proud: 0.8, smile: 0.8, laugh: 0.8, enjoy: 0.7, enjoyed: 0.7, cool: 0.5,
    yes: 0.3, perfect: 0.7, khush: 1, maza: 0.9, mast: 0.8, badhiya: 0.8, delighted: 1,
  },
  love: {
    love: 1, loved: 1, loving: 0.9, adore: 1, dear: 0.6, darling: 0.8, sweet: 0.6, cute: 0.6,
    hug: 0.8, hugs: 0.8, kiss: 0.8, care: 0.6, caring: 0.7, beautiful: 0.6, grateful: 0.8,
    thankful: 0.8, thanks: 0.5, thank: 0.5, appreciate: 0.7, heart: 0.5, family: 0.4, friend: 0.4,
    pyaar: 1, pyar: 1, mohabbat: 1, jaan: 0.8, baby: 0.4, together: 0.5, blessed: 0.8,
  },
  curiosity: {
    why: 0.8, how: 0.6, wonder: 0.9, curious: 1, interesting: 0.9, learn: 0.7, learning: 0.7,
    explore: 0.8, idea: 0.6, think: 0.4, question: 0.6, know: 0.3, discover: 0.9, imagine: 0.7,
    maybe: 0.3, kya: 0.4, kaise: 0.6, kyun: 0.8, kyu: 0.8, research: 0.7, understand: 0.5,
  },
  fear: {
    afraid: 1, scared: 1, fear: 1, frightened: 1, terrified: 1, anxious: 0.9, anxiety: 0.9,
    worried: 0.9, worry: 0.8, nervous: 0.9, panic: 1, stress: 0.8, stressed: 0.9, tension: 0.8,
    exam: 0.4, deadline: 0.5, danger: 0.8, unsafe: 0.8, risk: 0.5, dar: 1, darr: 1, ghabrahat: 1,
    overwhelmed: 0.9, uncertain: 0.6, doubt: 0.5, dread: 1, insecure: 0.8,
  },
  anger: {
    angry: 1, mad: 0.8, furious: 1, hate: 0.9, annoyed: 0.8, annoying: 0.7, irritated: 0.8,
    frustrated: 0.9, frustrating: 0.8, rage: 1, stupid: 0.6, idiot: 0.7, unfair: 0.7, worst: 0.6,
    damn: 0.5, wtf: 0.8, ugh: 0.6, gussa: 1, ghussa: 1, pagal: 0.5, bakwas: 0.7, disgusting: 0.8,
    sick_of: 0.8, fed: 0.3, betrayed: 0.9, jealous: 0.6,
  },
};

const EMOJI = {
  sadness: ['😢', '😭', '😞', '😔', '☹️', '🙁', '💔', '😿', '🥺'],
  surprise: ['😲', '😮', '😯', '🤯', '😳', '‼️'],
  calm: ['😌', '🧘', '☺️', '🌿', '😴', '🍃'],
  joy: ['😄', '😃', '😁', '😆', '😂', '🤣', '😊', '🎉', '🥳', '👍', '✨', '😀', '🙌'],
  love: ['❤️', '❤', '😍', '🥰', '😘', '💕', '💖', '💗', '💓', '🤗', '♥️', '💞'],
  curiosity: ['🤔', '🧐', '❓', '🔍'],
  fear: ['😰', '😨', '😱', '😟', '😥', '😬'],
  anger: ['😠', '😡', '🤬', '👿', '💢', '😤'],
};

const NEGATIONS = new Set(['not', 'no', 'never', "don't", 'dont', "didn't", 'didnt', "isn't", 'isnt',
  "wasn't", 'wasnt', "can't", 'cant', "won't", 'wont', 'nahi', 'nahin', 'mat', 'na', 'hardly', 'without']);
const INTENSIFIERS = { very: 1.5, so: 1.4, really: 1.4, extremely: 1.8, super: 1.5, totally: 1.4,
  too: 1.3, bahut: 1.6, bohot: 1.6, bht: 1.5, kitna: 1.3, absolutely: 1.6, such: 1.3, quite: 1.15 };
// Negated emotions flip to a sensible opposite.
const FLIP = { joy: 'sadness', love: 'anger', calm: 'fear', sadness: 'calm', fear: 'calm',
  anger: 'calm', surprise: 'calm', curiosity: 'calm' };

export function tokenize(text) {
  return (text.toLowerCase().match(/[\p{L}\p{N}']+/gu) || []).map(w => w.replace(/^'+|'+$/g, '')).filter(Boolean);
}

export function emptyVector() {
  return Object.fromEntries(EMOTIONS.map(e => [e, 0]));
}

/**
 * Detect emotion in a message.
 * @param {string} text
 * @param {object} [personal] learned lexicon: word -> {emotion: weight}
 * @param {number} [personalWeight] how much to trust the learned lexicon (grows with maturity)
 * @param {number} [voiceArousal] 0..1 loudness/energy from the mic, if any
 */
export function detectEmotion(text, personal = {}, personalWeight = 0, voiceArousal = null) {
  const scores = emptyVector();
  const tokens = tokenize(text);
  const cues = [];

  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];
    let mult = 1;
    let negated = false;
    for (let j = Math.max(0, i - 3); j < i; j++) {
      if (NEGATIONS.has(tokens[j])) negated = !negated;
      if (INTENSIFIERS[tokens[j]]) mult *= INTENSIFIERS[tokens[j]];
    }
    for (const emo of EMOTIONS) {
      const base = LEXICON[emo][w];
      if (!base) continue;
      const target = negated ? FLIP[emo] : emo;
      scores[target] += base * mult * (negated ? 0.6 : 1);
      cues.push(negated ? `not ${w}` : w);
    }
    const learned = personal[w];
    if (learned && personalWeight > 0) {
      for (const emo of EMOTIONS) {
        if (learned[emo]) scores[emo] += learned[emo] * personalWeight;
      }
    }
  }

  for (const emo of EMOTIONS) {
    for (const e of EMOJI[emo]) {
      const n = text.split(e).length - 1;
      if (n > 0) { scores[emo] += 0.9 * Math.min(n, 3); cues.push(e); }
    }
  }

  // Punctuation & typography cues.
  const exclaims = (text.match(/!/g) || []).length;
  const questions = (text.match(/\?/g) || []).length;
  const letters = text.replace(/[^A-Za-z]/g, '');
  const capsRatio = letters.length > 6 ? letters.replace(/[^A-Z]/g, '').length / letters.length : 0;
  let arousalBoost = Math.min(exclaims, 4) * 0.12 + (capsRatio > 0.6 ? 0.35 : 0);
  if (questions) scores.curiosity += 0.35 * Math.min(questions, 3);
  if (/(.)\1{3,}/.test(text)) arousalBoost += 0.1; // "sooooo"
  if (/\.\.\.$|…$/.test(text.trim())) scores.sadness += 0.15;
  if (voiceArousal != null) arousalBoost += (voiceArousal - 0.4) * 0.6;

  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  let dominant = 'calm';
  let intensity = 0;
  if (total > 0) {
    dominant = EMOTIONS.reduce((a, b) => (scores[b] > scores[a] ? b : a), EMOTIONS[0]);
    intensity = Math.min(1, (scores[dominant] / 2.2) * (1 + arousalBoost));
    if (exclaims && ['joy', 'anger', 'surprise', 'fear'].includes(dominant)) intensity = Math.min(1, intensity + 0.1);
  }
  const distribution = emptyVector();
  for (const emo of EMOTIONS) distribution[emo] = total > 0 ? scores[emo] / total : 0;

  // Valence/arousal from the distribution (circumplex model).
  let valence = 0;
  let arousal = 0.3 + Math.max(-0.3, Math.min(0.5, arousalBoost));
  if (total > 0) {
    valence = EMOTIONS.reduce((v, e) => v + distribution[e] * EMOTION_META[e].valence, 0) * Math.max(0.35, intensity);
    arousal = Math.min(1, Math.max(0, EMOTIONS.reduce((a, e) => a + distribution[e] * EMOTION_META[e].arousal, 0) + arousalBoost * 0.5));
  }

  return {
    dominant: total > 0 ? dominant : 'calm',
    intensity: total > 0 ? intensity : 0.05,
    distribution,
    valence,
    arousal,
    cues: [...new Set(cues)].slice(0, 8),
    neutral: total === 0,
  };
}
