// Voice: listen with the Web Speech API, sense loudness (arousal) from the mic,
// and speak back with a voice whose pitch matures as the baby grows.

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

export const voiceSupport = {
  listen: !!Recognition,
  speak: 'speechSynthesis' in window,
};

export class Ears {
  constructor({ lang = 'en-US', onInterim, onFinal, onState }) {
    this.lang = lang;
    this.onInterim = onInterim;
    this.onFinal = onFinal;
    this.onState = onState;
    this.listening = false;
    this.energy = [];
  }

  async start() {
    if (!Recognition || this.listening) return;
    this.rec = new Recognition();
    this.rec.lang = this.lang;
    this.rec.interimResults = true;
    this.rec.continuous = false;
    this.energy = [];
    this.rec.onresult = ev => {
      let interim = '', final = '';
      for (const r of ev.results) (r.isFinal ? (final += r[0].transcript) : (interim += r[0].transcript));
      if (final) this.onFinal(final.trim(), this.arousal());
      else this.onInterim(interim);
    };
    this.rec.onend = () => this.stop();
    this.rec.onerror = () => this.stop();
    this.listening = true;
    this.onState(true);
    this.rec.start();
    this.sampleMic();
  }

  // Loudness tells the brain how energetic you sound (a simple arousal signal).
  async sampleMic() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.ctx = new AudioContext();
      const src = this.ctx.createMediaStreamSource(this.stream);
      const an = this.ctx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an);
      const buf = new Float32Array(an.fftSize);
      const tick = () => {
        if (!this.listening) return;
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        const rms = Math.sqrt(sum / buf.length);
        if (rms > 0.01) this.energy.push(rms);
        requestAnimationFrame(tick);
      };
      tick();
    } catch { /* mic level is optional */ }
  }

  arousal() {
    if (this.energy.length < 5) return null;
    const avg = this.energy.reduce((a, b) => a + b, 0) / this.energy.length;
    return Math.max(0, Math.min(1, (avg - 0.02) / 0.15));
  }

  stop() {
    if (!this.listening) return;
    this.listening = false;
    try { this.rec && this.rec.stop(); } catch { /* already stopped */ }
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    if (this.ctx) this.ctx.close().catch(() => {});
    this.onState(false);
  }
}

export function speak(text, { stageId = 0, lang = 'en-US', mood = 0 } = {}) {
  if (!voiceSupport.speak) return;
  const clean = text.replace(/\p{Extended_Pictographic}|\*[^*]*\*/gu, '').trim();
  if (!clean) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = lang;
  u.pitch = Math.max(0.9, 1.9 - stageId * 0.17) + mood * 0.1; // high baby voice that deepens with age
  u.rate = 0.85 + stageId * 0.04;
  const voices = speechSynthesis.getVoices().filter(v => v.lang.startsWith(lang.split('-')[0]));
  if (voices.length) u.voice = voices.find(v => /female|samantha|google/i.test(v.name)) || voices[0];
  speechSynthesis.speak(u);
}
