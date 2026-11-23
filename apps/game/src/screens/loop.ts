export type Screen = "loading" | "tutorial" | "climb" | "result" | "out" | "meta";

export type LoopEvent =
  | { type: "ready"; first: boolean }
  | { type: "skip" }
  | { type: "finished"; runsLeft: number }
  | { type: "again" }
  | { type: "menu" }
  | { type: "back" };

export function nextScreen(screen: Screen, event: LoopEvent): Screen {
  if (screen === "loading" && event.type === "ready") return event.first ? "tutorial" : "climb";
  if (screen === "tutorial" && (event.type === "skip" || event.type === "again")) return "climb";
  if (screen === "climb" && event.type === "finished") return event.runsLeft > 0 ? "result" : "out";
  if (screen === "result" && event.type === "again") return "climb";
  if ((screen === "result" || screen === "climb") && event.type === "menu") return "meta";
  if (screen === "meta" && event.type === "back") return "climb";
  if (screen === "out" && event.type === "menu") return "meta";
  return screen;
}

export function showNearMiss(diedAt: number, best: number): boolean {
  return best > 0 && diedAt + 1 === best;
}
