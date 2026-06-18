// WWI Battlefield Audio Synthesizer using Web Audio API
let audioCtx: AudioContext | null = null;
let ambientWindNode: BiquadFilterNode | null = null;
let musicIntervalId: any = null;

export function initAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    audioCtx = new AudioContextClass();
    
    // Resume context on any click or touch gesture if it gets suspended again
    const resumeHandler = () => {
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().then(() => {
          unlockAudioWithSilentPlay();
        });
      }
    };
    window.addEventListener('click', resumeHandler, { once: true });
    window.addEventListener('touchstart', resumeHandler, { once: true });
    
    tryStartAmbience();
  }
  
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().then(() => {
      unlockAudioWithSilentPlay();
    });
  } else {
    unlockAudioWithSilentPlay();
  }
}

function unlockAudioWithSilentPlay() {
  if (!audioCtx) return;
  try {
    // Generate a silent buffer to wake up iOS Web Audio engine
    const buffer = audioCtx.createBuffer(1, 1, 22050);
    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(audioCtx.destination);
    source.start(0);
    
    // Play a brief, extremely quiet confirmation beep so the hardware amplifier starts active
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    gainNode.gain.setValueAtTime(0.005, audioCtx.currentTime); // ultra quiet
    osc.frequency.setValueAtTime(440, audioCtx.currentTime);
    osc.start(0);
    osc.stop(audioCtx.currentTime + 0.05);
  } catch (e) {
    console.warn("Mobile Web Audio unlock failed:", e);
  }
}

export function playWeaponSound(type: 'rifle' | 'sniper_rifle' | 'smg' | 'lmg' | 'pistol' | 'melee') {
  if (!audioCtx) return;
  if (audioCtx.state === 'suspended') audioCtx.resume();

  const ctx = audioCtx;
  const now = ctx.currentTime;

  // Sound design depending on weapon
  switch (type) {
    case 'sniper_rifle':
    case 'rifle': {
      // Heavy bolt-action bang: pitch sweep down + high noise burst
      const isSniper = type === 'sniper_rifle';
      const duration = isSniper ? 0.9 : 0.7;

      // Noise component (muzzle blast crackle)
      const noiseBuffer = createNoiseBuffer(ctx, duration);
      const noiseNode = ctx.createBufferSource();
      noiseNode.buffer = noiseBuffer;

      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.setValueAtTime(isSniper ? 800 : 1200, now);
      noiseFilter.frequency.exponentialRampToValueAtTime(100, now + duration);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.5, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      noiseNode.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(ctx.destination);

      // Low end boom
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isSniper ? 180 : 200, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + 0.3);

      const oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(0.8, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

      osc.connect(oscGain);
      oscGain.connect(ctx.destination);

      noiseNode.start(now);
      osc.start(now);
      osc.stop(now + duration);
      break;
    }
    case 'smg':
    case 'lmg': {
      // Automatic weaponry: fast, punchy, metal-snappy
      const isLMG = type === 'lmg';
      const duration = isLMG ? 0.25 : 0.18;

      const noiseBuffer = createNoiseBuffer(ctx, duration);
      const noiseNode = ctx.createBufferSource();
      noiseNode.buffer = noiseBuffer;

      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(isLMG ? 400 : 800, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.4, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      noiseNode.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(ctx.destination);

      // Snappy metallic hammer click
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(450, now);
      osc.frequency.exponentialRampToValueAtTime(80, now + 0.08);

      const oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(0.3, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

      osc.connect(oscGain);
      oscGain.connect(ctx.destination);

      noiseNode.start(now);
      osc.start(now);
      osc.stop(now + duration);
      break;
    }
    case 'pistol': {
      const duration = 0.3;
      const noiseBuffer = createNoiseBuffer(ctx, duration);
      const noiseNode = ctx.createBufferSource();
      noiseNode.buffer = noiseBuffer;

      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'highpass';
      noiseFilter.frequency.setValueAtTime(1500, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.25, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      noiseNode.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(ctx.destination);

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(250, now);
      osc.frequency.exponentialRampToValueAtTime(100, now + 0.1);

      const oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(0.3, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

      osc.connect(oscGain);
      oscGain.connect(ctx.destination);

      noiseNode.start(now);
      osc.start(now);
      osc.stop(now + duration);
      break;
    }
    case 'melee': {
      // Swish + heavy thud
      const duration = 0.15;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120, now);
      osc.frequency.linearRampToValueAtTime(40, now + duration);

      const oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(0.4, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(oscGain);
      oscGain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + duration);
      break;
    }
  }
}

export function playExplosionSound() {
  if (!audioCtx) return;
  if (audioCtx.state === 'suspended') audioCtx.resume();

  const ctx = audioCtx;
  const now = ctx.currentTime;
  const duration = 2.5;

  // Major white noise rumble
  const noiseBuffer = createNoiseBuffer(ctx, duration);
  const noiseNode = ctx.createBufferSource();
  noiseNode.buffer = noiseBuffer;

  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.setValueAtTime(90, now);
  lowpass.frequency.exponentialRampToValueAtTime(30, now + duration);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(1.0, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  noiseNode.connect(lowpass);
  lowpass.connect(gain);
  gain.connect(ctx.destination);

  // Distonality sub sweep
  const sweep = ctx.createOscillator();
  sweep.type = 'sawtooth';
  sweep.frequency.setValueAtTime(100, now);
  sweep.frequency.exponentialRampToValueAtTime(20, now + 0.5);

  const sweepLowpass = ctx.createBiquadFilter();
  sweepLowpass.type = 'lowpass';
  sweepLowpass.frequency.setValueAtTime(60, now);

  const sweepGain = ctx.createGain();
  sweepGain.gain.setValueAtTime(0.8, now);
  sweepGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

  sweep.connect(sweepLowpass);
  sweepLowpass.connect(sweepGain);
  sweepGain.connect(ctx.destination);

  noiseNode.start(now);
  sweep.start(now);
  sweep.stop(now + duration);

  // Debris clatter cracks (staggered delay pops)
  for (let i = 0; i < 5; i++) {
    const delay = 0.05 + Math.random() * 0.4;
    setTimeout(() => {
      if (!audioCtx) return;
      const snapNow = audioCtx.currentTime;
      const snapOsc = audioCtx.createOscillator();
      snapOsc.type = 'triangle';
      snapOsc.frequency.setValueAtTime(200 + Math.random() * 200, snapNow);
      snapOsc.frequency.exponentialRampToValueAtTime(10, snapNow + 0.1);

      const snapGain = audioCtx.createGain();
      snapGain.gain.setValueAtTime(0.2, snapNow);
      snapGain.gain.exponentialRampToValueAtTime(0.001, snapNow + 0.1);

      snapOsc.connect(snapGain);
      snapGain.connect(audioCtx.destination);
      snapOsc.start(snapNow);
      snapOsc.stop(snapNow + 0.1);
    }, delay * 1000);
  }
}

export function playReviveSound() {
  if (!audioCtx) return;
  const ctx = audioCtx;
  const now = ctx.currentTime;

  // Syringe chime: uplifting double sweep
  const o1 = ctx.createOscillator();
  o1.type = 'sine';
  o1.frequency.setValueAtTime(440, now);
  o1.frequency.linearRampToValueAtTime(880, now + 0.4);

  const o1Gain = ctx.createGain();
  o1Gain.gain.setValueAtTime(0.15, now);
  o1Gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

  const o2 = ctx.createOscillator();
  o2.type = 'triangle';
  o2.frequency.setValueAtTime(660, now);
  o2.frequency.linearRampToValueAtTime(1320, now + 0.3);

  const o2Gain = ctx.createGain();
  o2Gain.gain.setValueAtTime(0.1, now);
  o2Gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

  o1.connect(o1Gain);
  o1Gain.connect(ctx.destination);

  o2.connect(o2Gain);
  o2Gain.connect(ctx.destination);

  o1.start(now);
  o1.stop(now + 0.6);

  o2.start(now);
  o2.stop(now + 0.4);
}

export function playMedicBark(isAlly: boolean) {
  if (!audioCtx) return;
  const ctx = audioCtx;
  const now = ctx.currentTime;

  // Procedural voice frequency sweep representing speech
  // Allies = British/French accents (mid pitch), Enemies = German vocal bark (lower pitch)
  const baseFreq = isAlly ? 180 : 120;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(baseFreq, now);
  osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.15);
  osc.frequency.linearRampToValueAtTime(baseFreq * 0.8, now + 0.35);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1000, now);
  filter.Q.setValueAtTime(5, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + 0.5);
}

export function playGrenadeThreatSound() {
  if (!audioCtx) return;
  const ctx = audioCtx;
  const now = ctx.currentTime;
  
  // Shrill alarm whistle represent a projectile grenade falling
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(2000, now);
  osc.frequency.exponentialRampToValueAtTime(800, now + 0.4);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + 0.55);
}

function tryStartAmbience() {
  if (!audioCtx) return;
  const ctx = audioCtx;
  const now = ctx.currentTime;

  // Cinematic deep atmospheric drone oscillators (warm, zero noise distortion!)
  const drone1 = ctx.createOscillator();
  drone1.type = 'sine';
  drone1.frequency.setValueAtTime(55, now); // Low A (A1)

  const drone2 = ctx.createOscillator();
  drone2.type = 'sine';
  drone2.frequency.setValueAtTime(82.4, now); // Low E (E2) (Perfect fifth harmony)

  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.setValueAtTime(110, now);

  const windGain = ctx.createGain();
  // Set to ultra-subtle value (0.015) to avoid static or speaker blow-out
  windGain.gain.setValueAtTime(0.015, now);

  drone1.connect(lowpass);
  drone2.connect(lowpass);
  lowpass.connect(windGain);
  windGain.connect(ctx.destination);

  try {
    drone1.start(now);
    drone2.start(now);
  } catch (e) {}

  // Modulate drone frequency slowly to simulate dynamic breeze / pressure drifts
  setInterval(() => {
    if (!audioCtx) return;
    const time = audioCtx.currentTime;
    const targetFreq1 = 54 + Math.random() * 2;
    const targetFreq2 = 81 + Math.random() * 2.8;
    try {
      drone1.frequency.linearRampToValueAtTime(targetFreq1, time + 2.5);
      drone2.frequency.linearRampToValueAtTime(targetFreq2, time + 2.5);
    } catch (e) {}
  }, 3500);
}

// Procedural radio telegraph / beep sequence representing military transmission 
// This acts as an immersion booster and speaker validator when playing voices or clicking tabs
export function playNarratorFallbackChirp() {
  if (!audioCtx) return;
  const ctx = audioCtx;
  const now = ctx.currentTime;

  // Let's create a beautiful, solemn 3-beep military morse transmission echo
  for (let i = 0; i < 3; i++) {
    const t = now + i * 0.16;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    // solemn high pitch code chirp
    osc.frequency.setValueAtTime(i === 2 ? 1100 : 1320, t);

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0.05, t);
    gainNode.gain.exponentialRampToValueAtTime(0.001, t + 0.12);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    try {
      osc.start(t);
      osc.stop(t + 0.14);
    } catch (e) {}
  }
}

// Melancholic orchestral Battlefield-style synth anthem playing in minor key
// Optimized with higher pitches to bypass low-frequency cutoffs of mobile phone speakers
export function startSpawnScreenMusic() {
  initAudioContext();
  if (!audioCtx) return;
  if (musicIntervalId) return;

  // Transposed to octave 4 & 5 so it is beautifully crisp and audible on andoids/iphones
  const notes = [
    440.00, // A4 (Lament of battlefield)
    523.25, // C5
    659.25, // E5
    587.33, // D5
    523.25, // C5
    493.88, // B4
    440.00, // A4
    392.00, // G4
  ];

  let step = 0;
  const playStep = () => {
    if (!audioCtx) return;
    const ctx = audioCtx;
    const now = ctx.currentTime;

    const freq = notes[step % notes.length];
    
    // Main melody note: Triangle + soft Sine combo (warm, crystal clear, zero distortion)
    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.setValueAtTime(freq, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    // Open filter limits so high-frequency harmonics of the triangle wave are beautifully preserved
    filter.frequency.setValueAtTime(1200, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 1.2);

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0, now);
    gainNode.gain.linearRampToValueAtTime(0.18, now + 0.3); // rich crisp level
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);

    o1.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(ctx.destination);

    try {
      o1.start(now);
      o1.stop(now + 1.9);
    } catch (e) {}

    // Ambient echo harmony (sine wave offset to give stereophonic spacing)
    const echoOsc = ctx.createOscillator();
    echoOsc.type = 'sine';
    echoOsc.frequency.setValueAtTime(freq * 1.5, now + 0.2); // Perfect fifth high harmony

    const echoGain = ctx.createGain();
    echoGain.gain.setValueAtTime(0, now + 0.2);
    echoGain.gain.linearRampToValueAtTime(0.04, now + 0.4);
    echoGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);

    echoOsc.connect(echoGain);
    echoGain.connect(ctx.destination);

    try {
      echoOsc.start(now + 0.2);
      echoOsc.stop(now + 1.9);
    } catch (e) {}

    // Warm cell layers for low-end feel (transposed slightly up to remain audible)
    const cellOsc = ctx.createOscillator();
    cellOsc.type = 'sine';
    cellOsc.frequency.setValueAtTime(freq / 2, now); // Octave 3 (warm support)

    const cellGain = ctx.createGain();
    cellGain.gain.setValueAtTime(0, now);
    cellGain.gain.linearRampToValueAtTime(0.12, now + 0.5);
    cellGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);

    cellOsc.connect(cellGain);
    cellGain.connect(ctx.destination);

    try {
      cellOsc.start(now);
      cellOsc.stop(now + 1.9);
    } catch (e) {}

    step++;
  };

  playStep();
  musicIntervalId = setInterval(playStep, 2400);
}

export function stopSpawnScreenMusic() {
  if (musicIntervalId) {
    clearInterval(musicIntervalId);
    musicIntervalId = null;
  }
}

// Utility to generate a procedural noise buffer
function createNoiseBuffer(ctx: AudioContext, duration: number): AudioBuffer {
  const bufferSize = ctx.sampleRate * duration;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}
