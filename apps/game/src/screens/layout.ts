export function layoutFor(width: number, height = 800) {
  const portrait = height >= width;
  return {
    stage: Math.min(width, portrait ? width : Math.min(width, 1280)),
    side: width >= 1024 && !portrait,
    touchControls: portrait && width <= 820,
    scrollsSideways: false,
  };
}
