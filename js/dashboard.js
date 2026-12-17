// Brain dashboard: renders the baby's mind from Brain state.
import { EMOTIONS, EMOTION_META } from './emotions.js';
import { STAGES, REGIONS, MATURITY_DAYS, XP_TARGET } from './brain.js';
import { CHEMICALS, CHEM_KEYS } from './chemistry.js';
import { MUSCLES, MUSCLE_KEYS } from './muscles.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const C = { text: '#efefef', muted: '#9c9c9c', grid: '#2e3039', surface: '#191919', pos: '#d28e05', neg: '#338ced', neutral: '#6b6b6b' };

function fit(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  // Remember the CSS height once: setting canvas.height below rewrites the attribute.
  if (!canvas.dataset.h) canvas.dataset.h = canvas.getAttribute('height');
  const h = canvas.dataset.h | 0;
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr; canvas.height = h * dpr; canvas.style.height = h + 'px';
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function when(t) {
  const d = new Date(t);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function thoughtItems(thoughts, n) {
  return thoughts.slice(-n).reverse().map(t => `<li class="${t.kind}"><time>${when(t.t)}</time>${esc(t.text)}</li>`).join('') || '<li class="empty">No thoughts yet — say hello!</li>';
}

// ---------- Neural network (force-directed, animated) ----------
export class NeuralNet {
  constructor(canvas, tip) {
    this.canvas = canvas; this.tip = tip;
    this.nodes = new Map(); this.links = []; this.pulses = new Map(); this.hover = null; this.running = false;
    canvas.addEventListener('mousemove', e => this.onMove(e));
    canvas.addEventListener('mouseleave', () => { this.hover = null; this.tip.style.display = 'none'; });
  }

  setData({ nodes, links }) {
    const { w, h } = fit(this.canvas);
    const maxC = Math.max(1, ...nodes.map(n => n.c));
    const next = new Map();
    for (const n of nodes) {
      const old = this.nodes.get(n.id);
      next.set(n.id, {
        ...n,
        r: 4 + Math.sqrt(n.c / maxC) * 12,
        x: old ? old.x : w / 2 + (Math.random() - 0.5) * w * 0.6,
        y: old ? old.y : h / 2 + (Math.random() - 0.5) * h * 0.6,
        vx: old ? old.vx : 0, vy: old ? old.vy : 0,
      });
    }
    this.nodes = next;
    const maxW = Math.max(1, ...links.map(l => l.w));
    this.links = links.map(l => ({ ...l, s: l.w / maxW }));
    this.heat = 1;
  }

  pulse(words) { for (const w of words) this.pulses.set(w, 1); this.heat = Math.max(this.heat, 0.3); }

  start() { if (this.running) return; this.running = true; const loop = () => { if (!this.running) return; this.step(); this.draw(); requestAnimationFrame(loop); }; loop(); }
  stop() { this.running = false; }

  step() {
    const { w, h } = fit(this.canvas);
    const ns = [...this.nodes.values()];
    if (this.heat < 0.02 && !this.pulses.size) return;
    const k = this.heat;
    for (let i = 0; i < ns.length; i++) {
      const a = ns[i];
      for (let j = i + 1; j < ns.length; j++) {
        const b = ns[j];
        let dx = a.x - b.x, dy = a.y - b.y;
        const d2 = dx * dx + dy * dy + 0.01;
        const f = 380 / d2;
        dx *= f; dy *= f;
        a.vx += dx * k; a.vy += dy * k; b.vx -= dx * k; b.vy -= dy * k;
      }
      a.vx += (w / 2 - a.x) * 0.012 * k; a.vy += (h / 2 - a.y) * 0.018 * k;
    }
    for (const l of this.links) {
      const a = this.nodes.get(l.a), b = this.nodes.get(l.b);
      if (!a || !b) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - (90 - l.s * 40)) * 0.004 * (0.4 + l.s) * k;
      a.vx += dx / d * f * d * 0.1; a.vy += dy / d * f * d * 0.1;
      b.vx -= dx / d * f * d * 0.1; b.vy -= dy / d * f * d * 0.1;
    }
    for (const n of ns) {
      n.vx *= 0.82; n.vy *= 0.82;
      n.x = Math.max(n.r + 4, Math.min(w - n.r - 4, n.x + n.vx));
      n.y = Math.max(n.r + 14, Math.min(h - n.r - 4, n.y + n.vy));
    }
    this.heat *= 0.985;
  }

  draw() {
    const { ctx, w, h } = fit(this.canvas);
    ctx.clearRect(0, 0, w, h);
    if (!this.nodes.size) {
      ctx.fillStyle = C.muted; ctx.font = '13px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('No neurons yet. Every word you say grows one.', w / 2, h / 2);
      return;
    }
    for (const [word, v] of this.pulses) { const nv = v - 0.012; if (nv <= 0) this.pulses.delete(word); else this.pulses.set(word, nv); }
    for (const l of this.links) {
      const a = this.nodes.get(l.a), b = this.nodes.get(l.b);
      if (!a || !b) continue;
      const lit = this.pulses.has(l.a) || this.pulses.has(l.b) || this.hover === a || this.hover === b;
      ctx.strokeStyle = lit ? 'rgba(239,239,239,.6)' : `rgba(152,135,239,${0.08 + l.s * 0.35})`;
      ctx.lineWidth = lit ? 1.6 : 0.6 + l.s * 1.6;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.textAlign = 'center'; ctx.font = '11px system-ui';
    for (const n of this.nodes.values()) {
      const col = n.e ? EMOTION_META[n.e].color : C.neutral;
      const p = this.pulses.get(n.id) || 0;
      if (p) { ctx.fillStyle = col + '55'; ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 10 * p + 4, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = col; ctx.strokeStyle = C.surface; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (n.r > 8 || p || this.hover === n) { ctx.fillStyle = C.text; ctx.fillText(n.id, n.x, n.y - n.r - 4); }
    }
  }

  onMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    let best = null, bd = 400;
    for (const n of this.nodes.values()) { const d = (n.x - x) ** 2 + (n.y - y) ** 2; if (d < Math.max(bd, (n.r + 6) ** 2) && d < bd) { bd = d; best = n; } }
    this.hover = best;
    if (best) {
      const links = this.links.filter(l => l.a === best.id || l.b === best.id).sort((a, b) => b.w - a.w).slice(0, 4).map(l => (l.a === best.id ? l.b : l.a));
      this.tip.innerHTML = `<b>${esc(best.id)}</b> · heard ${Math.round(best.c)}×<br>${best.e ? `${EMOTION_META[best.e].emoji} feels like ${EMOTION_META[best.e].label.toLowerCase()}` : 'no feeling attached'}${links.length ? `<br><span style="color:${C.muted}">wired to: ${links.map(esc).join(', ')}</span>` : ''}`;
      this.tip.style.display = 'block'; this.tip.style.left = e.clientX + 14 + 'px'; this.tip.style.top = e.clientY + 10 + 'px';
    } else this.tip.style.display = 'none';
  }
}

// ---------- Panels ----------
export function renderStats(brain) {
  const s = brain.stats();
  const items = [
    [`Day ${Math.floor(s.ageDays) + 1}`, `of ${MATURITY_DAYS} · age`],
    [`${s.stage.icon} ${s.stage.name}`, 'stage'],
    [`${Math.round(s.dev * 100)}%`, 'brain development'],
    [s.neurons.toLocaleString(), 'neurons (words)'],
    [s.synapses.toLocaleString(), 'synapses'],
    [s.memories.toLocaleString(), 'memories'],
    [s.messages.toLocaleString(), 'conversations'],
    [`${s.sleeps}`, `sleeps · ${s.pruned.toLocaleString()} pruned`],
  ];
  $('stats').innerHTML = items.map(([v, l]) => `<div class="stat"><div class="v">${esc(v)}</div><div class="l">${esc(l)}</div></div>`).join('');
}

export function renderRegions(brain) {
  $('regions').innerHTML = Object.entries(REGIONS).map(([k, r]) => {
    const reg = brain.state.regions[k];
    const act = brain.regionActivity(k);
    return `<div class="region"><div class="top"><span>${r.label} <span class="muted">· ${r.role}</span></span><span>${Math.round(reg.dev * 100)}%</span></div>
      <div class="bars"><div class="bar dev" title="Development"><div style="width:${reg.dev * 100}%"></div></div>
      <div class="bar act" title="Activity right now"><div style="width:${act * 100}%"></div></div></div></div>`;
  }).join('') + '<div class="legend"><span><i style="background:#9887ef"></i>Development</span><span><i style="background:#d28e05"></i>Activity now</span></div>';
}

export function renderJourney(brain) {
  const cur = brain.stage().id;
  const s = brain.stats();
  $('journey').innerHTML = `<ul class="journey">${STAGES.map(st => `<li class="${st.id < cur ? 'done' : st.id === cur ? 'current' : ''}"><span class="ic">${st.icon}</span><div><b>${st.name}</b> <span class="muted">· ${Math.round(st.from * 100)}%</span><div class="muted">${st.desc}</div></div></li>`).join('')}</ul>
  <p class="muted small">Growth = 60% time (90 days) + 40% experience (${Math.round(s.xp)} / ${XP_TARGET} XP). Talk often so the brain is full when time is up.</p>`;
}

export function renderRadar(brain) {
  const canvas = $('radarCanvas');
  const { ctx, w, h } = fit(canvas);
  const prof = brain.emotionProfile(30);
  const cx = w / 2, cy = h / 2 + 4, R = Math.min(w, h) / 2 - 58;
  ctx.clearRect(0, 0, w, h);
  const N = EMOTIONS.length;
  const pt = (i, r) => [cx + Math.sin((i / N) * Math.PI * 2) * r, cy - Math.cos((i / N) * Math.PI * 2) * r];
  ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
  for (const f of [0.25, 0.5, 0.75, 1]) { ctx.beginPath(); for (let i = 0; i <= N; i++) { const [x, y] = pt(i % N, R * f); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke(); }
  ctx.font = '11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  EMOTIONS.forEach((e, i) => {
    const [x, y] = pt(i, R); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke();
    const [lx, ly] = pt(i, R + 26); ctx.fillStyle = C.text; ctx.fillText(`${EMOTION_META[e].emoji} ${EMOTION_META[e].label}`, lx, ly);
  });
  const any = Object.values(prof).some(v => v > 0);
  if (any) {
    ctx.beginPath();
    EMOTIONS.forEach((e, i) => { const [x, y] = pt(i, R * Math.max(0.03, prof[e])); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.closePath(); ctx.fillStyle = 'rgba(152,135,239,.25)'; ctx.fill(); ctx.strokeStyle = '#9887ef'; ctx.lineWidth = 2; ctx.stroke();
    EMOTIONS.forEach((e, i) => { const [x, y] = pt(i, R * Math.max(0.03, prof[e])); ctx.fillStyle = EMOTION_META[e].color; ctx.strokeStyle = C.surface; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); });
  } else { ctx.fillStyle = C.muted; ctx.fillText('Your feelings will appear here', cx, cy); }
  $('radarTable').innerHTML = '<tr><th>Emotion</th><th>Relative strength</th></tr>' + EMOTIONS.map(e => `<tr><td>${EMOTION_META[e].emoji} ${EMOTION_META[e].label}</td><td>${Math.round(prof[e] * 100)}%</td></tr>`).join('');
}

export function renderMood(brain) {
  const canvas = $('moodCanvas');
  const { ctx, w, h } = fit(canvas);
  const days = brain.moodByDay(30);
  const pad = { l: 34, r: 8, t: 12, b: 24 };
  const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
  const mid = pad.t + ph / 2;
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = C.grid; ctx.fillStyle = C.muted; ctx.font = '11px system-ui'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  [[1, 'good'], [0, '0'], [-1, 'low']].forEach(([v, l]) => { const y = mid - v * ph / 2; ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke(); ctx.fillText(l, pad.l - 6, y); });
  const bw = pw / days.length;
  this_bars.length = 0;
  days.forEach((d, i) => {
    const x = pad.l + i * bw;
    if (d.v != null) {
      const v = Math.max(-1, Math.min(1, d.v * 1.6));
      const y = v >= 0 ? mid - v * ph / 2 : mid;
      const bh = Math.max(2, Math.abs(v) * ph / 2);
      ctx.fillStyle = v >= 0 ? C.pos : C.neg;
      roundBar(ctx, x + 1, y, Math.max(2, bw - 2), bh, v >= 0);
    }
    this_bars.push({ x, w: bw, d });
  });
  ctx.fillStyle = C.muted; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  [0, 14, 29].forEach(i => ctx.fillText(days[i].day.slice(5), pad.l + i * bw + bw / 2, h - pad.b + 6));
  $('moodTable').innerHTML = '<tr><th>Day</th><th>Messages</th><th>Mood</th><th>Main feeling</th></tr>' + days.filter(d => d.msgs).reverse().map(d => `<tr><td>${d.day}</td><td>${d.msgs}</td><td>${d.v.toFixed(2)}</td><td>${d.dom ? EMOTION_META[d.dom].emoji + ' ' + EMOTION_META[d.dom].label : '—'}</td></tr>`).join('');
}
const this_bars = [];
function roundBar(ctx, x, y, w, h, up) {
  const r = Math.min(4, w / 2, h);
  ctx.beginPath();
  if (up) { ctx.moveTo(x, y + h); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h); }
  else { ctx.moveTo(x, y); ctx.lineTo(x, y + h - r); ctx.quadraticCurveTo(x, y + h, x + r, y + h); ctx.lineTo(x + w - r, y + h); ctx.quadraticCurveTo(x + w, y + h, x + w, y + h - r); ctx.lineTo(x + w, y); }
  ctx.closePath(); ctx.fill();
}
export function bindMoodHover() {
  const canvas = $('moodCanvas'), tip = $('moodTip');
  canvas.addEventListener('mousemove', e => {
    const x = e.clientX - canvas.getBoundingClientRect().left;
    const b = this_bars.find(b => x >= b.x && x < b.x + b.w);
    if (!b) { tip.style.display = 'none'; return; }
    const d = b.d;
    tip.innerHTML = `<b>${d.day}</b><br>${d.msgs ? `${d.msgs} messages · mood ${d.v.toFixed(2)}${d.dom ? `<br>${EMOTION_META[d.dom].emoji} mostly ${EMOTION_META[d.dom].label.toLowerCase()}` : ''}` : 'no conversation'}`;
    tip.style.display = 'block'; tip.style.left = e.clientX + 14 + 'px'; tip.style.top = e.clientY + 10 + 'px';
  });
  canvas.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
}

export function renderFacts(brain) {
  const f = brain.state.facts;
  const rows = [];
  if (f.userName) rows.push(['Name', f.userName]);
  if (f.age) rows.push(['Age', f.age]);
  if (f.likes.length) rows.push(['Likes', f.likes.slice(-8).join(', ')]);
  if (f.dislikes.length) rows.push(['Dislikes', f.dislikes.slice(-6).join(', ')]);
  for (const [r, n] of Object.entries(f.people)) rows.push([cap(r), n]);
  if (f.places.length) rows.push(['Places', f.places.join(', ')]);
  if (f.work) rows.push(['Work / study', f.work]);
  for (const [k, v] of Object.entries(f.favorites)) rows.push([`Favorite ${k}`, v]);
  $('facts').innerHTML = rows.length ? `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`
    : '<p class="empty">Tell me about you: "My name is…", "I love…", "My mom is called…", "I live in…".</p>';
}

export function renderInsights(brain) {
  const ins = brain.insights();
  const locked = brain.stage().id < 3;
  $('insights').innerHTML = ins.length ? ins.map(i => `<li>${esc(i.text)}</li>`).join('') + (locked ? '<li class="muted">Deeper reasoning unlocks at the Child stage.</li>' : '')
    : '<li class="empty">Not enough conversations yet to see patterns.</li>';
  const tr = brain.triggers(14);
  $('triggers').innerHTML = tr.length ? tr.map(t => `<span class="tag" title="${Math.round(t.strength * 100)}% ${t.emotion}"><i style="background:${EMOTION_META[t.emotion].color}"></i>${esc(t.word)} ${EMOTION_META[t.emotion].emoji}</span>`).join('')
    : '<span class="empty">Words that carry feelings for you will show up here.</span>';
}

export function renderStyle(brain) {
  const st = brain.state.style;
  const phrases = brain.topPhrases(8);
  $('style').innerHTML = st.msgs < 1 ? '<p class="empty">Talk to me and I will learn your style.</p>' : `<dl class="kv">
    <dt>Words / message</dt><dd>${st.avgLen.toFixed(1)}</dd>
    <dt>Uses emoji</dt><dd>${Math.round(st.emojiRate * 100)}% of messages</dd>
    <dt>Asks questions</dt><dd>${Math.round(st.questionRate * 100)}%</dd>
    <dt>Exclamations</dt><dd>${Math.round(st.exclaimRate * 100)}%</dd>
    ${phrases.length ? `<dt>Your phrases</dt><dd>${phrases.map(p => `"${esc(p.p)}"`).join(', ')}</dd>` : ''}
  </dl>`;
  const canvas = $('hoursCanvas');
  const { ctx, w, h } = fit(canvas);
  ctx.clearRect(0, 0, w, h);
  const max = Math.max(1, ...st.hours);
  const bw = w / 24;
  st.hours.forEach((v, i) => {
    const bh = (v / max) * (h - 18);
    ctx.fillStyle = v ? '#338ced' : C.grid;
    roundBar(ctx, i * bw + 1, h - 14 - Math.max(2, bh), bw - 2, Math.max(2, bh), true);
  });
  ctx.fillStyle = C.muted; ctx.font = '10px system-ui'; ctx.textAlign = 'center';
  [0, 6, 12, 18, 23].forEach(i => ctx.fillText(`${i}h`, i * bw + bw / 2, h - 2));
}

export function renderMemories(brain) {
  const mems = brain.state.episodic.slice().sort((a, b) => b.imp - a.imp).slice(0, 5);
  const dreams = brain.state.dreams.slice(-3).reverse();
  $('memories').innerHTML = (mems.length ? mems.map(m => `<div class="memory"><span class="when">${when(m.t)} · ${EMOTION_META[m.e].emoji} ${EMOTION_META[m.e].label}${m.r ? ` · recalled ${m.r}×` : ''}</span><br>"${esc(m.text)}"</div>`).join('')
    : '<p class="empty">Emotional moments and facts become long-term memories.</p>') +
    `<h4>Dreams</h4>` + (dreams.length ? dreams.map(d => `<div class="memory"><span class="when">${when(d.t)}</span><br>${esc(d.text)}</div>`).join('') : '<p class="empty">Dreams appear after the baby sleeps.</p>');
}

export function renderLegend() {
  $('emoLegend').innerHTML = EMOTIONS.map(e => `<span><i style="background:${EMOTION_META[e].color}"></i>${EMOTION_META[e].label}</span>`).join('') + `<span><i style="background:${C.neutral}"></i>No feeling yet</span>`;
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }


// ---------- Neurochemistry ----------
let chemDrawn = 0;
export function renderChem(brain) {
  const l = brain.chem.levels;
  const bars = $('chemBars');
  if (!bars.children.length) {
    bars.innerHTML = CHEM_KEYS.map(k => `<div class="chem-row"><div class="top"><span><b>${CHEMICALS[k].label}</b> <span class="role">· ${CHEMICALS[k].role}</span></span><span data-v="${k}"></span></div>
      <div class="bar"><div data-b="${k}" style="background:${CHEMICALS[k].color};width:0"></div><span class="base" style="left:${CHEMICALS[k].base * 100}%" title="baseline"></span></div></div>`).join('');
    $('chemLegend').innerHTML = CHEM_KEYS.map(k => `<span><i style="background:${CHEMICALS[k].color}"></i>${CHEMICALS[k].label}</span>`).join('') + '<span class="muted">| marks = resting baseline</span>';
  }
  for (const k of CHEM_KEYS) {
    bars.querySelector(`[data-b="${k}"]`).style.width = `${l[k] * 100}%`;
    bars.querySelector(`[data-v="${k}"]`).textContent = `${Math.round(l[k] * 100)}%`;
  }
  const now = performance.now();
  if (now - chemDrawn < 1000) return;
  chemDrawn = now;
  const canvas = $('chemCanvas');
  const { ctx, w, h } = fit(canvas);
  const pad = { l: 30, r: 92, t: 8, b: 20 };
  const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
  const t1 = Date.now(), t0 = t1 - 2 * 3600 * 1000;
  const hist = brain.chem.state.history.filter(p => p.t >= t0).concat([{ t: t1, ...l }]);
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = C.grid; ctx.fillStyle = C.muted; ctx.font = '10px system-ui'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  [0, 0.5, 1].forEach(v => { const y = pad.t + ph * (1 - v); ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + pw, y); ctx.stroke(); ctx.fillText(`${v * 100}%`, pad.l - 4, y); });
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ['2h ago', '1h ago', 'now'].forEach((lab, i) => ctx.fillText(lab, pad.l + pw * i / 2, h - pad.b + 5));
  const X = t => pad.l + ((t - t0) / (t1 - t0)) * pw, Y = v => pad.t + ph * (1 - v);
  const ends = [];
  for (const k of CHEM_KEYS) {
    ctx.strokeStyle = CHEMICALS[k].color; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    ctx.beginPath();
    hist.forEach((p, i) => (i ? ctx.lineTo(X(p.t), Y(p[k])) : ctx.moveTo(X(p.t), Y(p[k]))));
    ctx.stroke();
    ends.push({ k, y: Y(l[k]) });
  }
  // Direct labels at line ends, nudged apart so they don't collide.
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 12) ends[i].y = ends[i - 1].y + 12;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = '11px system-ui';
  for (const e of ends) { ctx.fillStyle = C.text; ctx.fillText(CHEMICALS[e.k].label, pad.l + pw + 8, Math.min(h - pad.b, Math.max(pad.t + 4, e.y))); }
}

// ---------- Facial muscles ----------
export function renderMuscles(act) {
  const el = $('muscleBars');
  if (!act) {
    if (!el.dataset.empty) { el.dataset.empty = '1'; el.innerHTML = '<p class="empty">The 19 virtual muscles drive the real face. Add a baby photo in Settings → Appearance to see them working.</p>'; }
    return;
  }
  if (el.dataset.empty || !el.children.length) {
    delete el.dataset.empty;
    el.innerHTML = MUSCLE_KEYS.map(k => `<div class="muscle-row" title="${MUSCLES[k].role}"><span>${MUSCLES[k].label} <span class="muted">· ${MUSCLES[k].role}</span></span><div class="bar"><div data-m="${k}" style="width:0"></div></div></div>`).join('');
  }
  for (const k of MUSCLE_KEYS) el.querySelector(`[data-m="${k}"]`).style.width = `${Math.min(1, act[k]) * 100}%`;
}

// ---------- Senses ----------
export function renderSenses(on, s) {
  const el = $('senses');
  if (!on) { el.innerHTML = '<p class="empty">Eyes closed. Press "Let baby see you" on the Talk tab to turn on the camera. Everything is processed on this device.</p>'; return; }
  if (!s) { el.innerHTML = '<p class="empty">Opening eyes…</p>'; return; }
  const pct = v => `${Math.round(v * 100)}%`;
  el.innerHTML = `<dl class="kv">
    <dt>You</dt><dd>${s.present ? 'in view 👀' : 'not in view'}</dd>
    <dt>Your face</dt><dd>${s.present ? `smile ${pct(s.expr.smile)} · frown ${pct(s.expr.frown)} · surprise ${pct(s.expr.surprise)} · sad ${pct(s.expr.sad)}` : '—'}</dd>
    <dt>Still face</dt><dd>${s.stillFace ? '<b style="color:#eb6263">yes — you stopped reacting</b>' : 'no'}</dd>
    <dt>Peek-a-boos</dt><dd>${s.peekaboos}</dd>
  </dl>`;
}

export function renderSeen(words) {
  $('seenWords').innerHTML = words.length
    ? words.map(w => `<div class="seen-word"><img src="${w.thumb}" alt="${esc(w.w)}" /><div><b>${esc(w.w)}</b> <span class="muted">×${w.n}</span></div><button data-forget="${esc(w.w)}" title="Forget ${esc(w.w)}">✕</button></div>`).join('')
    : '<p class="empty">No words for things yet. Show it something and tell it what it is.</p>';
}
