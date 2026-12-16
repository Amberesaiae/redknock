// audio.js makes every sound in code with Web Audio: no sound files, so
// nothing to license (06-design-tokens-and-art.md 6.3). Sounds follow the
// events the rules already decided. The context starts on the first key or
// click, as browsers require.
//
// Every sound is layered (a body, an attack, a tail) and varied a little in
// pitch, level and timing each time, so no two knocks or footsteps are the
// same. Big sounds also feed a short cave echo. A compressor at the end
// keeps a pile-up of knocks from clipping, and a voice budget drops the
// small sounds (footsteps, sputter, debris) first when many play at once.
// Math.random here is for sound only: nothing the rules see.

/** At most this many sounds sound at once; small ones are dropped first. */
export const VOICE_BUDGET = 72;
/** Small sounds stop being made above this many voices. */
export const SMALL_BUDGET = 44;

/** x varied by up to ±p of itself. */
const vary = (x, p) => x * (1 + (Math.random() * 2 - 1) * p);
const between = (a, b) => a + Math.random() * (b - a);

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.7;
    this.muted = false;
    this.noiseBuf = null;
    this.fuseVoice = null;
    this.voices = 0; // sounding now, for the voice budget
    this.rumbleVoice = null; // the cave-in's building rumble
    this.rumbleLevel = 0;
    this.bursts = 0; // knocks started this tick (react), so a pile-up is thinned
  }

  /** Call from a user gesture. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    // Glue and a ceiling: knocks stacking up in a chain get louder, but
    // never clip.
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16;
    this.comp.knee.value = 10;
    this.comp.ratio.value = 8;
    this.comp.attack.value = 0.003;
    this.comp.release.value = 0.22;
    this.master.connect(this.comp).connect(ctx.destination);
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // A short, dark cave echo for the big sounds: decaying noise, made here.
    this.echo = ctx.createConvolver();
    const n = Math.floor(ctx.sampleRate * 1.1);
    const ir = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const o = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const k = i / n;
        lp += (Math.random() * 2 - 1 - lp) * 0.35; // darker than white
        o[i] = lp * (1 - k) ** 3 * (i < 200 ? i / 200 : 1);
      }
    }
    this.echo.buffer = ir;
    this.echoIn = ctx.createGain();
    this.echoIn.gain.value = 0.5;
    this.echoIn.connect(this.echo).connect(this.master);
    this.apply();
  }

  setVolume(v) {
    this.volume = v;
    this.apply();
  }
  setMuted(m) {
    this.muted = m;
    this.apply();
    if (m) this.rumble(0);
  }
  apply() {
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume * 0.6;
  }

  get ok() {
    return this.ctx && this.ctx.state === "running" && !this.muted;
  }

  /** Room for one more sound? Small ones give way first. */
  room(small) {
    return this.voices < (small ? SMALL_BUDGET : VOICE_BUDGET);
  }

  /** Counts a voice until its source ends. */
  hold(src) {
    this.voices++;
    src.onended = () => {
      this.voices--;
    };
  }

  /**
   * Filtered noise. send: how much goes to the cave echo (0 none).
   */
  noise(t, dur, { type = "bandpass", freq = 1200, q = 1, gain = 0.4, sweepTo = null, attack = 0, send = 0 } = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    if (attack > 0) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + attack);
    } else g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    if (send > 0) this.sendTo(g, send);
    this.hold(src);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  tone(t, dur, freq, { type = "sine", gain = 0.3, to = null, attack = 0.005, send = 0 } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    if (send > 0) this.sendTo(g, send);
    this.hold(o);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  sendTo(node, amount) {
    const s = this.ctx.createGain();
    s.gain.value = amount;
    node.connect(s).connect(this.echoIn);
  }

  /** Little grains of grit or splinter after a break: a tail that rattles. */
  debris(t, n, { from = 0.05, to = 0.5, lo = 900, hi = 3800, gain = 0.09 } = {}) {
    for (let i = 0; i < n; i++) {
      if (!this.room(true)) return;
      const at = between(from, to);
      // Later grains are quieter, like pebbles settling.
      const fade = 1 - (at - from) / Math.max(to - from, 1e-3) * 0.7;
      this.noise(t + at, between(0.015, 0.05), { freq: between(lo, hi), q: between(2, 6), gain: vary(gain, 0.4) * fade });
    }
  }

  /** A gnome's voice: a short pitched blip shaped like a word. */
  blip(pitch, mood = "calm") {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const base = vary(260 * pitch, 0.03);
    const shape = {
      laugh: [1.25, 1.0, 1.3, 1.05, 1.35],
      happy: [1.0, 1.3],
      smirk: [1.0, 0.92],
      scared: [1.5, 1.7],
      angry: [0.8, 0.7],
      sad: [1.0, 0.75],
      calm: [1.0],
    }[mood] ?? [1.0];
    shape.forEach((k, i) => this.tone(t + i * 0.075, 0.07, base * k, { type: "triangle", gain: 0.12, to: base * k * 1.05 }));
  }

  /**
   * A footfall. near: 1 for the player's own gnome, less for a rival
   * further off; boots add an iron tap. Every step differs a little.
   */
  step(weight = 1, near = 1, boots = false, pitch = 1) {
    if (!this.ok || !this.room(true) || near <= 0.02) return;
    const t = this.ctx.currentTime + Math.random() * 0.008;
    const w = weight * near;
    // Scuff of a boot on stone grit, then the heel's soft thump.
    this.noise(t, vary(0.05, 0.25), { type: "bandpass", freq: vary(820 / pitch, 0.22), q: vary(1.4, 0.3), gain: vary(0.13, 0.2) * w });
    this.tone(t, vary(0.06, 0.2), vary(150 / Math.sqrt(pitch), 0.12), { gain: vary(0.12, 0.2) * w, to: 85 });
    if (Math.random() < 0.45) this.noise(t + between(0.01, 0.04), 0.018, { freq: between(2600, 4200), q: 5, gain: 0.03 * w });
    if (boots) this.noise(t + 0.004, 0.025, { freq: vary(3600, 0.1), q: 7, gain: 0.07 * w });
  }

  /**
   * One tick of a lit fuse: a sputter of sparks, denser and louder as the
   * fuse runs down. level 0 (just lit) to 1 (about to go); near as step().
   */
  sputter(level, near = 1) {
    if (!this.ok || !this.room(true)) return;
    const t = this.ctx.currentTime;
    // Sparse and quiet until the fuse is nearly out (clarity: a lit fuse
    // under the mix, not a crackle over it; the warning tick carries the
    // last moments).
    const grains = Math.random() < 0.12 + level * 0.4 ? 1 : 0;
    for (let i = 0; i < grains; i++) {
      this.noise(t + between(0, 0.045), between(0.01, 0.024), { type: "bandpass", freq: between(2800, 7000), q: between(3, 8), gain: (0.012 + 0.03 * level) * near });
    }
    if (level > 0.6 && Math.random() < 0.15 * level) this.noise(t, 0.05, { type: "highpass", freq: vary(5000, 0.2), q: 0.7, gain: 0.012 * near });
  }

  /**
   * The cave-in's rumble: one long voice that builds with level (0 stops
   * it, 1 is the last seconds). Smooth, so it swells instead of stepping.
   */
  rumble(level) {
    if (!this.ctx) return;
    level = Math.max(0, Math.min(1, level));
    this.rumbleLevel = level;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (level <= 0 || !this.ok) {
      const r = this.rumbleVoice;
      if (r) {
        this.rumbleVoice = null;
        r.gain.gain.cancelScheduledValues(t);
        r.gain.gain.setTargetAtTime(0.0001, t, 0.12);
        r.src.stop(t + 0.8);
        r.osc.stop(t + 0.8);
      }
      return;
    }
    if (!this.rumbleVoice) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 110;
      lp.Q.value = 0.9;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = 41;
      const og = ctx.createGain();
      og.gain.value = 0.5;
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      src.connect(lp).connect(gain);
      osc.connect(og).connect(gain);
      gain.connect(this.master);
      src.start(t);
      osc.start(t);
      this.rumbleVoice = { src, osc, lp, gain };
    }
    const r = this.rumbleVoice;
    // Louder and a little brighter as the ceiling closes in, with a slow
    // unsteady swell so it never sits still.
    const wobble = 0.85 + 0.15 * Math.sin(t * 2.3) * Math.sin(t * 0.7);
    r.gain.gain.setTargetAtTime((0.06 + 0.34 * level * level) * wobble, t, 0.25);
    r.lp.frequency.setTargetAtTime(90 + 140 * level, t, 0.4);
    r.osc.frequency.setTargetAtTime(38 + 10 * level, t, 0.5);
  }

  play(kind, opts = {}) {
    if (!this.ok) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    switch (kind) {
      case "place": {
        // The charge set down: a papery thunk on stone, a scrape of grit,
        // then the fuse catching with a fizz.
        const p = vary(1, 0.06);
        this.tone(t, 0.09, 150 * p, { type: "triangle", gain: 0.2, to: 95 * p });
        this.noise(t, 0.06, { type: "lowpass", freq: vary(700, 0.15), gain: 0.22 });
        this.noise(t + 0.01, 0.05, { freq: vary(2200, 0.2), q: 2, gain: 0.1 });
        this.noise(t + 0.06, 0.03, { type: "highpass", freq: 4200, q: 0.7, gain: 0.12 }); // strike
        this.noise(t + 0.07, vary(0.3, 0.15), { freq: vary(3200, 0.15), q: 1.5, gain: 0.07, sweepTo: vary(5200, 0.1), attack: 0.02 });
        break;
      }
      case "burst": {
        // The knock: a deep thump, a crack on top, a dusty roll and debris
        // raining after; pitch, level and timing differ every time. A
        // pile-up in one tick is thinned so a chain swells, not clips.
        const n = this.bursts++;
        const k = n === 0 ? 1 : n === 1 ? 0.7 : 0.45;
        const t0 = t + (n ? between(0.01, 0.04) : Math.random() * 0.012);
        const p = vary(1, 0.08);
        this.tone(t0, vary(0.5, 0.1), 92 * p, { gain: 0.55 * k, to: 34, attack: 0.003, send: 0.25 });
        this.tone(t0, 0.13, 185 * p, { type: "triangle", gain: 0.24 * k, to: 62 });
        if (n < 2) this.noise(t0, vary(0.055, 0.2), { type: "highpass", freq: vary(2300, 0.2), q: 0.7, gain: 0.32 * k });
        this.noise(t0 + 0.005, vary(0.65, 0.12), { type: "lowpass", freq: vary(1700, 0.15), gain: 0.42 * k, sweepTo: vary(170, 0.2), send: 0.4 });
        if (n < 3) this.debris(t0, 4 + Math.floor(Math.random() * 4), { from: 0.09, to: 0.75, lo: 700, hi: 3400, gain: 0.08 * k });
        break;
      }
      case "crack": {
        // Rock crumbling: a crunch, a low settle and pebbles rattling down.
        const p = vary(1, 0.1);
        this.noise(t, vary(0.18, 0.15), { freq: 780 * p, q: 1.3, gain: 0.3 });
        this.noise(t, 0.035, { type: "highpass", freq: vary(3000, 0.2), q: 0.7, gain: 0.12 });
        this.tone(t + 0.01, 0.16, 120 * p, { gain: 0.18, to: 58 });
        this.debris(t, 3 + Math.floor(Math.random() * 3), { from: 0.06, to: 0.42, lo: 1400, hi: 4200, gain: 0.08 });
        break;
      }
      case "ore": {
        // Emberstone: the crumble, and a bright two-note glint on top.
        const p = vary(1, 0.08);
        this.noise(t, 0.16, { freq: 1000 * p, q: 1.6, gain: 0.28 });
        this.tone(t + 0.01, 0.14, 130 * p, { gain: 0.14, to: 64 });
        const g = vary(1, 0.02);
        this.tone(t + 0.03, 0.3, 1320 * g, { type: "triangle", gain: 0.12, send: 0.3 });
        this.tone(t + 0.09, 0.36, 1760 * g, { type: "triangle", gain: 0.1, send: 0.3 });
        this.debris(t, 3, { from: 0.06, to: 0.35, lo: 1500, hi: 4000, gain: 0.06 });
        break;
      }
      case "barrel": {
        // A barrel staving in: a hollow wooden thunk, splinters, and an
        // iron hoop ringing as it drops.
        const p = vary(1, 0.08);
        this.tone(t, 0.2, 210 * p, { type: "triangle", gain: 0.24, to: 105 * p });
        this.noise(t, 0.09, { freq: vary(1100, 0.15), q: 2, gain: 0.3 });
        this.noise(t + 0.004, 0.14, { type: "lowpass", freq: 600, gain: 0.2 });
        this.debris(t, 4 + Math.floor(Math.random() * 3), { from: 0.02, to: 0.3, lo: 2000, hi: 5200, gain: 0.07 });
        const h = vary(1, 0.05);
        for (const [f, g] of [[523, 0.045], [1213, 0.03], [1789, 0.02]]) this.tone(t + 0.04, vary(0.45, 0.2), f * h, { gain: g, attack: 0.002, send: 0.3 });
        break;
      }
      case "pickup":
        // The player's own pickup: a soft bell chord, topped by the kit's
        // own sound so each kind is known by ear (opts.kit: snapshot Kit).
        [784, 988, 1175].forEach((f, i) => {
          this.tone(t + i * 0.06, 0.32, f, { type: "sine", gain: 0.12 });
          this.tone(t + i * 0.06, 0.18, f * 2, { type: "triangle", gain: 0.025 });
        });
        if (opts.kit === 1) {
          // Satchel: a leather flap and a low double knock of powder tins.
          this.noise(t, 0.1, { type: "lowpass", freq: 900, gain: 0.28 });
          this.tone(t + 0.03, 0.12, 196, { type: "triangle", gain: 0.2, to: 170 });
          this.tone(t + 0.13, 0.12, 247, { type: "triangle", gain: 0.18, to: 220 });
        } else if (opts.kit === 2) {
          // Horn: a breathy call that rises a fifth, for reach.
          this.noise(t + 0.02, 0.3, { freq: 1600, q: 2, gain: 0.08 });
          this.tone(t + 0.02, 0.36, 392, { type: "sawtooth", gain: 0.05, to: 588 });
          this.tone(t + 0.02, 0.36, 392, { type: "triangle", gain: 0.14, to: 588 });
        } else if (opts.kit === 3) {
          // Boots: two iron toe-taps.
          [0, 0.11].forEach((d) => {
            this.noise(t + d, 0.06, { freq: 3200, q: 5, gain: 0.22 });
            this.tone(t + d, 0.09, 1480, { type: "square", gain: 0.035, to: 1320 });
          });
        }
        break;
      case "pickup-far":
        // A rival's pickup: one quiet tick, heard but not announced.
        this.tone(t, 0.12, 1175, { type: "sine", gain: 0.035 });
        break;
      case "left":
        // Kit left at the cap: two soft falling notes.
        this.tone(t, 0.12, 660, { type: "triangle", gain: 0.06 });
        this.tone(t + 0.09, 0.16, 523, { type: "triangle", gain: 0.05 });
        break;
      case "knock": {
        // Knocked silly: a hollow bonk, a woozy slide down, then little
        // birds of grit cheeping round the head.
        const p = vary(1, 0.06);
        this.tone(t, 0.14, 560 * p, { gain: 0.26, to: 190 * p, attack: 0.002 });
        this.tone(t, 0.12, 280 * p, { type: "triangle", gain: 0.14, to: 120 });
        this.noise(t, 0.08, { type: "lowpass", freq: 900, gain: 0.18 });
        this.tone(t + 0.12, 0.35, 700 * p, { type: "triangle", gain: 0.07, to: 420 * p });
        for (let i = 0; i < 3; i++) this.tone(t + 0.22 + i * vary(0.12, 0.15), 0.07, vary(1900, 0.08), { type: "triangle", gain: 0.045, to: vary(2500, 0.06) });
        break;
      }
      case "out":
        // Lantern out: a falling sigh.
        this.tone(t, 0.7, vary(420, 0.05), { type: "triangle", gain: 0.12, to: 95 });
        this.noise(t, 0.5, { type: "lowpass", freq: 600, gain: 0.12, sweepTo: 150 });
        break;
      case "cave": {
        // A square of ceiling coming down: a heavy thud, a roar of rubble
        // and stones skittering after.
        const p = vary(1, 0.1);
        this.tone(t, 0.7, 68 * p, { gain: 0.42, to: 30, attack: 0.004, send: 0.3 });
        this.noise(t, vary(1.0, 0.15), { type: "lowpass", freq: vary(520, 0.15), gain: 0.42, sweepTo: 80, send: 0.4 });
        this.noise(t, 0.05, { type: "highpass", freq: 1800, q: 0.7, gain: 0.12 });
        this.debris(t, 5, { from: 0.08, to: 0.9, lo: 700, hi: 3000, gain: 0.07 });
        break;
      }
      case "tremble":
        // The ceiling about to drop somewhere: a low groan and grit falling.
        this.noise(t, 0.35, { type: "lowpass", freq: vary(170, 0.15), gain: 0.16, attack: 0.05 });
        this.debris(t, 2, { from: 0.0, to: 0.3, lo: 2500, hi: 5000, gain: 0.035 });
        break;
      case "fuse":
        // The last-20-ticks warning: a quick, sharp tick over the sputter.
        this.noise(t, 0.04, { freq: vary(5000, 0.05), q: 6, gain: 0.12 });
        break;
      case "end":
        // A low swell under the notes, so the run ends with weight.
        this.tone(t, 1.2, 55, { gain: 0.16, to: 48, attack: 0.08, send: 0.3 });
        if (opts.won) [523, 659, 784, 1046].forEach((f, i) => this.tone(t + i * 0.12, 0.3, f, { type: "triangle", gain: 0.15, send: 0.2 }));
        else [392, 330, 262].forEach((f, i) => this.tone(t + i * 0.16, 0.35, f, { type: "triangle", gain: 0.14, send: 0.2 }));
        break;
      case "ui":
        this.tone(t, 0.05, 660, { type: "sine", gain: 0.08 });
        break;
      default:
        break;
    }
  }

  /** Sounds for a tick's events; `pitches` are the four gnomes' voices. */
  react(events, pitches) {
    let crackCount = 0;
    this.bursts = 0;
    for (const e of events) {
      if (e.kind === "flame") continue;
      if (e.kind === "crack") {
        if (crackCount++ < 2) this.play("crack");
        continue;
      }
      if (e.kind === "end") continue;
      if (e.kind === "pickup") {
        // Only the player's own pickup is announced; a rival's is a tick.
        if (e.gnome === 0) {
          this.play("pickup", { kit: e.count });
          this.blip(pitches[0], "happy");
        } else this.play("pickup-far");
        continue;
      }
      if (e.kind === "left") {
        if (e.gnome === 0) this.play("left");
        continue;
      }
      this.play(e.kind);
      if (e.kind === "knock") this.blip(pitches[e.gnome] ?? 1, "scared");
      if (e.kind === "place" && e.gnome === 0) this.blip(pitches[0], "smirk");
    }
  }
}
