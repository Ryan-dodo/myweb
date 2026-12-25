// Render one short mono clip per roll so impacts share the animation timeline.
export function playRoll(context, milliseconds, count) {
  const rate = context.sampleRate;
  const duration = milliseconds / 1000;
  const buffer = context.createBuffer(1, Math.ceil(rate * (duration + 0.12)), rate);
  const samples = buffer.getChannelData(0);

  function hit(at, hz, amplitude, decay) {
    const offset = Math.round(at * rate);
    const step = 2 * Math.PI * hz / rate;
    for (let i = 0; i < rate * decay * 6 && offset + i < samples.length; i++) {
      const t = i / rate;
      const transient = (Math.random() * 2 - 1) * Math.exp(-t * 650);
      const resonance = Math.sin(i * step) + 0.45 * Math.sin(i * step * 2.37);
      samples[offset + i] += amplitude * Math.exp(-t / decay) * (transient + resonance * 0.6);
    }
  }

  hit(duration * 0.1, 165, 0.34, 0.025);
  // Impacts at the cup's direction changes, with staggered contacts per die.
  for (const turn of [0.13, 0.23, 0.34, 0.45, 0.56, 0.66, 0.75, 0.83]) {
    for (let i = 0; i < count; i++) {
      const delay = (i + Math.random()) / count * 0.065;
      hit(duration * (turn + delay), 950 + Math.random() * 1650,
        (0.13 + Math.random() * 0.1) / Math.sqrt(count), 0.006);
    }
  }
  hit(duration * 0.9, 280, 0.2, 0.018);
  hit(duration, 1720, 0.14, 0.012);
  hit(duration + 0.035, 1140, 0.08, 0.009);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
}
