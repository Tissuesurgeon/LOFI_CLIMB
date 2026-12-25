import { afterEach, describe, expect, it, vi } from "vitest";
import { GameAudio } from "./audio.js";

/** Just enough of an AudioContext to count the sounds that start. */
function fakeContext() {
  const started: string[] = [];
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
  });
  const node = (kind: string) => ({
    kind,
    gain: param(),
    frequency: param(),
    detune: param(),
    type: "",
    buffer: null as unknown,
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(() => started.push(kind)),
    stop: vi.fn(),
  });
  const ctx = {
    state: "running" as AudioContextState,
    currentTime: 0,
    sampleRate: 8000,
    destination: node("destination"),
    resume: vi.fn(async () => undefined),
    createGain: () => node("gain"),
    createOscillator: () => node("osc"),
    createBufferSource: () => node("noise"),
    createBiquadFilter: () => node("filter"),
    createBuffer: (_c: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
  };
  return { ctx, started };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("GameAudio", () => {
  it("stays silent until unlocked", () => {
    const { ctx, started } = fakeContext();
    const audio = new GameAudio(() => ctx as unknown as AudioContext);
    audio.play({ type: "jump" });
    expect(started).toEqual([]);
    audio.unlock();
    audio.play({ type: "jump" });
    expect(started).toEqual(["osc"]);
  });

  it("resumes a suspended context on unlock", () => {
    const { ctx } = fakeContext();
    ctx.state = "suspended";
    const audio = new GameAudio(() => ctx as unknown as AudioContext);
    audio.unlock();
    expect(ctx.resume).toHaveBeenCalled();
  });

  it("plays nothing when sound effects are off", () => {
    const { ctx, started } = fakeContext();
    const audio = new GameAudio(() => ctx as unknown as AudioContext);
    audio.unlock();
    audio.setSfx(false);
    audio.play({ type: "crash" });
    audio.play({ type: "flake", golden: true, points: 50 });
    expect(started).toEqual([]);
  });

  it("does not stack the same sound in one instant", () => {
    const { ctx, started } = fakeContext();
    const audio = new GameAudio(() => ctx as unknown as AudioContext);
    audio.unlock();
    audio.play({ type: "land" });
    audio.play({ type: "land" });
    expect(started).toEqual(["noise"]);
    ctx.currentTime = 1;
    audio.play({ type: "land" });
    expect(started).toEqual(["noise", "noise"]);
  });

  it("has a sound for a smash and for the power ending", () => {
    for (const type of ["smash", "powerEnd"] as const) {
      const { ctx, started } = fakeContext();
      const audio = new GameAudio(() => ctx as unknown as AudioContext);
      audio.unlock();
      audio.play({ type });
      expect(started.length).toBeGreaterThan(1);
    }
  });

  it("gives the ice star a chord with a sweep under it", () => {
    const { ctx, started } = fakeContext();
    const audio = new GameAudio(() => ctx as unknown as AudioContext);
    audio.unlock();
    audio.play({ type: "flake", golden: true, points: 50 });
    expect(started.length).toBe(5);
  });

  it("schedules music notes and stops after the fade", () => {
    vi.useFakeTimers();
    const { ctx, started } = fakeContext();
    const audio = new GameAudio(() => ctx as unknown as AudioContext);
    audio.unlock();
    audio.startMusic();
    expect(started.length).toBeGreaterThan(0);
    audio.stopMusic(0.3);
    vi.advanceTimersByTime(400);
    const count = started.length;
    ctx.currentTime = 10;
    vi.advanceTimersByTime(500);
    expect(started.length).toBe(count);
  });

  it("copes with no WebAudio at all", () => {
    const audio = new GameAudio(() => null);
    audio.unlock();
    audio.startMusic();
    audio.play({ type: "jump" });
    expect(audio.ready).toBe(false);
  });
});
