export function layoutFor(width: number) {
  return { stage: Math.min(width, 480), side: width >= 1024, scrollsSideways: false };
}
