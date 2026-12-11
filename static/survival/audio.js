// Short synthesized game sounds; no downloaded recordings or audio permissions.
let context;
let noise;

function ringTone(now, frequency, volume, duration) {
  const voice = context.createOscillator();
  const envelope = context.createGain();
  voice.type = 'sine';
  voice.frequency.setValueAtTime(frequency, now);
  voice.frequency.exponentialRampToValueAtTime(frequency * 0.985, now + duration);
  envelope.gain.setValueAtTime(volume, now);
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  voice.connect(envelope).connect(context.destination);
  voice.onended = () => { voice.disconnect(); envelope.disconnect(); };
  voice.start(now);
  voice.stop(now + duration);
}

export function playShot(weaponId, { empty = false } = {}) {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    context ||= new AudioContext();
    if (context.state === 'suspended') context.resume().catch(() => {});
    if (!noise) {
      noise = context.createBuffer(1, Math.floor(context.sampleRate * 0.14), context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let index = 0; index < samples.length; index += 1) {
        samples[index] = (Math.random() * 2 - 1) * (1 - index / samples.length);
      }
    }
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    const profile = weaponId === 'garand'
      ? { cutoff: 1850, volume: 0.18, tail: 0.12, report: 135, action: 820 }
      : weaponId === 'm1911'
        ? { cutoff: 2350, volume: 0.15, tail: 0.095, report: 170, action: 1350 }
        : { cutoff: 2800, volume: 0.13, tail: 0.075, report: 195, action: 1100 };
    filter.frequency.value = profile.cutoff;
    const gain = context.createGain();
    const now = context.currentTime;
    gain.gain.setValueAtTime(profile.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + profile.tail);
    source.connect(filter).connect(gain).connect(context.destination);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
    source.start(now);
    source.stop(now + 0.14);
    // Separate reports and action accents distinguish each original game sound.
    ringTone(now, profile.report, 0.075, 0.075);
    ringTone(now + 0.035, profile.action, 0.012, 0.035);
    if (weaponId === 'garand' && empty) {
      // The final-round en-bloc clip has a separate brief ringing tail.
      ringTone(now + 0.075, 2150, 0.030, 0.48);
      ringTone(now + 0.075, 2840, 0.017, 0.38);
      ringTone(now + 0.075, 4090, 0.009, 0.26);
    }
  } catch {
    // Audio support must never block shooting or the ammunition update.
  }
}
