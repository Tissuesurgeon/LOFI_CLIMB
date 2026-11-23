// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Missions } from "./Meta.js";
import { badgeProgress, canClaim, pinned } from "./meta.js";

describe("meta screens", () => {
  it("enables a claim only when the bar is full and a bonus run remains", () => {
    expect(canClaim(3, 3, 1)).toBe(true);
    expect(canClaim(3, 3, 0)).toBe(false);
    const { rerender } = render(<Missions progress={1} target={3} bonusLeft={1} onClaim={() => undefined} />);
    expect((screen.getByRole("button", { name: "Claim +1 run" }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<Missions progress={3} target={3} bonusLeft={1} onClaim={() => undefined} />);
    expect((screen.getByRole("button", { name: "Claim +1 run" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("measures badge progress and pins your row", () => {
    expect(badgeProgress(100).name).toBe("Snow Pup");
    expect(badgeProgress(200).name).toBe("Ice Climber");
    expect(badgeProgress(500).nextAt).toBeNull();
    const rows = Array.from({ length: 12 }, (_, index) => ({ address: `0x${index}`, best: 100 - index }));
    const board = pinned(rows, "0x11");
    expect(board.shown).toHaveLength(10);
    expect(board.shown.some((row) => row.address === "0x11")).toBe(true);
  });
});
