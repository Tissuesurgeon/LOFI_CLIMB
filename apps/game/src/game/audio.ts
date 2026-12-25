/**
 * Every sound is made in code with WebAudio, so there are no audio files to
 * load or cache. The context is created on the first tap or key press,
 * because browsers keep audio locked until then.
 */
import type { RunEvent } from "./runEvents.js";

type Wave = OscillatorType;

const MASTER = 0.7;
const SFX = 0.9;
const MUSIC = 0.42;
/** Seconds the same sound waits before it may play again. */
const COOLDOWN = 0.045;

const BPM = 78;
const STEP = 60 / BPM / 4; // one 16th note
const LOOKAHEAD = 0.25;
/** Fmaj7, Em7, Dm7, Cmaj7: a slow, warm loop. */
const CHORDS = [
  [174.61, 220.0, 261.63, 329.63],
  [164.81, 196.0, 246.94, 293.66],
  [146.83, 174.61, 220.0, 261.63],
  [130.81, 164.81, 196.0, 246.94],
];
/** Pentatonic notes the little melody picks from, one per beat. */
const MELODY = [523.25, 0, 587.33, 659.25, 0, 783.99, 659.25, 0, 587.33, 0, 523.25, 440.0, 0, 523.25, 0, 0];

export type ContextFactory = () => AudioContext | null;

function defaultFactory(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Ctor ? new Ctor() : null;
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private sfxOn = true;
  private musicOn = true;
  private musicPlaying = false;
  private ducked = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private nextStepAt = 0;
  private stepIndex = 0;
  private lastPlayed = new Map<string, number>();

  constructor(private readonly factory: ContextFactory = defaultFactory) {}

  /** Call from a user gesture. Safe to call often. */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = this.factory();
      } catch {
        this.ctx = null;
      }
      if (!this.ctx) return;
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = MASTER;
      this.master.connect(ctx.destination);
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = this.sfxOn ? SFX : 0;
      this.sfxBus.connect(this.master);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0;
      this.musicBus.connect(this.master);
      this.noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === "running";
  }

  setSfx(on: boolean): void {
    this.sfxOn = on;
    if (this.ctx && this.sfxBus) this.sfxBus.gain.setTargetAtTime(on ? SFX : 0, this.ctx.currentTime, 0.02);
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    this.applyMusicLevel();
  }

  /** Start the loop for a run. Silent (but ready) when music is off. */
  startMusic(): void {
    if (!this.ctx) return;
    if (this.stopTimer !== null) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    this.musicPlaying = true;
    this.ducked = false;
    this.applyMusicLevel(0.6);
    if (this.timer !== null) return;
    this.nextStepAt = this.ctx.currentTime + 0.05;
    this.stepIndex = 0;
    this.timer = setInterval(() => this.schedule(), 90);
    this.schedule();
  }

  /** Fade the loop out, then stop scheduling notes. */
  stopMusic(fade = 0.8): void {
    this.musicPlaying = false;
    this.applyMusicLevel(fade / 3);
    if (this.timer === null || this.stopTimer !== null) return;
    this.stopTimer = setTimeout(() => {
      this.stopTimer = null;
      if (this.timer !== null) clearInterval(this.timer);
      this.timer = null;
    }, fade * 1000);
  }

  /** Quieter loop while paused. */
  duck(on: boolean): void {
    this.ducked = on;
    this.applyMusicLevel(0.15);
  }

  private applyMusicLevel(tc = 0.1): void {
    if (!this.ctx || !this.musicBus) return;
    const level = this.musicOn && this.musicPlaying ? (this.ducked ? MUSIC * 0.35 : MUSIC) : 0;
    this.musicBus.gain.setTargetAtTime(level, this.ctx.currentTime, tc);
  }

  /** Play the sound for one run event. */
  play(e: RunEvent): void {
    if (!this.ready || !this.sfxOn) return;
    switch (e.type) {
      case "jump":
        if (this.gate("jump")) this.tone(380, 720, 0.13, "triangle", 0.22);
        break;
      case "land":
        if (this.gate("land")) this.noise(0.09, 0.22, "lowpass", 700);
        break;
      case "clear":
        if (this.gate("clear")) this.tone(e.kind === "big" ? 990 : 880, 0, 0.06, "sine", 0.1, 0.02);
        break;
      case "nearMiss": {
        if (!this.gate("near")) break;
        const base = 660 * Math.pow(2, ((e.combo - 1) * 2) / 12);
        this.tone(base, 0, 0.08, "square", 0.08);
        this.tone(base * 1.5, 0, 0.14, "square", 0.08, 0.07);
        break;
      }
      case "flake":
        if (!this.gate("flake")) break;
        if (e.golden) {
          [1046.5, 1318.5, 1568.0, 2093.0].forEach((f, i) => this.tone(f, 0, 0.3, "sine", 0.12, i * 0.05));
          // A rising sweep under the chord: the power switching on.
          this.tone(262, 1046, 0.45, "triangle", 0.1);
        } else {
          this.tone(1568, 0, 0.09, "sine", 0.12);
          this.tone(2093, 0, 0.12, "sine", 0.09, 0.05);
        }
        break;
      case "smash":
        if (!this.gate("smash")) break;
        this.noise(0.22, 0.34, "lowpass", 2600, 500);
        this.noise(0.12, 0.16, "bandpass", 4200, 2400, 0.03);
        this.tone(180, 70, 0.16, "triangle", 0.24);
        break;
      case "powerEnd":
        this.tone(1046.5, 0, 0.12, "sine", 0.1);
        this.tone(698.46, 0, 0.22, "sine", 0.1, 0.1);
        break;
      case "milestone":
        if (!this.gate("milestone")) break;
        this.tone(783.99, 0, 0.5, "sine", 0.16);
        this.tone(1174.66, 0, 0.7, "sine", 0.13, 0.12);
        break;
      case "speedUp":
        if (this.gate("speed")) this.noise(0.28, 0.07, "bandpass", 1800, 4200);
        break;
      case "crash":
        this.tone(320, 55, 0.5, "sawtooth", 0.16);
        this.noise(0.35, 0.3, "lowpass", 1400);
        break;
    }
  }

  /** A short blip for menu buttons. */
  click(): void {
    if (this.ready && this.sfxOn && this.gate("click")) this.tone(660, 0, 0.05, "triangle", 0.1);
  }

  private gate(key: string): boolean {
    const now = this.ctx!.currentTime;
    const last = this.lastPlayed.get(key) ?? -1;
    if (now - last < COOLDOWN) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  private tone(freq: number, freqEnd: number, dur: number, wave: Wave, gain: number, delay = 0, bus = this.sfxBus): void {
    const ctx = this.ctx;
    if (!ctx || !bus) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd > 0) osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp);
    amp.connect(bus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, gain: number, filter: BiquadFilterType, freq: number, freqEnd = 0, delay = 0, bus = this.sfxBus): void {
    const ctx = this.ctx;
    if (!ctx || !bus || !this.noiseBuf) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const biquad = ctx.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.setValueAtTime(freq, t0);
    if (freqEnd > 0) biquad.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(biquad);
    biquad.connect(amp);
    amp.connect(bus);
    src.start(t0, Math.random() * 0.2);
    src.stop(t0 + dur + 0.02);
  }

  /** Lookahead scheduler: queue the 16th notes that start in the next quarter second. */
  private schedule(): void {
    const ctx = this.ctx;
    const bus = this.musicBus;
    if (!ctx || !bus) return;
    // After a long stall (hidden tab), skip ahead instead of firing a burst of notes.
    if (this.nextStepAt < ctx.currentTime - 0.1) this.nextStepAt = ctx.currentTime + 0.05;
    while (this.nextStepAt < ctx.currentTime + LOOKAHEAD) {
      this.musicStep(this.stepIndex, this.nextStepAt - ctx.currentTime, bus);
      this.nextStepAt += STEP;
      this.stepIndex = (this.stepIndex + 1) % 64;
    }
  }

  private musicStep(i: number, delay: number, bus: GainNode): void {
    const inBar = i % 16;
    const chord = CHORDS[Math.floor(i / 16) % CHORDS.length]!;
    if (inBar === 0) {
      for (const f of chord) this.pad(f, delay, STEP * 15, bus);
    }
    if (inBar === 0 || inBar === 10) this.tone(110, 42, 0.32, "sine", 0.5, delay, bus);
    if (inBar === 4 || inBar === 12) this.noise(0.12, 0.12, "bandpass", 1600, 0, delay, bus);
    if (inBar % 2 === 1 || inBar % 4 === 2) this.noise(0.03, inBar % 4 === 2 ? 0.07 : 0.035, "highpass", 7000, 0, delay, bus);
    if (inBar % 4 === 0) {
      const note = MELODY[(Math.floor(i / 4) + (Math.floor(i / 32) % 2) * 3) % MELODY.length]!;
      if (note > 0) this.tone(note, 0, STEP * 3.5, "triangle", 0.07, delay, bus);
    }
  }

  private pad(freq: number, delay: number, dur: number, bus: GainNode): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const amp = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.linearRampToValueAtTime(0.05, t0 + 0.4);
    amp.gain.setValueAtTime(0.05, t0 + dur - 0.5);
    amp.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    lp.connect(amp);
    amp.connect(bus);
    for (const detune of [-6, 6]) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = freq;
      osc.detune.value = detune;
      osc.connect(lp);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    }
  }
}
