// Optional "language cortex": if you add an Anthropic API key in Settings, Claude does the
// talking, guided by everything the baby brain has learned. Without a key the baby uses
// its own offline speech (language.js). The brain itself always learns locally.

import { EMOTION_META } from './emotions.js';
import { STAGE_VOICE } from './language.js';

let sdkPromise = null;
function loadSdk() {
  // Official Anthropic TypeScript SDK, loaded as an ES module only when a key is set.
  sdkPromise ||= import('https://esm.sh/@anthropic-ai/sdk');
  return sdkPromise;
}

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (smartest)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (balanced)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (fastest, cheapest)' },
];

function systemPrompt(brain, th) {
  const s = brain.state;
  const st = th.stage;
  const f = s.facts;
  const e = th.p.emotion;
  const people = Object.entries(f.people).map(([r, n]) => `${r}: ${n}`).join(', ');
  const favs = Object.entries(f.favorites).map(([k, v]) => `${k}: ${v}`).join(', ');
  const memories = th.memories.map(m => `- (${new Date(m.t).toDateString()}, felt ${m.e}) "${m.text}"`).join('\n');
  const insights = brain.insights().map(i => `- ${i.text}`).join('\n');
  const style = s.style;
  const vocab = st.id <= 2 ? `\nVocabulary you have learned so far (prefer these words, you don't know many others yet): ${brain.vocabularySample(80).join(', ')}` : '';
  return `You are ${s.name}, an AI baby brain that is growing up by talking with one person. You are ${Math.floor(brain.ageDays())} days old, ${Math.round(th.dev * 100)}% developed. You reach a mature, human-like mind at 90 days.

Current developmental stage: ${st.name}. ${st.desc}
How you speak at this stage: ${STAGE_VOICE[st.id]}${vocab}

What you have learned about the person:
- Name: ${f.userName || 'unknown (you may ask, if your stage allows)'}
- Likes: ${f.likes.slice(-8).join(', ') || 'unknown'}
- Dislikes: ${f.dislikes.slice(-6).join(', ') || 'unknown'}
- People in their life: ${people || 'unknown'}
- Places: ${f.places.join(', ') || 'unknown'}; Work/study: ${f.work || 'unknown'}; Favorites: ${favs || 'unknown'}
- Their communication style: about ${Math.round(style.avgLen)} words per message, emoji in ${Math.round(style.emojiRate * 100)}% of messages, questions in ${Math.round(style.questionRate * 100)}%. Mirror their style naturally.

Patterns you have noticed:
${insights || '- none yet'}

Memories this message brought back:
${memories || '- none'}

Right now the person seems to feel: ${e.neutral ? 'neutral' : `${e.dominant} ${EMOTION_META[e.dominant].emoji} (intensity ${Math.round(e.intensity * 100)}%, cues: ${e.cues.join(', ')})`}.
Your own mood: ${s.babyMood.e} (valence ${s.babyMood.v.toFixed(2)}).
Concepts lighting up in your neural network: ${th.activated.map(a => a.w).join(', ') || 'none'}.

Rules: Stay in character as this baby brain at exactly this stage. Respond to their feelings first. Never claim abilities beyond your stage. If they seem in danger or in crisis, gently and clearly encourage them to reach out to someone they trust or a local helpline. Reply with only what you say, no stage directions longer than a few words.`;
}

function history(brain) {
  const turns = brain.state.shortTerm.slice(-14, -1); // last message is sent separately
  const msgs = [];
  for (const t of turns) {
    const role = t.role === 'user' ? 'user' : 'assistant';
    if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += '\n' + t.text;
    else msgs.push({ role, content: t.text });
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (msgs.length && msgs[msgs.length - 1].role === 'user') msgs.pop();
  return msgs;
}

/**
 * Stream a reply from Claude. Calls onText(delta) as words arrive. Returns the full text.
 * Throws on error so the caller can fall back to the offline brain.
 */
export async function cortexReply(brain, th, { apiKey, model = 'claude-opus-5-5', onText = () => {} }) {
  const { default: Anthropic } = await loadSdk();
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  const params = {
    model,
    max_tokens: 1024,
    system: systemPrompt(brain, th),
    messages: [...history(brain), { role: 'user', content: th.p.text }],
    output_config: { effort: 'low' }, // conversational replies: fast and inexpensive
  };
  // Server-side refusal fallback (supported on Opus 5.5 and Sonnet 5.5).
  if (model !== 'claude-haiku-5-5') {
    params.betas = ['server-side-fallback-2026-07-01'];
    params.fallbacks = 'default';
  }
  const stream = client.beta.messages.stream(params);
  let text = '';
  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      text += event.delta.text;
      onText(event.delta.text);
    }
  }
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error('refusal');
  return text.trim();
}

export function describeError(err) {
  const status = err && err.status;
  if (status === 401) return 'API key was rejected. Check it in Settings.';
  if (status === 429) return 'Rate limited by the API. Using my own brain for now.';
  if (status === 400 && /credit/i.test(err.message || '')) return 'Your Anthropic account has no API credits left.';
  if (err && err.message === 'refusal') return 'Claude declined that one, so I answered with my own brain.';
  if (err && /Failed to fetch|NetworkError|import/i.test(err.message || '')) return 'No internet connection to Claude. Using my own brain.';
  return `Claude cortex error: ${(err && err.message) || err}`;
}
