/**
 * Every sound in the game is synthesized here with the Web Audio API:
 * no audio files. Footstep crunches, wind, the kindle whoomph and chime,
 * and generative music that gains a layer with every lantern you light.
 */

const D_PENTA = [146.83, 164.81, 185.0, 220.0, 246.94]; // D3 E3 F#3 A3 B3
const noteFreq = (degree: number, octave = 0) => {
  const n = D_PENTA.length;
  const o = Math.floor(degree / n);
  const d = ((degree % n) + n) % n;
  return D_PENTA[d] * Math.pow(2, o + octave);
};

// D major-ish cozy progression: Dadd9, Bm7, Gmaj7, Asus2
const CHORDS = [
  [146.83, 220.0, 293.66, 329.63, 369.99],
  [123.47, 185.0, 246.94, 293.66, 369.99],
  [98.0, 146.83, 246.94, 293.66, 369.99],
  [110.0, 164.81, 220.0, 246.94, 329.63],
];

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private reverb!: ConvolverNode;
  private reverbSend!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private slideGain!: GainNode;
  private chargeOsc: OscillatorNode[] = [];
  private chargeGain!: GainNode;
  private humGain!: GainNode;
  private humOsc: OscillatorNode[] = [];
  private crackleGain!: GainNode;
  private noiseBuf!: AudioBuffer;
  private crunchBufs: AudioBuffer[] = [];
  private plucks = new Map<number, AudioBuffer>();
  private bells = new Map<number, AudioBuffer>();
  private padVoices: { osc: OscillatorNode[]; gain: GainNode }[] = [];
  private padGain!: GainNode;
  private choirGain!: GainNode;
  private choirVoices: { osc: OscillatorNode; filter: BiquadFilterNode }[] = [];
  private layer = 0; // how many lanterns are lit
  private nextBeat = 0;
  private beat = 0;
  private muted = false;
  private bellTimer = 4;
  private crackleTimer = 0;
  crackleLevel = 0;

  /** Must be called from a click (browsers only allow sound after the player interacts). */
  start() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(3.2, 2.4);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.55;
    this.reverbSend.connect(this.reverb).connect(this.master);

    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0.9;
    this.sfx.connect(this.master);
    const sfxVerb = ctx.createGain();
    sfxVerb.gain.value = 0.25;
    this.sfx.connect(sfxVerb).connect(this.reverbSend);

    this.music = ctx.createGain();
    this.music.gain.value = 0.55;
    this.music.connect(this.master);
    const musicVerb = ctx.createGain();
    musicVerb.gain.value = 0.9;
    this.music.connect(musicVerb).connect(this.reverbSend);

    this.noiseBuf = this.makeNoise(2);
    for (let i = 0; i < 6; i++) this.crunchBufs.push(this.makeCrunch());
    for (let d = 0; d < 13; d++) this.plucks.set(d, this.makePluck(noteFreq(d, 0)));
    for (let d = 0; d < 10; d++) this.bells.set(d, this.makeBell(noteFreq(d, 1)));

    this.startWind();
    this.startSlideNoise();
    this.startCharge();
    this.startHum();
    this.startCrackle();
    this.startPad();
    this.startChoir();
    this.nextBeat = ctx.currentTime + 0.5;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.1);
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // ---------- buffers ----------
  private impulse(seconds: number, decay: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  private makeNoise(seconds: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) {
      // gently pink-ish
      const w = Math.random() * 2 - 1;
      b = 0.97 * b + 0.03 * w;
      d[i] = w * 0.6 + b * 2.5;
    }
    return buf;
  }

  /** Snow crunch: a cluster of tiny crackles. */
  private makeCrunch() {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * 0.16);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    const grains = 26 + Math.floor(Math.random() * 20);
    for (let g = 0; g < grains; g++) {
      const start = Math.floor(Math.pow(Math.random(), 1.6) * len * 0.85);
      const glen = Math.floor(ctx.sampleRate * (0.0015 + Math.random() * 0.004));
      const amp = 0.3 + Math.random() * 0.7;
      for (let i = 0; i < glen && start + i < len; i++) {
        d[start + i] += (Math.random() * 2 - 1) * amp * (1 - i / glen);
      }
    }
    for (let i = 0; i < len; i++) d[i] *= Math.pow(1 - i / len, 1.5);
    return buf;
  }

  /** Karplus-Strong plucked string, a bit like a kantele. */
  private makePluck(freq: number) {
    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 2.6);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const period = Math.max(2, Math.round(sr / freq));
    const ring = new Float32Array(period);
    let prev = 0;
    for (let i = 0; i < period; i++) {
      const w = Math.random() * 2 - 1;
      prev = prev * 0.5 + w * 0.5; // soften the attack
      ring[i] = prev;
    }
    let idx = 0;
    for (let i = 0; i < len; i++) {
      const a = ring[idx];
      const b = ring[(idx + 1) % period];
      const v = (a + b) * 0.5 * 0.9965;
      ring[idx] = v;
      d[i] = a;
      idx = (idx + 1) % period;
    }
    return buf;
  }

  /** Soft bell: a few inharmonic partials that ring out. */
  private makeBell(freq: number) {
    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 3.5);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const partials = [
      [1, 1, 1.6],
      [2.0, 0.45, 1.1],
      [2.76, 0.25, 0.8],
      [5.4, 0.12, 0.45],
      [8.93, 0.05, 0.25],
    ];
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      let v = 0;
      for (const [r, a, dec] of partials) v += Math.sin(2 * Math.PI * freq * r * t) * a * Math.exp(-t / dec);
      d[i] = v * 0.3 * Math.min(1, t * 400);
    }
    return buf;
  }

  // ---------- continuous layers ----------
  private loopNoise(): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.loopStart = Math.random();
    return src;
  }

  private startWind() {
    const ctx = this.ctx!;
    const src = this.loopNoise();
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 500;
    this.windFilter.Q.value = 0.8;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    src.connect(this.windFilter).connect(this.windGain).connect(this.sfx);
    src.start();
  }

  private startSlideNoise() {
    const ctx = this.ctx!;
    const src = this.loopNoise();
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1400;
    this.slideGain = ctx.createGain();
    this.slideGain.gain.value = 0;
    src.connect(f).connect(this.slideGain).connect(this.sfx);
    src.start();
  }

  private startCharge() {
    const ctx = this.ctx!;
    this.chargeGain = ctx.createGain();
    this.chargeGain.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    this.chargeGain.connect(lp).connect(this.sfx);
    for (const [type, mult, g] of [
      ['sine', 1, 0.5],
      ['triangle', 2.005, 0.18],
      ['sine', 3.01, 0.08],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = 220 * mult;
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og).connect(this.chargeGain);
      o.start();
      this.chargeOsc.push(o);
    }
  }

  private startHum() {
    const ctx = this.ctx!;
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0;
    this.humGain.connect(this.sfx);
    for (const f of [110, 110.7, 165.2]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.3;
      o.connect(g).connect(this.humGain);
      o.start();
      this.humOsc.push(o);
    }
  }

  private startCrackle() {
    this.crackleGain = this.ctx!.createGain();
    this.crackleGain.gain.value = 0.8;
    this.crackleGain.connect(this.sfx);
  }

  private startPad() {
    const ctx = this.ctx!;
    this.padGain = ctx.createGain();
    this.padGain.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.Q.value = 0.3;
    this.padGain.connect(lp).connect(this.music);
    for (let v = 0; v < 5; v++) {
      const gain = ctx.createGain();
      gain.gain.value = 0.11;
      gain.connect(this.padGain);
      const osc: OscillatorNode[] = [];
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.detune.value = det;
        o.frequency.value = CHORDS[0][v];
        o.connect(gain);
        o.start();
        osc.push(o);
      }
      this.padVoices.push({ osc, gain });
    }
  }

  private startChoir() {
    const ctx = this.ctx!;
    this.choirGain = ctx.createGain();
    this.choirGain.gain.value = 0;
    this.choirGain.connect(this.music);
    for (let v = 0; v < 3; v++) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = CHORDS[0][v + 2];
      const vib = ctx.createOscillator();
      vib.frequency.value = 4.5 + v * 0.3;
      const vibG = ctx.createGain();
      vibG.gain.value = 3;
      vib.connect(vibG).connect(o.detune);
      vib.start();
      // an "ooh" vowel: two soft formants
      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.value = 400;
      f1.Q.value = 6;
      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.frequency.value = 850;
      f2.Q.value = 8;
      const g = ctx.createGain();
      g.gain.value = 0.35;
      o.connect(f1).connect(g);
      o.connect(f2).connect(g);
      g.connect(this.choirGain);
      o.start();
      this.choirVoices.push({ osc: o, filter: f1 });
    }
  }

  // ---------- one-shots ----------
  private play(buf: AudioBuffer, gain: number, rate = 1, dest?: AudioNode, when = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(dest ?? this.sfx);
    src.start(when || ctx.currentTime);
  }

  step(speed: number) {
    if (!this.ctx) return;
    const buf = this.crunchBufs[Math.floor(Math.random() * this.crunchBufs.length)];
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.8 + Math.random() * 0.35;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800 + Math.random() * 1500;
    f.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = 0.3 + Math.min(speed / 4, 1) * 0.35;
    src.connect(f).connect(g).connect(this.sfx);
    src.start();
  }

  jump() {
    const ctx = this.ctx;
    if (!ctx) return;
    const src = this.loopNoise();
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    const t = ctx.currentTime;
    f.frequency.setValueAtTime(600, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t);
    src.stop(t + 0.3);
  }

  land(impact: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const k = Math.min(impact / 8, 1);
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.35 * k + 0.05, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.2);
    this.play(this.crunchBufs[0], 0.5 + k * 0.4, 0.7);
    this.play(this.crunchBufs[1], 0.4 + k * 0.3, 0.6);
  }

  slideStart() {
    const ctx = this.ctx;
    if (!ctx) return;
    this.play(this.crunchBufs[2], 0.7, 0.55);
    this.jump();
  }

  fizzle() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = this.loopNoise();
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 3000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t);
    src.stop(t + 0.4);
  }

  /** The big moment: a soft whoomph, a low thump and a chord of bells and strings. */
  kindle(index: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    // whoomph: filtered noise sweeping down
    const src = this.loopNoise();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(3500, t);
    f.frequency.exponentialRampToValueAtTime(180, t + 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.9, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t);
    src.stop(t + 1);
    // thump
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.5);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.7, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    o.connect(og).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.7);
    // a rising chord of bells, a little higher for each lantern
    const base = [0, 2, 4, 5, 7][index % 5];
    [0, 2, 4, 7].forEach((step, i) => {
      const b = this.bells.get(Math.min(base + step, 9));
      if (b) this.play(b, 0.55 - i * 0.07, 1, this.music, t + 0.05 + i * 0.09);
    });
    [0, 4, 7, 9, 12].forEach((step, i) => {
      const p = this.plucks.get(Math.min(step, 12));
      if (p) this.play(p, 0.4, 1, this.music, t + 0.12 + i * 0.06);
    });
  }

  popFlower() {
    if (!this.ctx) return;
    const b = this.bells.get(5 + Math.floor(Math.random() * 5));
    if (b) this.play(b, 0.06 + Math.random() * 0.05, 1 + Math.random() * 0.02, this.music);
  }

  respawn() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    [0, 2, 4].forEach((d, i) => {
      const b = this.bells.get(d);
      if (b) this.play(b, 0.25, 0.5, this.music, t + i * 0.25);
    });
  }

  aurora() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    [0, 2, 4, 5, 7, 9].forEach((d, i) => {
      const b = this.bells.get(d);
      if (b) this.play(b, 0.3, 1, this.music, t + i * 0.32);
    });
  }

  setLayer(lit: number) {
    this.layer = lit;
  }

  /**
   * Continuous mix, called every frame.
   * cold: 0 = warm area, 1 = dark and windy. charge: 0..1 gathering light.
   * hum: closeness to a dark lantern. slideSpeed: belly-slide speed.
   */
  update(dt: number, p: { cold: number; charge: number; charging: boolean; hum: number; slideSpeed: number; crackle: number }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const gust = 0.6 + 0.4 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1);
    this.windGain.gain.setTargetAtTime((0.05 + 0.2 * p.cold) * gust, t, 0.5);
    this.windFilter.frequency.setTargetAtTime(350 + 500 * gust * p.cold, t, 0.5);
    this.slideGain.gain.setTargetAtTime(Math.min(p.slideSpeed / 9, 1) * 0.16, t, 0.05);
    const c = p.charging ? p.charge : 0;
    this.chargeGain.gain.setTargetAtTime(p.charging ? 0.05 + c * 0.16 : 0, t, p.charging ? 0.08 : 0.04);
    this.chargeOsc.forEach((o, i) => o.frequency.setTargetAtTime(196 * (1 + c * 1.0) * [1, 2.005, 3.01][i], t, 0.05));
    this.humGain.gain.setTargetAtTime(p.hum * 0.05, t, 0.3);

    // fire crackle near lit lanterns
    this.crackleTimer -= dt;
    if (p.crackle > 0.02 && this.crackleTimer <= 0) {
      this.crackleTimer = 0.03 + Math.random() * 0.18;
      const buf = this.crunchBufs[Math.floor(Math.random() * this.crunchBufs.length)];
      this.play(buf, p.crackle * (0.05 + Math.random() * 0.12), 2.2 + Math.random(), this.crackleGain);
    }

    // music mix
    const L = this.layer;
    this.padGain.gain.setTargetAtTime(L >= 1 ? 0.24 : 0.07, t, 2.5);
    this.choirGain.gain.setTargetAtTime(L >= 3 ? 0.12 : 0, t, 3);
    this.bellTimer -= dt;
    if (L === 0 && this.bellTimer <= 0) {
      // the cold valley: a lonely distant bell now and then
      this.bellTimer = 6 + Math.random() * 6;
      const b = this.bells.get(Math.floor(Math.random() * 5));
      if (b) this.play(b, 0.08, 0.5, this.music);
    }
    this.schedule();
  }

  private schedule() {
    const ctx = this.ctx!;
    const beatLen = 60 / 66 / 2; // eighth notes at 66 bpm
    while (this.nextBeat < ctx.currentTime + 0.25) {
      const when = this.nextBeat;
      const b = this.beat;
      const bar = Math.floor(b / 8);
      const chord = CHORDS[Math.floor(bar / 2) % CHORDS.length];
      if (b % 16 === 0) {
        // change the pad (and choir) to the new chord, slowly
        this.padVoices.forEach((v, i) => v.osc.forEach((o) => o.frequency.setTargetAtTime(chord[i], when, 0.6)));
        this.choirVoices.forEach((v, i) => v.osc.frequency.setTargetAtTime(chord[i + 2], when, 0.8));
      }
      const L = this.layer;
      if (L >= 1) {
        // kantele arpeggios
        const prob = L >= 3 ? 0.75 : L >= 2 ? 0.6 : 0.42;
        if (Math.random() < prob) {
          const deg = Math.floor(Math.random() * 8) + (b % 4 === 0 ? 0 : 3);
          const buf = this.plucks.get(Math.min(deg, 12));
          if (buf) this.play(buf, 0.16 + Math.random() * 0.08, 1, this.music, when);
        }
      }
      if (L >= 2) {
        // bells: a little melody on strong beats
        if (b % 4 === 0 && Math.random() < 0.55) {
          const buf = this.bells.get(Math.floor(Math.random() * 7) + 2);
          if (buf) this.play(buf, 0.12, 1, this.music, when);
        }
        // soft bass on the chord root
        if (b % 16 === 0) this.bass(chord[0] / 2, when, beatLen * 15);
      }
      this.nextBeat += beatLen;
      this.beat++;
    }
  }

  private bass(freq: number, when: number, dur: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(0.16, when + 0.4);
    g.gain.setTargetAtTime(0, when + dur * 0.7, 0.6);
    o.connect(g).connect(this.music);
    o.start(when);
    o.stop(when + dur + 2);
  }
}
