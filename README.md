# 🧠 AI Baby Brain 2.0

An AI baby you talk to. It **understands your emotions**, **learns how you communicate day by day**, and **grows from a newborn into a mature, human-like mind over 90 days**. A live dashboard shows what is happening inside its brain.

Everything it learns stays **on your device** (browser storage). Nothing is uploaded unless you choose to connect Claude.

## Features

| | |
|---|---|
| 🧬 **Bio-engineered face** | Inspired by BabyX (Auckland Bioengineering Institute): a **real baby photo brought to life by 19 virtual facial muscles** (zygomaticus, frontalis, corrugator, orbicularis oculi/oris, jaw…), each contracting and relaxing at its own speed. The brain drives the muscles; the muscles move a 478-point face mesh in WebGL. It blinks, looks at you, smiles, frowns, cries and lip-syncs. Falls back to an animated illustration until a photo is added. |
| 🧪 **Neurochemistry** | Simulated dopamine, oxytocin, cortisol, serotonin and noradrenaline rise with experiences and decay to baseline. They shape its feelings and face, and dopamine speeds up learning while stress slows it. |
| 👁️ **Senses (camera)** | Sees you through the webcam (Google MediaPipe, on-device): knows when you're there, follows you with its eyes, reads your facial expression, giggles at **peek-a-boo**, and gets distressed in the **still-face** test when you stop reacting. |
| 🦆 **Learns names for things** | Hold up an object (or show a picture) and say "this is a spider". It links what it sees to the word, names it next time, and relearns when you correct it ("no, it's a duck"). |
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

## Adding the baby photo

Put a front-facing, calm baby photo at `faces/baby.jpg` and set `faces/manifest.json` to `{"photo": "baby.jpg"}`, or upload one in **Settings → Appearance**.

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
js/chemistry.js     simulated neurotransmitters
js/muscles.js       virtual facial muscles
js/photorig.js      WebGL face mesh moved by the muscles
js/realface.js      photo + landmarks + muscles = living face
js/vision.js        camera senses and visual word learning (MediaPipe)
js/face.js          illustrated fallback face
js/dashboard.js     brain visualisations
js/app.js           wiring
tests/              Node tests for the brain engine
```

## Privacy

- Camera frames are processed in your browser by MediaPipe and never uploaded.

- Brain data lives in `localStorage` in your browser. Use **Settings → Export brain** to back it up or move it.
- If you add an API key, it is stored only in your browser and recent conversation context is sent only to Anthropic's API.
- If someone seems to be in crisis, the baby is instructed to encourage reaching out to trusted people or a helpline. It is not a therapist.
