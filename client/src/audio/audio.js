// audio.js makes every sound in code with Web Audio: no sound files, so
// nothing to license (06-design-tokens-and-art.md 6.3). Sounds follow the
// events the rules already decided. The context starts on the first key or
// click, as browsers require.

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.7;
    this.muted = false;
    this.noiseBuf = null;
    this.fuseVoice = null;
  }

  /** Call from a user gesture. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.comp = this.ctx.createDynamicsCompressor();
    this.master.connect(this.comp).connect(this.ctx.destination);
    this.apply();
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setVolume(v) {
    this.volume = v;
    this.apply();
  }
  setMuted(m) {
    this.muted = m;
    this.apply();
  }
  apply() {
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume * 0.6;
  }

  get ok() {
    return this.ctx && this.ctx.state === "running" && !this.muted;
  }

  noise(t, dur, { type = "bandpass", freq = 1200, q = 1, gain = 0.4, sweepTo = null } = {}) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  tone(t, dur, freq, { type = "sine", gain = 0.3, to = null, attack = 0.005 } = {}) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** A gnome's voice: a short pitched blip shaped like a word. */
  blip(pitch, mood = "calm") {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const base = 260 * pitch;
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

  play(kind, opts = {}) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    switch (kind) {
      case "place":
        this.noise(t, 0.08, { freq: 2400, q: 2, gain: 0.25 });
        this.tone(t, 0.06, 180, { type: "square", gain: 0.06 });
        break;
      case "burst":
        // The knock: a thud with a dusty tail, never a bang.
        this.tone(t, 0.35, 110, { gain: 0.6, to: 40 });
        this.noise(t, 0.5, { type: "lowpass", freq: 1400, gain: 0.5, sweepTo: 200 });
        break;
      case "crack":
        this.noise(t, 0.12, { freq: 900 + Math.random() * 600, q: 4, gain: 0.35 });
        break;
      case "ore":
        this.noise(t, 0.12, { freq: 1200, q: 4, gain: 0.3 });
        this.tone(t + 0.03, 0.25, 1320, { type: "triangle", gain: 0.12 });
        this.tone(t + 0.09, 0.3, 1760, { type: "triangle", gain: 0.1 });
        break;
      case "barrel":
        this.noise(t, 0.14, { freq: 500, q: 3, gain: 0.35 });
        this.tone(t, 0.12, 240, { type: "triangle", gain: 0.15, to: 150 });
        break;
      case "pickup":
        // A soft rising chime: three notes of a major chord, bell-like.
        [784, 988, 1175].forEach((f, i) => {
          this.tone(t + i * 0.06, 0.32, f, { type: "sine", gain: 0.14 });
          this.tone(t + i * 0.06, 0.18, f * 2, { type: "triangle", gain: 0.03 });
        });
        break;
      case "knock":
        this.tone(t, 0.2, 620, { type: "triangle", gain: 0.18, to: 300 });
        this.tone(t + 0.12, 0.25, 900, { type: "sine", gain: 0.1, to: 1200 });
        break;
      case "cave":
        this.noise(t, 0.9, { type: "lowpass", freq: 300, gain: 0.55, sweepTo: 80 });
        this.tone(t, 0.6, 60, { gain: 0.35, to: 35 });
        break;
      case "tremble":
        this.noise(t, 0.3, { type: "lowpass", freq: 180, gain: 0.2 });
        break;
      case "fuse":
        // The last-20-ticks warning: a quick tick.
        this.noise(t, 0.04, { freq: 5000, q: 6, gain: 0.12 });
        break;
      case "end":
        if (opts.won) [523, 659, 784, 1046].forEach((f, i) => this.tone(t + i * 0.12, 0.3, f, { type: "triangle", gain: 0.15 }));
        else [392, 330, 262].forEach((f, i) => this.tone(t + i * 0.16, 0.35, f, { type: "triangle", gain: 0.14 }));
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
    for (const e of events) {
      if (e.kind === "flame") continue;
      if (e.kind === "crack") {
        if (crackCount++ < 2) this.play("crack");
        continue;
      }
      if (e.kind === "end") continue;
      this.play(e.kind);
      if (e.kind === "knock") this.blip(pitches[e.gnome] ?? 1, "scared");
      if (e.kind === "place" && e.gnome === 0) this.blip(pitches[0], "smirk");
      if (e.kind === "pickup") this.blip(pitches[0], "happy");
    }
  }
}
