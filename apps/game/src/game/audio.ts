export function startLayers(context: AudioContext): { setLevel: (level: 0 | 1 | 2) => void; stop: () => void } {
  const gains = [0, 1, 2].map(() => context.createGain());
  for (const gain of gains) {
    gain.gain.value = 0;
    gain.connect(context.destination);
    const osc = context.createOscillator();
    osc.frequency.value = 110;
    osc.connect(gain);
    osc.start();
  }
  return {
    setLevel(level) {
      gains.forEach((gain, index) => {
        gain.gain.linearRampToValueAtTime(index <= level ? 0.03 : 0, context.currentTime + 0.2);
      });
    },
    stop() {
      for (const gain of gains) gain.disconnect();
    },
  };
}
