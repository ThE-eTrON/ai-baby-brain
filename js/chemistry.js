// Virtual neurochemistry: simplified neurotransmitter / hormone levels that rise with
// experiences and decay back to a baseline, like real brain chemistry. They drive the
// baby's feelings, its face muscles and how fast it learns. Pure module (no DOM).

export const CHEMICALS = {
  dopamine:      { label: 'Dopamine',      role: 'Reward, play, learning boost',  base: 0.35, halfLife: 25,  color: '#d28e05' },
  oxytocin:      { label: 'Oxytocin',      role: 'Bonding, love, trust',          base: 0.30, halfLife: 90,  color: '#e24d8b' },
  cortisol:      { label: 'Cortisol',      role: 'Stress, distress',              base: 0.20, halfLife: 150, color: '#eb6263' },
  serotonin:     { label: 'Serotonin',     role: 'Contentment, steady mood',      base: 0.50, halfLife: 900, color: '#00a888' },
  noradrenaline: { label: 'Noradrenaline', role: 'Alertness, surprise, attention', base: 0.30, halfLife: 15, color: '#9887ef' },
};
export const CHEM_KEYS = Object.keys(CHEMICALS);

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export function newChemState() {
  return { levels: Object.fromEntries(CHEM_KEYS.map(k => [k, CHEMICALS[k].base])), history: [], lastSample: 0 };
}

export class Chemistry {
  constructor(state = null) {
    this.state = state && state.levels ? state : newChemState();
    for (const k of CHEM_KEYS) if (typeof this.state.levels[k] !== 'number') this.state.levels[k] = CHEMICALS[k].base;
    this.state.history ||= [];
  }

  get levels() { return this.state.levels; }

  /** Release (positive) or deplete (negative) chemicals, e.g. release({dopamine: 0.3}). */
  release(deltas) {
    for (const [k, d] of Object.entries(deltas)) {
      if (!(k in this.state.levels)) continue;
      // Saturating response: harder to push a level that is already high.
      const cur = this.state.levels[k];
      const eff = d > 0 ? d * (1 - cur * 0.6) : d;
      this.state.levels[k] = clamp(cur + eff);
    }
  }

  /** Exponential decay toward baseline. dt in seconds (real time). */
  tick(dt, now = Date.now()) {
    for (const k of CHEM_KEYS) {
      const { base, halfLife } = CHEMICALS[k];
      const f = Math.pow(0.5, dt / halfLife);
      this.state.levels[k] = base + (this.state.levels[k] - base) * f;
    }
    // Serotonin tracks how good things have felt lately (slow mood).
    const l = this.state.levels;
    l.serotonin = clamp(l.serotonin + (0.5 + (l.oxytocin - 0.3) * 0.4 - (l.cortisol - 0.2) * 0.5 - l.serotonin) * Math.min(1, dt / 600));
    if (now - this.state.lastSample > 15000) {
      this.state.lastSample = now;
      this.state.history.push({ t: now, ...Object.fromEntries(CHEM_KEYS.map(k => [k, +l[k].toFixed(3)])) });
      if (this.state.history.length > 480) this.state.history.splice(0, this.state.history.length - 480);
    }
  }

  /** How much the current chemistry boosts or impairs learning (Hebbian gain). */
  learningGain() {
    const l = this.state.levels;
    return clamp(0.6 + l.dopamine * 1.1 + (l.noradrenaline - 0.3) * 0.4 - Math.max(0, l.cortisol - 0.5) * 0.8, 0.3, 1.8);
  }

  /** Feeling that emerges from the chemistry: valence/arousal and the closest emotion. */
  affect() {
    const l = this.state.levels;
    const valence = clamp(1.1 * (l.dopamine - 0.35) + 0.8 * (l.oxytocin - 0.3) + 0.5 * (l.serotonin - 0.5) - 1.3 * (l.cortisol - 0.2), -1, 1);
    const arousal = clamp(0.2 + 0.9 * (l.noradrenaline - 0.3) + 0.5 * (l.dopamine - 0.35) + 0.6 * (l.cortisol - 0.2) + 0.15, 0, 1);
    const scores = {
      joy: (l.dopamine - 0.45) * 2.2,
      love: (l.oxytocin - 0.45) * 2.4,
      sadness: (l.cortisol - 0.4) * 2 - (l.noradrenaline - 0.4),
      fear: (l.cortisol - 0.45) * 1.6 + (l.noradrenaline - 0.45) * 1.6,
      surprise: (l.noradrenaline - 0.55) * 2.6,
      calm: 0.12 + (l.serotonin - 0.5) * 0.6,
    };
    let emotion = 'calm', best = -Infinity;
    for (const [e, s] of Object.entries(scores)) if (s > best) { best = s; emotion = e; }
    return { valence, arousal, emotion, intensity: clamp(emotion === 'calm' ? 0.3 : best + 0.35) };
  }
}
