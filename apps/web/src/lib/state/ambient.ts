// Background noise made on the listener's own machine: no files, no data, nothing from the server.
export type AmbientKind = 'rain' | 'ocean' | 'deep';

export const AMBIENT: Record<AmbientKind, string> = {
  rain: '🌧 Rain',
  ocean: '🌊 Ocean',
  deep: '🌌 Deep noise',
};

let context: AudioContext | null = null;
let playing: { source: AudioBufferSourceNode; volume: GainNode; swell: OscillatorNode | null } | null = null;

export function stopAmbient() {
  playing?.source.stop();
  playing?.swell?.stop();
  playing = null;
}

export function playAmbient(kind: AmbientKind, level: number) {
  stopAmbient();
  context ??= new AudioContext();
  void context.resume();
  const buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    // Brown noise is white noise with its memory kept, which takes the harshness out.
    last = (last + 0.02 * white) / 1.02;
    data[i] = kind === 'rain' ? white * 0.28 + last : last * 3;
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = kind === 'rain' ? 5200 : kind === 'ocean' ? 900 : 380;
  const volume = context.createGain();
  volume.gain.value = level;
  let swell: OscillatorNode | null = null;
  if (kind === 'ocean') {
    // A slow rise and fall, like waves.
    swell = context.createOscillator();
    swell.frequency.value = 0.12;
    const depth = context.createGain();
    depth.gain.value = level * 0.7;
    swell.connect(depth).connect(volume.gain);
    swell.start();
  }
  source.connect(filter).connect(volume).connect(context.destination);
  source.start();
  playing = { source, volume, swell };
}

export function setAmbientLevel(level: number) {
  if (playing) playing.volume.gain.value = level;
}
