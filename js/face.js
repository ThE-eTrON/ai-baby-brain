// A soft, lifelike baby face drawn in SVG. It blinks, breathes, follows your cursor,
// talks, shows the baby's emotion (smile, laugh, tears, pout, gasp…) and grows older
// with each developmental stage (more hair, longer face, first teeth).

export const SKIN = {
  light:  { label: 'Light',  hi: '#ffece0', mid: '#f7cdb2', lo: '#e2a786', lip: '#d98a86', blush: '#ff8a8a' },
  medium: { label: 'Medium', hi: '#f8dcc0', mid: '#e3b18a', lo: '#c48a62', lip: '#c9776d', blush: '#f2786f' },
  tan:    { label: 'Tan',    hi: '#ecc39e', mid: '#cf9768', lo: '#a96f45', lip: '#b8695c', blush: '#e0675c' },
  brown:  { label: 'Brown',  hi: '#d39f72', mid: '#a96f45', lo: '#7d4c2b', lip: '#8f4f44', blush: '#c9554b' },
  deep:   { label: 'Deep',   hi: '#9b6844', mid: '#71452a', lo: '#4f2e1a', lip: '#6b3a33', blush: '#b0473f' },
};
export const EYES = {
  brown: { label: 'Brown', a: '#8a5a33', b: '#3a2312' },
  dark:  { label: 'Dark brown', a: '#5a3a22', b: '#1e120a' },
  hazel: { label: 'Hazel', a: '#9a8a3e', b: '#4c3a1a' },
  green: { label: 'Green', a: '#6f9a5a', b: '#2d4a24' },
  blue:  { label: 'Blue',  a: '#7fb0e0', b: '#2a5585' },
  grey:  { label: 'Grey',  a: '#a7b4bf', b: '#4d5964' },
};
export const HAIR = {
  black:  { label: 'Black', a: '#2a211c', b: '#0e0b09' },
  brown:  { label: 'Brown', a: '#6b4a33', b: '#3a2617' },
  blonde: { label: 'Blonde', a: '#e0c27a', b: '#b08a3e' },
  red:    { label: 'Auburn', a: '#a5532e', b: '#6a2f15' },
};

// How each emotion shapes the face.
const EXPR = {
  calm:      { brow: 0,  tilt: 0,  mouth: 'smile',    blush: 0.35, open: 1 },
  joy:       { brow: -3, tilt: 0,  mouth: 'laugh',    blush: 0.6,  open: 0.72 },
  love:      { brow: -2, tilt: -2, mouth: 'bigsmile', blush: 0.9,  open: 0.62 },
  sadness:   { brow: -1, tilt: 7,  mouth: 'frown',    blush: 0.45, open: 0.8, tears: true },
  fear:      { brow: -7, tilt: 5,  mouth: 'gasp',     blush: 0.15, open: 1.12, sweat: true },
  anger:     { brow: 3,  tilt: -7, mouth: 'grr',      blush: 0.7,  open: 0.75 },
  surprise:  { brow: -9, tilt: 0,  mouth: 'o',        blush: 0.3,  open: 1.18 },
  curiosity: { brow: -4, tilt: -4, mouth: 'smirk',    blush: 0.3,  open: 1.02, headTilt: -7 },
};

let uid = 0;

export class BabyFace {
  constructor(el, { body = false } = {}) {
    this.el = el;
    this.body = body;
    this.p = `bf${++uid}`;
    this.s = { skin: 'medium', eyes: 'brown', hair: 'black', stage: 0, emotion: 'calm', intensity: 0.5 };
    this.talking = false;
    this.render();
    this.blinkLoop();
    this.onMove = e => this.look(e.clientX, e.clientY);
    document.addEventListener('mousemove', this.onMove);
  }

  destroy() {
    clearTimeout(this.blinkTimer); clearInterval(this.talkTimer);
    document.removeEventListener('mousemove', this.onMove);
    this.dead = true;
  }

  setLook(look = {}) { Object.assign(this.s, look); this.render(); }
  setStage(stage) { if (stage !== this.s.stage) { this.s.stage = stage; this.render(); } }
  setEmotion(emotion, intensity = 0.6) {
    if (emotion === this.s.emotion && Math.abs(intensity - this.s.intensity) < 0.1) return;
    this.s.emotion = EXPR[emotion] ? emotion : 'calm';
    this.s.intensity = intensity;
    this.render();
  }

  talk(on) {
    this.talking = on;
    const still = this.el.querySelector('.bf-mouth');
    const mover = this.el.querySelector('.bf-talk');
    if (!still || !mover) return;
    clearInterval(this.talkTimer);
    still.style.display = on ? 'none' : '';
    mover.style.display = on ? '' : 'none';
    if (on) {
      this.talkTimer = setInterval(() => {
        mover.setAttribute('ry', (2 + Math.random() * 6).toFixed(1));
        mover.setAttribute('rx', (6 + Math.random() * 3).toFixed(1));
      }, 110);
    }
  }

  blinkLoop() {
    const blink = () => {
      if (this.dead) return;
      const eyes = this.el.querySelectorAll('.bf-eye');
      eyes.forEach(e => { e.style.transform = 'scaleY(0.08)'; });
      setTimeout(() => eyes.forEach(e => { e.style.transform = ''; }), 130);
      // Babies blink rarely; occasionally a double blink.
      this.blinkTimer = setTimeout(blink, Math.random() < 0.2 ? 260 : 2500 + Math.random() * 4000);
    };
    this.blinkTimer = setTimeout(blink, 1500);
  }

  look(x, y) {
    const r = this.el.getBoundingClientRect();
    if (!r.width) return;
    const dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height * 0.45);
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / 300);
    const tx = (dx / d) * 3.6 * k, ty = (dy / d) * 2.6 * k;
    this.el.querySelectorAll('.bf-iris').forEach(g => g.setAttribute('transform', `translate(${tx.toFixed(2)} ${ty.toFixed(2)})`));
  }

  render() {
    this.el.innerHTML = build(this.p, this.s, this.body);
    if (this.talking) this.talk(true);
  }
}

function build(p, s, body) {
  const sk = SKIN[s.skin] || SKIN.medium;
  const ir = EYES[s.eyes] || EYES.brown;
  const hr = HAIR[s.hair] || HAIR.black;
  const st = s.stage;
  const age = st / 5;
  const ex = EXPR[s.emotion] || EXPR.calm;
  const k = 0.55 + 0.45 * Math.min(1, s.intensity * 1.4); // expression strength

  const headRy = 84 + age * 7;
  const headRx = 80 - age * 2;
  const cy = 118;
  const eyeY = 114 - age * 1;
  const eyeR = 1.3 - age * 0.2;
  const lx = 66 + age * 1.5, rx = 134 - age * 1.5;
  const T = cy - headRy, B = cy + headRy, L0 = 100 - headRx, R0 = 100 + headRx;
  // Baby proportions: big round cranium, full low cheeks, small soft chin.
  const headPath = `M100 ${T} C${100 + headRx * 0.62} ${T} ${R0} ${cy - headRy * 0.6} ${R0} ${cy + 4} C${R0} ${cy + headRy * 0.62} ${100 + headRx * 0.64} ${B} 100 ${B} C${100 - headRx * 0.64} ${B} ${L0} ${cy + headRy * 0.62} ${L0} ${cy + 4} C${L0} ${cy - headRy * 0.6} ${100 - headRx * 0.62} ${T} 100 ${T} Z`;
  const my = 170 + age * 4;
  const open = 1 + (ex.open - 1) * k;
  const browY = eyeY - 25 + ex.brow * k;
  const tilt = ex.tilt * k;
  const blush = Math.min(1, ex.blush * (0.7 + 0.5 * s.intensity));
  const head = ex.headTilt ? ex.headTilt * k : 0;
  const vb = body ? '0 0 200 250' : '6 20 188 196';

  const brow = (x, side) => {
    const inner = x + side * 13, outer = x - side * 15;
    const innerY = browY + 1 - tilt * 0.8;
    return `<path d="M${outer} ${browY + 3} Q${x - side * 1} ${browY - 5} ${inner} ${innerY}" stroke="${hr.a}" stroke-width="${2.2 + age * 1.6}" stroke-linecap="round" fill="none" opacity="${0.28 + age * 0.45}"/>`;
  };

  const eye = (x, side) => `
    <g class="bf-eye" style="transform-box:fill-box;transform-origin:center;transition:transform .09s">
      <g transform="translate(${x} ${eyeY}) scale(${eyeR} ${eyeR * open})">
        <clipPath id="${p}c${side}"><ellipse cx="0" cy="0" rx="17" ry="14.5"/></clipPath>
        <ellipse cx="0" cy="0" rx="17" ry="14.5" fill="url(#${p}scl)"/>
        <g clip-path="url(#${p}c${side})">
          <g class="bf-iris">
            <circle cx="0" cy="1" r="11.2" fill="url(#${p}iris)"/>
            <circle cx="0" cy="1" r="11.2" fill="none" stroke="${ir.b}" stroke-width="1.4" opacity=".75"/>
            <circle cx="0" cy="1" r="5.6" fill="#0b0705"/>
            <circle cx="4" cy="-3.5" r="3.3" fill="#fff" opacity=".95"/>
            <circle cx="-3.4" cy="4.6" r="1.4" fill="#fff" opacity=".7"/>
          </g>
          <ellipse cx="0" cy="-12" rx="19" ry="6" fill="${sk.lo}" opacity=".35"/>
        </g>
        <path d="M-18 -1 Q0 -19.5 18 -1" stroke="#2b1a12" stroke-width="2" fill="none" stroke-linecap="round"/>
        <path d="M${side * 15} -6 l${side * 5} -4 M${side * 11} -10 l${side * 4} -5 M${side * 6} -12.5 l${side * 2} -5" stroke="#2b1a12" stroke-width="0.9" stroke-linecap="round" opacity=".55"/>
        <path d="M-14 9 Q0 16 14 9" stroke="${sk.lo}" stroke-width="1.6" fill="none" opacity=".55"/>
      </g>
    </g>`;

  const lipW = 3.6;
  const L = sk.lip;
  const teeth = st >= 2 ? `<rect x="94.3" y="${my - 2.4}" width="5" height="${3 + age * 1.5}" rx="1.2" fill="#fffaf1"/><rect x="100.7" y="${my - 2.4}" width="5" height="${3 + age * 1.5}" rx="1.2" fill="#fffaf1"/>` : '';
  const mouths = {
    smile: `<path d="M86 ${my} Q100 ${my + 8 * k} 114 ${my}" stroke="${L}" stroke-width="${lipW}" fill="none" stroke-linecap="round"/><path d="M93 ${my + 5} Q100 ${my + 8} 107 ${my + 5}" stroke="${sk.lo}" stroke-width="1.4" fill="none" opacity=".45"/>`,
    bigsmile: `<path d="M81 ${my - 3} Q100 ${my + 15 * k} 119 ${my - 3}" stroke="${L}" stroke-width="${lipW + 0.6}" fill="none" stroke-linecap="round"/><path d="M79 ${my - 5} q2 -2 4 1 M121 ${my - 5} q-2 -2 -4 1" stroke="${sk.lo}" stroke-width="1.4" fill="none" opacity=".6"/>`,
    laugh: `<clipPath id="${p}m"><path d="M79 ${my - 4} Q100 ${my + 1} 121 ${my - 4} C120 ${my + 13 * k} 109 ${my + 21 * k} 100 ${my + 21 * k} C91 ${my + 21 * k} 80 ${my + 13 * k} 79 ${my - 4} Z"/></clipPath>
      <path d="M79 ${my - 4} Q100 ${my + 1} 121 ${my - 4} C120 ${my + 13 * k} 109 ${my + 21 * k} 100 ${my + 21 * k} C91 ${my + 21 * k} 80 ${my + 13 * k} 79 ${my - 4} Z" fill="#6e2530"/>
      <g clip-path="url(#${p}m)">${teeth}<ellipse cx="100" cy="${my + 17 * k}" rx="12" ry="7" fill="#e27c86"/></g>
      <path d="M79 ${my - 4} Q100 ${my + 1} 121 ${my - 4} C120 ${my + 13 * k} 109 ${my + 21 * k} 100 ${my + 21 * k} C91 ${my + 21 * k} 80 ${my + 13 * k} 79 ${my - 4} Z" fill="none" stroke="${L}" stroke-width="2.4" stroke-linejoin="round"/>`,
    frown: `<path d="M86 ${my + 6} Q100 ${my - 5 * k} 114 ${my + 6}" stroke="${L}" stroke-width="${lipW}" fill="none" stroke-linecap="round"/><path d="M92 ${my + 8} Q100 ${my + 12} 108 ${my + 8}" stroke="${L}" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".8"/>`,
    gasp: `<path d="M88 ${my + 2} Q94 ${my - 3} 100 ${my + 1} Q106 ${my - 3} 112 ${my + 2} Q100 ${my + 10 * k} 88 ${my + 2} Z" fill="#6e2530" stroke="${L}" stroke-width="2.2" stroke-linejoin="round"/>`,
    grr: `<path d="M86 ${my + 4} Q100 ${my - 2} 114 ${my + 4}" stroke="${L}" stroke-width="${lipW + 0.8}" fill="none" stroke-linecap="round"/><path d="M90 ${my + 9} l20 0" stroke="${sk.lo}" stroke-width="1.4" opacity=".5"/>`,
    o: `<ellipse cx="100" cy="${my + 3}" rx="${6 + 2 * k}" ry="${7 + 3 * k}" fill="#6e2530" stroke="${L}" stroke-width="2.6"/><ellipse cx="100" cy="${my + 7}" rx="4" ry="2.5" fill="#e27c86" opacity=".8"/>`,
    smirk: `<path d="M88 ${my + 2} Q103 ${my + 7} 114 ${my - 3}" stroke="${L}" stroke-width="${lipW}" fill="none" stroke-linecap="round"/>`,
  };

  const hair = hairFor(st, hr, p);
  const tears = ex.tears ? `
    <g class="bf-tears">
      <path d="M${lx - 4} ${eyeY + 15} q-4 9 0 12 q4 -3 0 -12z" fill="url(#${p}tear)"><animateTransform attributeName="transform" type="translate" values="0 0;0 26;0 26" keyTimes="0;.85;1" dur="2.2s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.15;.8;1" dur="2.2s" repeatCount="indefinite"/></path>
      <path d="M${rx + 4} ${eyeY + 15} q-4 9 0 12 q4 -3 0 -12z" fill="url(#${p}tear)"><animateTransform attributeName="transform" type="translate" values="0 0;0 26;0 26" keyTimes="0;.85;1" dur="2.6s" begin=".7s" repeatCount="indefinite"/><animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.15;.8;1" dur="2.6s" begin=".7s" repeatCount="indefinite"/></path>
      <path d="M${lx - 15} ${eyeY + 13} q15 6 30 0" stroke="#bfe3ff" stroke-width="2" fill="none" opacity=".6"/>
      <path d="M${rx - 15} ${eyeY + 13} q15 6 30 0" stroke="#bfe3ff" stroke-width="2" fill="none" opacity=".6"/>
    </g>` : '';
  const sweat = ex.sweat ? `<path d="M164 ${cy - 40} q-6 11 0 15 q6 -4 0 -15z" fill="url(#${p}tear)" opacity=".9"><animateTransform attributeName="transform" type="translate" values="0 0;0 8;0 0" dur="1.6s" repeatCount="indefinite"/></path>` : '';
  const anger = s.emotion === 'anger' ? `<path d="${headPath}" fill="#ff3b30" opacity="${0.08 * k}"/>` : '';
  const hearts = s.emotion === 'love' ? `<g fill="#ff6b8b" opacity=".9"><path d="M30 46 c-4 -6 -12 -1 -7 5 l7 7 l7 -7 c5 -6 -3 -11 -7 -5z"><animateTransform attributeName="transform" type="translate" values="0 6;0 -6;0 6" dur="2.4s" repeatCount="indefinite"/></path><path d="M168 40 c-3 -4 -9 -1 -5 4 l5 5 l5 -5 c4 -5 -2 -8 -5 -4z"><animateTransform attributeName="transform" type="translate" values="0 -4;0 6;0 -4" dur="2s" repeatCount="indefinite"/></path></g>` : '';

  const onesie = body ? `
    <path d="M78 186 L78 206 Q100 216 122 206 L122 186 Z" fill="${sk.mid}"/>
    <path d="M78 196 Q100 210 122 196" stroke="${sk.lo}" stroke-width="6" fill="none" opacity=".35" filter="url(#${p}soft)"/>
    <path d="M38 250 C38 214 66 198 100 198 C134 198 162 214 162 250 Z" fill="url(#${p}cloth)"/>
    <path d="M78 202 Q100 222 122 202" stroke="#fff" stroke-width="5" fill="none" opacity=".85" stroke-linecap="round"/>
    <circle cx="100" cy="232" r="3" fill="#fff" opacity=".7"/>` : '';

  return `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Baby face feeling ${s.emotion}" style="width:100%;height:100%;display:block;overflow:visible">
  <defs>
    <radialGradient id="${p}skin" cx="45%" cy="38%" r="70%"><stop offset="0" stop-color="${sk.hi}"/><stop offset=".62" stop-color="${sk.mid}"/><stop offset="1" stop-color="${sk.lo}"/></radialGradient>
    <radialGradient id="${p}ear" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="${sk.lo}"/><stop offset="1" stop-color="${sk.mid}"/></radialGradient>
    <radialGradient id="${p}blush" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${sk.blush}" stop-opacity=".75"/><stop offset="1" stop-color="${sk.blush}" stop-opacity="0"/></radialGradient>
    <radialGradient id="${p}scl" cx="50%" cy="40%" r="65%"><stop offset="0" stop-color="#ffffff"/><stop offset=".8" stop-color="#f4ece8"/><stop offset="1" stop-color="#dccbc4"/></radialGradient>
    <radialGradient id="${p}iris" cx="50%" cy="55%" r="55%"><stop offset="0" stop-color="${ir.a}"/><stop offset=".55" stop-color="${mix(ir.a, ir.b)}"/><stop offset="1" stop-color="${ir.b}"/></radialGradient>
    <radialGradient id="${p}shine" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <linearGradient id="${p}tear" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8f6ff"/><stop offset="1" stop-color="#7cc4ff"/></linearGradient>
    <linearGradient id="${p}hair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hr.a}"/><stop offset="1" stop-color="${hr.b}"/></linearGradient>
    <linearGradient id="${p}cloth" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9aef5"/><stop offset="1" stop-color="#8a7be0"/></linearGradient>
    <filter id="${p}soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter>
    <filter id="${p}grain"><feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .07 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
  </defs>
  ${onesie}
  <g class="bf-head" transform="rotate(${head} 100 ${cy})">
    <g class="bf-breathe">
      <ellipse cx="100" cy="${cy + headRy - 6}" rx="${headRx * 0.62}" ry="12" fill="#000" opacity=".18" filter="url(#${p}soft)"/>
      <ellipse cx="${100 - headRx + 2}" cy="${eyeY + 8}" rx="12" ry="18" fill="url(#${p}ear)"/>
      <ellipse cx="${100 + headRx - 2}" cy="${eyeY + 8}" rx="12" ry="18" fill="url(#${p}ear)"/>
      <ellipse cx="${100 - headRx + 3}" cy="${eyeY + 8}" rx="6" ry="10" fill="${sk.lo}" opacity=".45"/>
      <ellipse cx="${100 + headRx - 3}" cy="${eyeY + 8}" rx="6" ry="10" fill="${sk.lo}" opacity=".45"/>
      <path d="${headPath}" fill="url(#${p}skin)"/>
      <path d="${headPath}" fill="#fff" filter="url(#${p}grain)"/>
      <ellipse cx="${lx}" cy="${eyeY + 1}" rx="${25 * eyeR}" ry="${20 * eyeR}" fill="${sk.lo}" opacity=".2" filter="url(#${p}soft)"/>
      <ellipse cx="${rx}" cy="${eyeY + 1}" rx="${25 * eyeR}" ry="${20 * eyeR}" fill="${sk.lo}" opacity=".2" filter="url(#${p}soft)"/>
      <path d="M${lx - 17 * eyeR} ${eyeY - 13 * eyeR} Q${lx} ${eyeY - 25 * eyeR} ${lx + 17 * eyeR} ${eyeY - 12 * eyeR}" stroke="${sk.lo}" stroke-width="1.5" fill="none" opacity=".45"/>
      <path d="M${rx - 17 * eyeR} ${eyeY - 12 * eyeR} Q${rx} ${eyeY - 25 * eyeR} ${rx + 17 * eyeR} ${eyeY - 13 * eyeR}" stroke="${sk.lo}" stroke-width="1.5" fill="none" opacity=".45"/>
      ${anger}
      <ellipse cx="86" cy="${cy - headRy * 0.55}" rx="34" ry="18" fill="url(#${p}shine)"/>
      ${hair}
      <ellipse cx="${lx - 14}" cy="${eyeY + 30}" rx="20" ry="13" fill="url(#${p}blush)" opacity="${blush}"/>
      <ellipse cx="${rx + 14}" cy="${eyeY + 30}" rx="20" ry="13" fill="url(#${p}blush)" opacity="${blush}"/>
      ${brow(lx, 1)}${brow(rx, -1)}
      ${eye(lx, 1)}${eye(rx, -1)}
      <g>
        <ellipse cx="100" cy="${eyeY + 30}" rx="9" ry="6.5" fill="${sk.mid}"/>
        <ellipse cx="100" cy="${eyeY + 27}" rx="5" ry="3" fill="#fff" opacity=".28"/>
        <ellipse cx="95.5" cy="${eyeY + 33}" rx="2.3" ry="1.5" fill="${sk.lo}"/>
        <ellipse cx="104.5" cy="${eyeY + 33}" rx="2.3" ry="1.5" fill="${sk.lo}"/>
      </g>
      <path d="M100 ${eyeY + 38} l0 ${my - eyeY - 43}" stroke="${sk.lo}" stroke-width="3" opacity=".18" stroke-linecap="round"/>
      <g class="bf-mouth">${mouths[ex.mouth]}</g>
      <ellipse class="bf-talk" cx="100" cy="${my + 2}" rx="7" ry="4" fill="#6e2530" stroke="${L}" stroke-width="2.4" style="display:none"/>
      ${tears}${sweat}
    </g>
  </g>
  ${hearts}
</svg>`;
}

function hairFor(st, hr, p) {
  const curl = `<path d="M100 40 c-9 -12 8 -22 13 -9 c3 9 -9 13 -9 3" stroke="url(#${p}hair)" stroke-width="3.4" fill="none" stroke-linecap="round"/>`;
  const wisps = n => Array.from({ length: n }, (_, i) => {
    const x = 72 + (i * 56) / Math.max(1, n - 1);
    const lean = (x - 100) * 0.25;
    return `<path d="M${x} ${44 + Math.abs(x - 100) * 0.35} q${lean} -9 ${lean * 1.6 + 2} -14" stroke="url(#${p}hair)" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".75"/>`;
  }).join('');
  if (st === 0) return curl + wisps(4);
  if (st === 1) return `<path d="M44 76 C56 46 82 34 100 34 C120 34 146 46 156 76 C140 58 122 52 100 52 C80 52 60 58 44 76 Z" fill="url(#${p}hair)" opacity=".38"/>` + curl + wisps(7);
  const full = st >= 3;
  const side = st >= 4 ? `<path d="M24 112 C20 92 24 80 30 74 L34 108 Z" fill="url(#${p}hair)"/><path d="M176 112 C180 92 176 80 170 74 L166 108 Z" fill="url(#${p}hair)"/>` : '';
  return `${side}<path d="M24 96 C22 46 66 24 100 26 C136 24 180 46 176 96 C166 74 150 62 136 66 C128 54 112 58 106 66 C98 54 80 56 72 66 C58 60 34 70 24 96 Z" fill="url(#${p}hair)" opacity="${full ? 1 : 0.7}"/>
    <path d="M60 50 q20 -14 46 -12 M118 40 q22 2 36 16" stroke="#fff" stroke-width="2" fill="none" opacity=".12" stroke-linecap="round"/>` + (full ? '' : curl);
}

function mix(a, b) {
  const h = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16));
  const [r1, g1, b1] = h(a), [r2, g2, b2] = h(b);
  return '#' + [r1 + r2, g1 + g2, b1 + b2].map(v => Math.round(v / 2).toString(16).padStart(2, '0')).join('');
}
