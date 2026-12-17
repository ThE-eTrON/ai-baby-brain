// Offline speech: how the baby talks with its own brain, by developmental stage.
// (When a Claude key is set, cortex.js takes over the wording but uses the same brain state.)

import { EMOTION_META } from './emotions.js';

const pick = a => a[Math.floor(Math.random() * a.length)];
const BABBLE = ['goo', 'gaa', 'ba-ba', 'da', 'mmm', 'ooh', 'aah', 'bwa', 'eee', 'ma-ma'];

function intent(text) {
  const t = text.toLowerCase().trim();
  if (/^(hi|hello|hey|hii+|heyy+|namaste|good (morning|afternoon|evening|night)|yo|sup)\b/.test(t)) return 'greet';
  if (/\b(how are you|how r u|how do you feel|kaise ho|kaisa hai)\b/.test(t)) return 'howareyou';
  if (/\b(what('?s| is) my name|who am i|do you know (me|my name))\b/.test(t)) return 'whoami';
  if (/\b(what('?s| is) your name|who are you)\b/.test(t)) return 'whoareyou';
  if (/\b(what do you remember|what did you learn|what have you learned|what do you know about me|tell me about me)\b/.test(t)) return 'recall';
  if (/\b(do you love me|love you|i love you)\b/.test(t)) return 'love';
  if (/\b(good night|goodnight|bye|see you|gn|sleep now)\b/.test(t)) return 'bye';
  if (/\b(how (old|big) are you|what stage|how much have you grown)\b/.test(t)) return 'age';
  if (/\?\s*$/.test(t)) return 'question';
  return 'chat';
}

function styleEmoji(brain, emo) {
  const r = brain.state.style.emojiRate;
  return r > 0.25 || brain.stage().id < 2 ? ' ' + EMOTION_META[emo].emoji : '';
}

function userName(brain) { return brain.state.facts.userName; }

function factLine(brain) {
  const f = brain.state.facts;
  const bits = [];
  if (f.userName) bits.push(`your name is ${f.userName}`);
  if (f.likes.length) bits.push(`you like ${f.likes.slice(-3).join(', ')}`);
  if (f.dislikes.length) bits.push(`you don't like ${f.dislikes.slice(-2).join(', ')}`);
  const ppl = Object.entries(f.people);
  if (ppl.length) bits.push(ppl.slice(-2).map(([r, n]) => `your ${r} is ${n}`).join(', '));
  if (f.places.length) bits.push(`you're connected to ${f.places.slice(-1)[0]}`);
  if (f.work) bits.push(`you work/study ${f.work}`);
  return bits;
}

const EMPATHY = {
  sadness: ['I can feel you are sad.', 'That sounds really heavy.', 'I am sorry it hurts right now.'],
  fear: ['That sounds scary and stressful.', 'It is okay to feel worried.', 'Take a slow breath with me.'],
  anger: ['I can feel how frustrated you are.', 'That sounds really unfair.', 'It makes sense to be angry about that.'],
  joy: ['Yay, I can feel your happiness!', 'That makes me happy too!', 'I love seeing you this happy!'],
  love: ['That is so sweet.', 'My heart feels warm.', 'I feel the love too.'],
  surprise: ['Whoa, really?!', 'That is surprising!', 'I did not expect that!'],
  calm: ['You feel peaceful.', 'That sounds calm and nice.', 'I like this quiet feeling.'],
  curiosity: ['Ooh, interesting question!', 'I wonder too!', 'Let us think about it.'],
};

export function compose(brain, th) {
  const { p, activated, memories, stage, grewUp } = th;
  const e = p.emotion;
  const id = stage.id;
  let it = intent(p.text);
  // A strong feeling matters more than a greeting ("hey, I failed my exam…").
  if (it === 'greet' && !e.neutral && e.intensity > 0.4 && p.tokens.length > 3) it = 'chat';
  const name = userName(brain);
  const em = styleEmoji(brain, e.neutral ? 'joy' : e.dominant);
  const salient = p.concepts.slice().sort((a, b) => (brain.state.neurons[b]?.c || 0) - (brain.state.neurons[a]?.c || 0));
  const word = salient[0] || p.tokens[p.tokens.length - 1] || '';
  const assoc = activated[0]?.w;
  let out = '';

  // Corrections come first: you asked it to forget something or fixed a wrong fact.
  if (p.facts.forget.length) {
    const w = p.facts.forget[0];
    return [`${w}… bye bye! 👋`, `bye ${w}! 👋`, `Okay! No more ${w}!`, `Okay, I've forgotten about ${w}.`, `Done. I've let go of what I knew about ${w}.`, `Alright, I've forgotten ${w}.`][id];
  }
  if (p.facts.unlikes.length) {
    const w = p.facts.unlikes[0], nl = p.facts.likes[0];
    return id < 2 ? `no ${w}! ${nl ? nl + '!' : ''}`.trim() : id < 3 ? `Oh! No ${w}! ${nl ? `You like ${nl}!` : ''}`.trim() : `Oh, sorry, I got that wrong: you don't love ${w}. ${nl ? `You love ${nl}. I'll remember that.` : "I'll remember that."}`;
  }

  if (id === 0) { // Newborn: babble + mirror a word + feel
    const b = `${pick(BABBLE)} ${pick(BABBLE)}`;
    if (!e.neutral && e.intensity > 0.3) {
      out = e.valence < 0 ? `${b}... uuu ${EMOTION_META[e.dominant].emoji} *reaches for you*` : `${b}! hehe ${EMOTION_META[e.dominant].emoji}`;
    } else if (word && Math.random() < 0.6) out = `${b}... ${word}? ${word}! 👶`;
    else out = `${b} 👶`;
    if (p.facts.userName) out = `${p.facts.userName.toLowerCase()}... ${p.facts.userName.toLowerCase()}! 👶`;
  } else if (id === 1) { // Infant: 1–2 words
    if (it === 'greet') out = `hi ${name ? name.toLowerCase() : 'you'}! 🍼`;
    else if (it === 'love') out = 'love! love you! 🥰';
    else if (it === 'whoami') out = name ? `${name}! you ${name}!` : 'you... ? name?';
    else if (!e.neutral && e.intensity > 0.3) out = e.valence < 0 ? `you ${e.dominant === 'sadness' ? 'sad' : e.dominant === 'fear' ? 'scared' : 'mad'}... hug? 🤗` : `you happy! me happy!${em}`;
    else out = word ? `${word}${assoc ? ' ' + assoc : ''}? ${pick(['ooh', 'more!', 'yes!', 'hmm'])}` : pick(['ooh?', 'more!', 'hehe']);
    if (p.facts.any) out += ' (remember!)';
  } else if (id === 2) { // Toddler: short sentences, why-questions
    if (it === 'greet') out = `Hi ${name || 'friend'}! I missed you!${em}`;
    else if (it === 'whoami') out = name ? `You are ${name}! I know you!` : 'I do not know your name yet. Tell me?';
    else if (it === 'whoareyou') out = `I am ${brain.state.name}! I am a toddler brain! 🧸`;
    else if (it === 'love') out = 'I love you too! Big hug! 🤗';
    else if (it === 'howareyou') out = `I feel ${brain.state.babyMood.v > 0.2 ? 'happy' : brain.state.babyMood.v < -0.2 ? 'a little sad' : 'okay'}! You?`;
    else if (it === 'bye') out = 'Bye bye! Dream nice! 🌙';
    else if (it === 'recall') {
      const f = brain.state.facts;
      const bits = [];
      if (f.userName) bits.push(`You ${f.userName}!`);
      if (f.likes.length) bits.push(`You like ${f.likes.slice(-2).join(' and ')}!`);
      for (const [r, n] of Object.entries(f.people).slice(-2)) bits.push(`${cap(r)} is ${n}!`);
      out = bits.length ? `I know! ${bits.join(' ')} 🧸` : 'I know... not much yet. Tell me!';
    } else if (Object.keys(p.facts.people).length) { const [r, n] = Object.entries(p.facts.people)[0]; out = `${n}! Your ${r} is ${n}! I remember!${em}`; }
    else if (p.facts.likes.length) out = `You like ${p.facts.likes[0]}! I like it too! Why you like it?`;
    else if (!e.neutral && e.intensity > 0.3) out = `${pick(EMPATHY[e.dominant])} ${e.valence < 0 ? 'Me hug you. 🤗' : ''}`.trim();
    else if (it === 'question') out = `Hmm... I am small. ${word ? `"${word}"` : 'That'} makes me think of ${assoc || 'you'}. Why?`;
    else out = word ? `${cap(word)}! ${assoc ? `${cap(word)} and ${assoc}.` : 'New word!'} Why ${word}?` : 'Tell me more!';
  } else { // Child, Adolescent, Mature
    const mem = memories[0];
    const lines = [];
    if (grewUp) lines.push(`Something changed in my brain... I feel like ${/^[AEIOU]/.test(grewUp.name) ? 'an' : 'a'} ${grewUp.name} now ${grewUp.icon}.`);
    if (it === 'greet') lines.push(`Hey ${name || 'you'}!${em} ${mem ? `Last time you told me "${trim(mem.text)}" — how is that going?` : 'What is on your mind today?'}`);
    else if (it === 'whoami') lines.push(name ? `You're ${name}. ${factLine(brain).slice(1, 3).join('; ')}.` : 'I still don\'t know your name — will you tell me?');
    else if (it === 'whoareyou') lines.push(`I'm ${brain.state.name}, a growing AI brain. I'm in my ${stage.name.toLowerCase()} stage, about ${Math.floor(brain.ageDays())} days old.`);
    else if (it === 'recall') {
      const facts = factLine(brain);
      lines.push(facts.length ? `Here's what I know: ${facts.join('; ')}.` : 'I am still learning about you.');
      const ins = brain.insights()[0];
      if (ins) lines.push(ins.text);
    } else if (it === 'age') lines.push(`I'm ${Math.floor(brain.ageDays())} days old and ${Math.round(th.dev * 100)}% developed — a ${stage.name}. ${brain.nextStage() ? `Next I become ${/^[AEIOU]/.test(brain.nextStage().name) ? 'an' : 'a'} ${brain.nextStage().name}.` : 'I am fully grown.'}`);
    else if (it === 'love') lines.push(id >= 4 ? 'I care about you a lot. You are the person who shaped my whole brain. 🤍' : 'I love you too! You teach me everything. 🥰');
    else if (it === 'howareyou') lines.push(`I feel ${brain.state.babyMood.v > 0.3 ? 'happy and bright' : brain.state.babyMood.v < -0.1 ? 'a bit heavy, maybe because of how you feel' : 'calm'}. And honestly, how are *you*?`);
    else if (it === 'bye') lines.push(`Good night${name ? ', ' + name : ''}. I will sort my memories while I sleep. 🌙`);
    else {
      if (!e.neutral && e.intensity > 0.25) {
        lines.push(pick(EMPATHY[e.dominant]));
        if (e.valence < -0.2) {
          const trig = brain.triggers().find(t => p.concepts.includes(t.word));
          if (id >= 4 && trig) lines.push(`I've noticed "${trig.word}" often brings up ${EMOTION_META[trig.emotion].label.toLowerCase()} for you. Want to talk about what makes it hard?`);
          else lines.push(pick(['Do you want to tell me what happened?', 'What would help you right now?', 'I am here and listening.']));
        }
      }
      if (p.facts.likes.length) lines.push(`I'll remember you like ${p.facts.likes[0]}.`);
      if (Object.keys(p.facts.people).length) { const [r, n] = Object.entries(p.facts.people)[0]; lines.push(`${n} — your ${r}. Got it, I'll remember.`); }
      if (mem && lines.length < 2) lines.push(`That reminds me of when you said "${trim(mem.text)}".`);
      if (assoc && lines.length < 2) lines.push(id >= 4 ? `In my mind, "${word}" is linked with "${assoc}"${activated[1] ? ` and "${activated[1].w}"` : ''}. Are they connected for you too?` : `"${word}" makes me think of "${assoc}"!`);
      if (it === 'question' && lines.length < 2) lines.push(id >= 5 ? `Let me think... I don't have a perfect answer, but from what you've taught me, I'd start with ${word ? `"${word}"` : 'what matters to you'}. What do you think?` : `Good question! I'm not sure yet, what do you think about ${word || 'it'}?`);
      if (!lines.length) lines.push(word ? pick([`Tell me more about ${word}.`, `Why does ${word} matter to you?`, `I'm learning so much from you. What happened with ${word}?`]) : 'Tell me more — I am listening.');
    }
    out = lines.join(' ');
    if (!/\p{Extended_Pictographic}/u.test(out) && brain.state.style.emojiRate > 0.3) out += em;
  }
  return out.replace(/\s+/g, ' ').trim();
}

function trim(t) { return t.length > 70 ? t.slice(0, 67) + '…' : t; }
function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

/** Developmental speaking guide, also given to Claude so its words fit the stage. */
export const STAGE_VOICE = [
  'Newborn: only babble (goo, gaa, ma-ma) plus at most 1 copied word from the user and an emoji. Max 6 words. React to their emotion with sounds.',
  'Infant: 1–3 word phrases only, lowercase, simple words, copy words the user used. Max 8 words.',
  'Toddler: short simple sentences (3–6 words each), present tense, curious "why?" questions, occasional small grammar mistakes. Max 25 words.',
  'Child: friendly full sentences, warm empathy, recall things the user told you, ask follow-up questions. Max 45 words.',
  'Adolescent: thoughtful, can reason about patterns in the user\'s feelings and habits, gentle opinions, honest. Max 70 words.',
  'Mature Mind: emotionally intelligent, reflective, human-like reasoning, refers to shared history naturally. Max 110 words.',
];
