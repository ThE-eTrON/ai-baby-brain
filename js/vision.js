// The baby's eyes: Google MediaPipe running entirely in the browser (nothing uploaded).
// - landmarksForImage(): finds 478 face points in a photo (for the real-face rig)
// - Eyes: webcam senses — are you there, where, your facial expression, peek-a-boo, still face
// - WordVision: learns names for things it sees (image embeddings + nearest neighbour)

const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0';
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const EMBED_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_embedder/mobilenet_v3_small/float32/1/mobilenet_v3_small.tflite';

let mpPromise = null;
export function loadMediaPipe() {
  mpPromise ||= (async () => {
    const mp = await import(`${MP}/vision_bundle.mjs`);
    const fileset = await mp.FilesetResolver.forVisionTasks(`${MP}/wasm`);
    return { mp, fileset };
  })();
  return mpPromise;
}

export async function faceTessellation() {
  const { mp } = await loadMediaPipe();
  const e = mp.FaceLandmarker.FACE_LANDMARKS_TESSELATION;
  const tris = [];
  for (let i = 0; i + 2 < e.length; i += 3) tris.push([e[i].start, e[i + 1].start, e[i + 2].start]);
  return tris;
}

export async function landmarksForImage(img) {
  const { mp, fileset } = await loadMediaPipe();
  const fl = await mp.FaceLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath: FACE_MODEL }, runningMode: 'IMAGE', numFaces: 1 });
  const r = fl.detect(img);
  fl.close();
  const f = r.faceLandmarks[0];
  return f ? f.map(p => [+p.x.toFixed(5), +p.y.toFixed(5)]) : null;
}

const bs = (cats, name) => (cats.find(c => c.categoryName === name) || { score: 0 }).score;

export class Eyes {
  constructor({ onEvent = () => {}, onUpdate = () => {} } = {}) {
    this.onEvent = onEvent;
    this.onUpdate = onUpdate;
    this.on = false;
    this.s = { present: false, since: 0, absentSince: 0, everSeen: false, x: 0.5, y: 0.5, expr: { smile: 0, frown: 0, surprise: 0, sad: 0, talk: 0 }, emotion: 'calm', stillSince: 0, engagedAt: 0, peekaboos: 0, stillFace: false };
    this.history = [];
  }

  async start() {
    if (this.on) return;
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
    this.video = document.createElement('video');
    this.video.playsInline = true; this.video.muted = true; this.video.srcObject = this.stream;
    await this.video.play();
    const { mp, fileset } = await loadMediaPipe();
    this.fl = await mp.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: FACE_MODEL, delegate: 'GPU' }, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true,
    });
    this.on = true;
    this.s.engagedAt = performance.now();
    this.loop();
  }

  stop() {
    this.on = false;
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    if (this.fl) { this.fl.close(); this.fl = null; }
  }

  loop() {
    if (!this.on) return;
    const now = performance.now();
    if (!this.last || now - this.last > 70 && this.video.readyState >= 2) {
      this.last = now;
      try { this.sense(this.fl.detectForVideo(this.video, now), now); } catch { /* skip frame */ }
    }
    requestAnimationFrame(() => this.loop());
  }

  sense(r, now) {
    const s = this.s;
    const face = r.faceLandmarks && r.faceLandmarks[0];
    if (face) {
      if (!s.present) {
        const away = s.absentSince ? now - s.absentSince : Infinity;
        s.present = true; s.since = now;
        // Peek-a-boo: you vanished briefly and came back.
        if (s.everSeen && away > 500 && away < 6000) { s.peekaboos++; this.onEvent('peekaboo', { away }); }
        else this.onEvent('arrive', { away });
        s.everSeen = true;
      }
      let minX = 1, maxX = 0, minY = 1, maxY = 0;
      for (const p of face) { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; }
      s.x = (minX + maxX) / 2; s.y = (minY + maxY) / 2; s.size = maxX - minX;
      const c = (r.faceBlendshapes[0] || { categories: [] }).categories;
      const prev = { ...s.expr };
      s.expr = {
        smile: (bs(c, 'mouthSmileLeft') + bs(c, 'mouthSmileRight')) / 2,
        frown: (bs(c, 'browDownLeft') + bs(c, 'browDownRight')) / 2,
        sad: (bs(c, 'mouthFrownLeft') + bs(c, 'mouthFrownRight')) / 2 * 0.6 + bs(c, 'browInnerUp') * 0.4,
        surprise: bs(c, 'browInnerUp') * 0.3 + (bs(c, 'browOuterUpLeft') + bs(c, 'browOuterUpRight')) / 2 * 0.3 + bs(c, 'jawOpen') * 0.4,
        talk: bs(c, 'jawOpen'),
      };
      const e = s.expr;
      s.emotion = e.smile > 0.45 ? 'joy' : e.frown > 0.45 ? 'anger' : e.surprise > 0.45 ? 'surprise' : e.sad > 0.35 ? 'sadness' : 'calm';
      if (prev.smile < 0.45 && e.smile >= 0.45) this.onEvent('smile', {});
      if (prev.frown < 0.45 && e.frown >= 0.45) this.onEvent('frown', {});
      // Still face: present and watching, but no expression change or talking for a while.
      const change = Object.keys(e).reduce((a, k) => a + Math.abs(e[k] - prev[k]), 0) + Math.abs(s.x - (s.px ?? s.x)) * 3;
      s.px = s.x;
      if (change > 0.12) {
        if (s.stillFace) { s.stillFace = false; this.onEvent('reengage', {}); }
        s.stillSince = now; s.engagedAt = now;
      } else if (!s.stillFace && now - s.stillSince > 7000 && now - s.since > 7000) {
        s.stillFace = true; this.onEvent('stillface', {});
      }
    } else if (s.present) {
      s.present = false; s.absentSince = now; s.stillFace = false;
      this.onEvent('leave', {});
    }
    this.onUpdate(s);
  }

  /** Centre crop of the current frame (where you'd hold up an object). */
  snapshot(size = 224, crop = 0.62) {
    if (!this.video) return null;
    const v = this.video, side = Math.min(v.videoWidth, v.videoHeight) * crop;
    const c = document.createElement('canvas'); c.width = c.height = size;
    c.getContext('2d').drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, size, size);
    return c;
  }

  /** Mark yourself as engaged (typing/talking also counts as interacting). */
  poke() { this.s.engagedAt = performance.now(); this.s.stillSince = performance.now(); if (this.s.stillFace) { this.s.stillFace = false; this.onEvent('reengage', {}); } }
}

// ---------- Learning names for things it sees ----------
function b64(bytes) { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); }
function unb64(str) { const s = atob(str); const a = new Int8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = (s.charCodeAt(i) << 24) >> 24; return a; }
function cosine(a, b) { let d = 0, na = 0, nb = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return d / (Math.sqrt(na * nb) || 1); }

export class WordVision {
  constructor(store) { this.store = store; this.bg = []; this.cache = new Map(); }

  async ready() {
    if (this.emb) return this.emb;
    const { mp, fileset } = await loadMediaPipe();
    this.emb = await mp.ImageEmbedder.createFromOptions(fileset, { baseOptions: { modelAssetPath: EMBED_MODEL }, runningMode: 'IMAGE', quantize: true, l2Normalize: true });
    return this.emb;
  }

  async embed(source) {
    const emb = await this.ready();
    const e = emb.embed(source).embeddings[0];
    return e.quantizedEmbedding ? Int8Array.from(e.quantizedEmbedding, v => (v << 24) >> 24) : Int8Array.from(e.floatEmbedding.map(v => Math.round(v * 127)));
  }

  vec(ex) { if (!this.cache.has(ex.q)) this.cache.set(ex.q, unb64(ex.q)); return this.cache.get(ex.q); }

  /** Remember that what's in `source` is called `word`. */
  async learn(word, source, thumbSource = source) {
    const v = await this.embed(source);
    const t = document.createElement('canvas'); t.width = t.height = 72;
    t.getContext('2d').drawImage(thumbSource, 0, 0, 72, 72);
    const ex = { w: word.toLowerCase(), q: b64(new Uint8Array(v.buffer)), thumb: t.toDataURL('image/jpeg', 0.7), t: Date.now(), n: 1 };
    this.store.push(ex);
    if (this.store.length > 150) this.store.splice(0, this.store.length - 150);
    return ex;
  }

  /** Remember what "nothing special" (just you / the room) looks like, so it doesn't name it. */
  async learnBackground(source) { this.bg.push(await this.embed(source)); if (this.bg.length > 12) this.bg.shift(); }

  /** Best guess for what's in `source`. */
  async recognize(source) {
    if (!this.store.length) return null;
    const v = await this.embed(source);
    const best = {};
    for (const ex of this.store) {
      const sim = cosine(v, this.vec(ex)) + Math.min(0.03, (ex.n - 1) * 0.005);
      if (!(ex.w in best) || sim > best[ex.w].sim) best[ex.w] = { sim, ex };
    }
    const ranked = Object.entries(best).sort((a, b) => b[1].sim - a[1].sim);
    const bg = this.bg.reduce((m, b) => Math.max(m, cosine(v, b)), 0);
    return { word: ranked[0][0], sim: ranked[0][1].sim, ex: ranked[0][1].ex, second: ranked[1] ? ranked[1][1].sim : 0, bg };
  }

  words() {
    const m = {};
    for (const ex of this.store) (m[ex.w] ||= { w: ex.w, n: 0, thumb: ex.thumb, t: ex.t }).n += 1;
    return Object.values(m).sort((a, b) => b.n - a.n);
  }

  forget(word) { for (let i = this.store.length - 1; i >= 0; i--) if (this.store[i].w === word) this.store.splice(i, 1); }
}
