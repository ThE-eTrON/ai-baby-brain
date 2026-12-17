// Real face controller: photo + landmarks -> PhotoRig, animated by Muscles every frame.
// Same interface as the illustrated face (setEmotion / setStage / setLook / talk / destroy)
// plus say(), setChem(), lookAt().

import { PhotoRig } from './photorig.js';
import { Muscles } from './muscles.js';
import { faceTessellation, landmarksForImage } from './vision.js';

const LM_CACHE = 'aibaby.facelm.v1';

function keyFor(src) { let h = 0; const s = src.length + src.slice(0, 200) + src.slice(-200); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); }

export async function loadImage(src) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  return img;
}

export class RealFace {
  static async create(container, { src, landmarks = null, mirrors = [] }) {
    const img = await loadImage(src);
    let lm = landmarks;
    if (!lm) {
      const cache = JSON.parse(localStorage.getItem(LM_CACHE) || '{}');
      const k = keyFor(src);
      lm = cache[k];
      if (!lm) {
        lm = await landmarksForImage(img);
        if (!lm) throw new Error('No face found in that photo. Use a clear, front-facing photo.');
        try { localStorage.setItem(LM_CACHE, JSON.stringify({ [k]: lm })); } catch { /* cache is optional */ }
      }
    }
    const tess = await faceTessellation();
    return new RealFace(container, img, lm, tess, mirrors);
  }

  constructor(container, img, lm, tess, mirrors) {
    this.container = container;
    container.innerHTML = '<canvas class="rf-canvas"></canvas>';
    this.canvas = container.firstChild;
    this.rig = new PhotoRig(this.canvas, { tessellation: tess });
    this.rig.load(img, lm);
    this.mirrorEls = mirrors.map(el => { el.innerHTML = '<canvas class="rf-mirror"></canvas>'; const c = el.firstChild; this.rig.addMirror(c); return el; });
    this.m = new Muscles();
    this.m.setEmotion('calm', 0.4);
    this.alive = true;
    let last = performance.now();
    const frame = now => {
      if (!this.alive) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const act = this.m.step(dt);
      this.rig.render(act, this.m.gaze, this.m.head, now / 1000);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  setEmotion(e, i) { this.m.setEmotion(e, i); }
  setChem(levels) { this.m.setChem(levels); }
  lookAt(x, y) { this.m.lookAt(x, y); }
  lookAway() { this.m.lookAway(); }
  say(text) { this.m.say(text); }
  talk(on) { if (!on) this.m.stopSpeaking(); }
  setStage() {}
  setLook() {}
  get muscles() { return this.m.act; }
  destroy() { this.alive = false; for (const el of this.mirrorEls) el.innerHTML = ''; }
}
