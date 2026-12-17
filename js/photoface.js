// Real photo face: shows a photograph of a baby for each emotion, cross-fading between
// them, breathing gently and "talking" while replying. Photos come from uploads
// (stored on this device) and/or a bundled set in faces/ (listed in faces/manifest.json).

import { EMOTION_META } from './emotions.js';

export const PHOTO_SLOTS = ['calm', 'joy', 'love', 'sadness', 'fear', 'anger', 'surprise', 'curiosity', 'talking'];
const KEY = 'aibaby.photos.v1';

export function loadUploadedPhotos() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}

export function saveUploadedPhotos(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); return true; } catch { return false; }
}

/** Bundled photo set shipped with the site, if any. */
export async function loadBundledPhotos() {
  try {
    const r = await fetch('faces/manifest.json', { cache: 'no-cache' });
    if (!r.ok) return {};
    const list = await r.json();
    return Object.fromEntries(list.filter(s => PHOTO_SLOTS.includes(s)).map(s => [s, `faces/${s}.jpg`]));
  } catch { return {}; }
}

/** Read an image file, centre-crop to a square and shrink it so it fits in browser storage. */
export function fileToSquareDataUrl(file, size = 360) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.width, img.height);
      const c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export class PhotoFace {
  constructor(el, { photos }) {
    this.el = el;
    this.photos = photos;
    this.emotion = 'calm';
    this.front = 0;
    el.innerHTML = `<div class="pf"><img class="pf-img on" alt="" /><img class="pf-img" alt="" /><span class="pf-badge"></span></div>`;
    this.root = el.firstChild;
    this.imgs = [...el.querySelectorAll('img')];
    this.badge = el.querySelector('.pf-badge');
    this.show(this.src('calm'));
    this.apply();
  }

  src(e) { return this.photos[e] || this.photos.calm; }

  show(src) {
    this.want = src; // only the latest request may win, even if an older image loads later
    const cur = this.imgs[this.front];
    const next = this.imgs[1 - this.front];
    if (cur.getAttribute('src') === src) { next.onload = null; return; }
    next.onload = () => {
      if (this.want !== src) return;
      next.onload = null;
      next.classList.add('on'); cur.classList.remove('on'); this.front = 1 - this.front;
    };
    if (next.getAttribute('src') === src && next.complete) next.onload();
    else next.src = src;
  }

  apply() {
    const m = EMOTION_META[this.emotion] || EMOTION_META.calm;
    this.root.style.setProperty('--ring', m.color);
    this.root.dataset.emotion = this.emotion;
    this.badge.textContent = m.emoji;
    this.el.setAttribute('aria-label', `Baby photo feeling ${this.emotion}`);
  }

  setEmotion(e) {
    this.emotion = EMOTION_META[e] ? e : 'calm';
    this.apply();
    if (!this.talking) this.show(this.src(this.emotion));
  }

  setLook() {}
  setStage() {}

  talk(on) {
    this.talking = on;
    clearInterval(this.timer);
    this.root.classList.toggle('talking', on);
    if (on && this.photos.talking) {
      let open = false;
      this.timer = setInterval(() => { open = !open; this.show(open ? this.photos.talking : this.src(this.emotion)); }, 260);
    } else this.show(this.src(this.emotion));
  }

  destroy() { clearInterval(this.timer); }
}
