import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Brain, DAY, extractFacts } from '../js/brain.js';
import { detectEmotion } from '../js/emotions.js';
import { compose } from '../js/language.js';

function memStorage() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

test('detects emotions, negation and emoji', () => {
  assert.equal(detectEmotion('I am so happy today!').dominant, 'joy');
  assert.equal(detectEmotion('I feel really sad and lonely').dominant, 'sadness');
  assert.equal(detectEmotion('I am not happy').dominant, 'sadness');
  assert.equal(detectEmotion('exam tomorrow, I am so nervous 😰').dominant, 'fear');
  assert.equal(detectEmotion('bahut gussa aa raha hai').dominant, 'anger');
  assert.ok(detectEmotion('the table is brown').neutral);
});

test('extracts facts about the user', () => {
  const f = extractFacts('My name is Preshit and I love cricket. My mom is called Asha. I live in Pune.');
  assert.equal(f.userName, 'Preshit');
  assert.deepEqual(f.likes, ['cricket']);
  assert.equal(f.people.mom, 'Asha');
  assert.deepEqual(f.places, ['pune']);
  assert.equal(extractFacts("I'm tired").userName, null);
});

test('learns vocabulary, synapses, memories and persists', () => {
  const storage = memStorage();
  const b = Brain.load(storage);
  b.think('My name is Ravi. I love music and guitar');
  b.think('Playing guitar music makes me so happy!');
  assert.equal(b.state.facts.userName, 'Ravi');
  assert.ok(b.state.neurons.guitar.c >= 2);
  assert.ok(b.state.synapses['guitar|music'] > 0);
  assert.ok(b.state.episodic.length >= 1);
  b.save();
  const again = Brain.load(storage);
  assert.equal(again.state.facts.userName, 'Ravi');
});

test('learns personal emotional triggers', () => {
  const b = new Brain();
  for (let i = 0; i < 5; i++) b.think(`office meeting again, I feel so stressed and worried ${i}`);
  const trig = b.triggers().find(t => t.word === 'office');
  assert.ok(trig, 'office should become a trigger word');
  assert.equal(trig.emotion, 'fear');
});

test('grows through stages over 90 days', () => {
  let now = Date.now();
  const b = new Brain(null, { clock: () => now });
  assert.equal(b.stage().name, 'Newborn');
  now += 45 * DAY;
  assert.ok(b.stage().id >= 2);
  b.state.xp = 2500;
  now += 45 * DAY;
  assert.equal(b.stage().name, 'Mature Mind');
});

test('sleep prunes weak synapses and dreams', () => {
  const b = new Brain();
  b.think('cats dogs birds fish');
  for (let i = 0; i < 6; i++) b.think('coffee morning work coffee morning');
  b.state.synapses['weak|link'] = 0.5;
  const r = b.sleep();
  assert.ok(r.pruned >= 1);
  assert.equal(b.state.synapses['weak|link'], undefined);
  assert.ok(b.state.sleeps === 1);
});

test('speaks differently at each stage', () => {
  let now = Date.now();
  const b = new Brain(null, { clock: () => now });
  const baby = compose(b, b.think('hello, I am happy'));
  now += 80 * DAY; b.state.xp = 2400;
  const older = compose(b, b.think('hello, I am happy'));
  assert.ok(baby.length > 0 && older.length > 0);
  assert.notEqual(baby, older);
  assert.ok(older.split(' ').length > baby.split(' ').length);
});

test('imports chat history from an exported chat', () => {
  const b = new Brain();
  const n = b.learnHistory([
    '12/01/24, 9:41 PM - Me: I love chai in the evening',
    '12/01/24, 9:42 PM - Friend: same',
    '12/01/24, 9:43 PM - Me: work was so stressful today',
  ], { onlyFrom: 'Me' });
  assert.equal(n, 2);
  assert.ok(b.state.neurons.chai);
  assert.equal(b.state.neurons.same, undefined);
});

test('a strong feeling beats a greeting', () => {
  let now = Date.now();
  const b = new Brain(null, { clock: () => now });
  now += 85 * 86400000; b.state.xp = 1000;
  const reply = compose(b, b.think('hey, I failed the exam and I feel really sad'));
  assert.ok(!/^Hey/.test(reply), reply);
});

test('chemistry: praise releases dopamine, which boosts learning; stress decays', async () => {
  const { Chemistry } = await import('../js/chemistry.js');
  const b = new Brain();
  const before = b.chem.levels.dopamine;
  b.think('good baby! well done, I am so happy');
  assert.ok(b.chem.levels.dopamine > before + 0.2);
  assert.ok(b.chem.learningGain() > new Chemistry().learningGain());
  b.chem.release({ cortisol: 0.6 });
  const high = b.chem.levels.cortisol;
  b.chem.tick(300);
  assert.ok(b.chem.levels.cortisol < high);
  assert.ok(b.chem.levels.cortisol > 0.2);
});

test('chemistry: sustained stress makes the baby sad or scared', () => {
  const b = new Brain();
  b.chem.release({ cortisol: 0.8, noradrenaline: 0.1 });
  const a = b.chem.affect();
  assert.ok(['sadness', 'fear'].includes(a.emotion), a.emotion);
  assert.ok(a.valence < 0);
});

test('corrections: forget, "no you don\'t love X, you love Y", third-person likes', () => {
  const b = new Brain();
  b.think('Hi! My name is Preshit and I love cricket');
  b.think('no you dont love cricet you love Coding');
  assert.ok(!b.state.facts.likes.includes('cricket'), JSON.stringify(b.state.facts.likes));
  assert.ok(b.state.facts.likes.includes('coding'), JSON.stringify(b.state.facts.likes));
  b.think('preshit loves music');
  assert.ok(b.state.facts.likes.includes('music'));
  b.think('My mom is called Asha. I won the cricket match today!');
  b.think('forget cricket');
  assert.ok(!b.state.episodic.some(m => /cricket/i.test(m.text)));
  const reply = compose(b, b.think('forget music'));
  assert.match(reply, /music/);
  assert.ok(!b.state.facts.likes.includes('music'));
});

test('does not repeat the same memory over and over', () => {
  const b = new Brain();
  b.think('My mom is called Asha and I love cricket so much!');
  b.state.episodic.forEach(m => { m.t -= 3600000; });
  const first = b.recall(['cricket', 'asha']);
  const second = b.recall(['cricket', 'asha']);
  assert.equal(first.length, 1);
  assert.equal(second.length, 0);
});
