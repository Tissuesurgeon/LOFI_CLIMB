import { describe, expect, it } from "vitest";
import { defaultSettings, parseSettings, parseTips } from "./settings.js";

describe("settings", () => {
  it("follows the system reduced-motion setting by default", () => {
    expect(defaultSettings(true).reduceMotion).toBe(true);
    expect(defaultSettings(false)).toEqual({ sfx: true, music: true, vibration: true, reduceMotion: false, highContrast: false });
  });

  it("keeps good fields and drops bad ones", () => {
    const base = defaultSettings(false);
    expect(parseSettings(null, base)).toEqual(base);
    expect(parseSettings("not json", base)).toEqual(base);
    expect(parseSettings('{"music":false,"sfx":"yes"}', base)).toEqual({ ...base, music: false });
  });

  it("reads seen tips", () => {
    expect([...parseTips('["owlMid","nope"]')]).toEqual(["owlMid"]);
    expect(parseTips("{}").size).toBe(0);
    expect(parseTips(null).size).toBe(0);
  });
});
