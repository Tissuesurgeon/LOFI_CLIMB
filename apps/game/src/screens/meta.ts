export function canClaim(progress: number, target: number, bonusLeft: number): boolean {
  return progress >= target && bonusLeft > 0;
}

export function badgeProgress(best: number): { name: string; nextAt: number | null; ratio: number } {
  if (best >= 500) return { name: "Summit Yeti", nextAt: null, ratio: 1 };
  if (best >= 200) return { name: "Ice Climber", nextAt: 500, ratio: (best - 200) / 300 };
  return { name: "Snow Pup", nextAt: 200, ratio: Math.min(1, best / 200) };
}

export function pinned<T extends { address: string }>(rows: T[], address: string): { shown: T[]; you: T | null } {
  const top = rows.slice(0, 10);
  const you = rows.find((row) => row.address === address) ?? null;
  const shown = you && !top.some((row) => row.address === address) ? [...top.slice(0, 9), you] : top;
  return { shown, you };
}
