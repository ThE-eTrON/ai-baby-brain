# 🧠 AI Baby Brain 2.0

An AI baby you talk to. It **understands your emotions**, **learns how you communicate day by day**, and **grows from a newborn into a mature, human-like mind over 90 days**. A live dashboard shows what is happening inside its brain.

Everything it learns stays **on your device** (browser storage). Nothing is uploaded unless you choose to connect Claude.

## Features

| | |
|---|---|
| 👶 **Living face** | A soft, lifelike animated baby face that blinks, breathes, follows your cursor, talks, and shows its feelings (laughs, cries real tears, pouts, gasps, blushes with love). It grows hair and first teeth as it ages. Skin tone, eye and hair colour are adjustable. Or switch **Face style → Real photo** and upload a photo per feeling (calm, joy, love, sad, fear, anger, surprise, curious, talking); it cross-fades between them as the baby's mood changes. A bundled photo set can be placed in `faces/` (listed in `faces/manifest.json`). |
| 💬 **Talk** | Chat by text or **voice** (mic input + spoken replies whose voice matures with age). |
| ❤️ **Emotion understanding** | Detects 8 emotions from words, emoji, negation ("not happy"), intensifiers, punctuation, CAPS, Hinglish words, and how loud you speak. Learns **your personal trigger words** (e.g. "office" → stress). |
| 📚 **Learns your communication** | Vocabulary, phrases you repeat, message length, emoji/question habits, active hours, facts you share (name, likes, people, places, work). Import a WhatsApp `.txt` export to learn from past chats. |
| 🧬 **Human-like learning** | Words become *neurons*; words used together wire together (*Hebbian synapses*); spreading activation for association; emotional moments become *episodic memories*; daily **sleep** consolidates memories, prunes weak synapses, and produces dreams. |
| 🌱 **Auto growth over 3 months** | Newborn → Infant → Toddler → Child → Adolescent → Mature Mind. Growth = 60% time (90 days) + 40% experience, so it needs both time *and* conversation. Its speech, empathy and reasoning change at each stage. |
| 📊 **Brain dashboard** | Animated neural network, 7 brain regions (amygdala, hippocampus, Broca's, Wernicke's…), emotional radar, mood timeline, insights about your patterns, communication style, memories, dreams, thought journal. |
| 🤖 **Optional Claude cortex** | Add an Anthropic API key in Settings and Claude speaks for the baby, guided by its stage, memories, your emotion and your style. Without a key it talks with its own offline brain. |

## Run it

It is a static site, no build step:

```bash
python3 -m http.server 8765
```

Then open http://localhost:8765. (Opening `index.html` directly from disk won't work, because browsers block ES modules on `file://`.)

## Tests

```bash
node --test tests/
```

## Deploy

Every push to `main` runs the tests, and (for a public repo) deploys to **GitHub Pages** via `.github/workflows/deploy.yml`.

## Project layout

```
index.html          app shell (Talk / Brain / Settings)
css/style.css       dark theme
js/emotions.js      emotion detection
js/brain.js         the brain: perception, learning, memory, growth, sleep, insights
js/language.js      offline stage-by-stage speech
js/cortex.js        optional Claude integration (Anthropic SDK)
js/voice.js         speech recognition, voice energy, speech synthesis
js/dashboard.js     brain visualisations
js/app.js           wiring
tests/              Node tests for the brain engine
```

## Privacy

- Brain data lives in `localStorage` in your browser. Use **Settings → Export brain** to back it up or move it.
- If you add an API key, it is stored only in your browser and recent conversation context is sent only to Anthropic's API.
- If someone seems to be in crisis, the baby is instructed to encourage reaching out to trusted people or a helpline. It is not a therapist.
