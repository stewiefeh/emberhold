// Emberhold — sound. Every sound is synthesized at runtime with the Web
// Audio API; no audio files ship with the game. Pitch variation on every
// voice so nothing ever repeats identically. The context starts on the
// player's first gesture, per browser autoplay policy.
import { derive } from './state.js';

export function createAudio() {
  let ctx = null;
  let master = null;
  let wind = null;
  let windGain = null;
  let crackleTimer = null;
  let currentIntensity = 0;
  let currentWeather = 'clear';
  let muted = false;
  try { muted = localStorage.getItem('emberhold.muted') === '1'; } catch { /* ok */ }

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);

    // Wind: a looped noise bed through a lowpass, gain follows the weather.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = last * 0.97 + (Math.random() * 2 - 1) * 0.03;
      data[i] = last * 3.2;
    }
    wind = ctx.createBufferSource();
    wind.buffer = buf;
    wind.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 400;
    windGain = ctx.createGain();
    windGain.gain.value = 0.05;
    wind.connect(lp).connect(windGain).connect(master);
    wind.start();

    crackleTimer = setInterval(() => {
      if (currentIntensity < 0.08 || document.hidden) return;
      if (Math.random() < 0.25 + currentIntensity * 0.55) crackle(0.5 + currentIntensity);
    }, 220);
    return true;
  }

  function noiseBurst(dur, freq, q, gain, type = 'bandpass') {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    src.connect(f).connect(g).connect(master);
    src.start();
  }

  function tone(freq, dur, gain, type = 'sine', slideTo) {
    const o = ctx.createOscillator();
    o.type = type;
    const g = ctx.createGain();
    o.frequency.value = freq;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g).connect(master);
    o.start();
    o.stop(ctx.currentTime + dur + 0.02);
  }

  const vary = (f, pct = 0.06) => f * (1 + (Math.random() * 2 - 1) * pct);

  function crackle(vol) {
    if (!ctx) return;
    noiseBurst(0.05 + Math.random() * 0.06, vary(1400 + Math.random() * 1800), 2, 0.05 * vol);
  }

  // Called every frame with the live state so ambience follows the sim.
  function setMood(s) {
    const d = derive(s);
    currentIntensity = d.intensity;
    currentWeather = s.weather;
    if (!ctx) return;
    if (windGain) {
      const target = s.weather === 'storm' ? 0.16 : s.weather === 'coldsnap' ? 0.12 : 0.05;
      windGain.gain.setTargetAtTime(target * (s.phase === 'night' ? 1.4 : 1), ctx.currentTime, 0.6);
    }
  }

  function stinger(kind) {
    if (!ctx || muted) return;
    switch (kind) {
      case 'feed': tone(vary(120, 0.04), 0.12, 0.10, 'triangle'); noiseBurst(0.12, 900, 1, 0.06); break;
      case 'catch': tone(vary(660), 0.14, 0.12, 'sine'); tone(vary(990), 0.2, 0.08, 'sine'); break;
      case 'drop': tone(vary(520), 0.25, 0.12, 'sine', vary(780)); break;
      case 'flare': noiseBurst(0.4, 500, 0.7, 0.09, 'lowpass'); tone(vary(300), 0.35, 0.07, 'triangle', 120); break;
      case 'raid': tone(vary(90), 0.5, 0.2, 'sine', 55); noiseBurst(0.5, 220, 0.6, 0.16, 'lowpass'); break;
      case 'raid-hold': noiseBurst(0.3, 300, 0.8, 0.08, 'lowpass'); tone(vary(180), 0.2, 0.1, 'triangle'); break;
      case 'dawn': tone(vary(392), 0.5, 0.07, 'sine'); tone(vary(494), 0.6, 0.05, 'sine'); tone(vary(587), 0.7, 0.05, 'sine'); break;
      case 'death': tone(vary(160), 1.2, 0.16, 'sine', 60); break;
      case 'click': tone(vary(700), 0.05, 0.06, 'square'); break;
      case 'night': tone(vary(196), 0.8, 0.08, 'sine', 98); break;
      case 'chop': noiseBurst(0.06, vary(2400), 3, 0.07); tone(vary(180), 0.05, 0.05, 'triangle'); break;
      case 'log': noiseBurst(0.14, vary(700), 1, 0.09, 'lowpass'); break;
      case 'dump': noiseBurst(0.3, 600, 0.8, 0.12, 'lowpass'); tone(vary(140), 0.25, 0.09, 'triangle'); break;
      case 'patch': noiseBurst(0.08, vary(1800), 2, 0.07); tone(vary(320), 0.08, 0.06, 'square'); break;
      case 'hold': noiseBurst(0.09, vary(300), 1, 0.1, 'lowpass'); break;
      case 'pickup': tone(vary(520), 0.1, 0.09, 'sine'); tone(vary(780), 0.14, 0.07, 'sine'); break;
      case 'scare': noiseBurst(0.2, vary(900), 1, 0.1); tone(vary(240), 0.2, 0.08, 'square', 120); break;
      case 'victory': tone(vary(392), 0.5, 0.08, 'sine'); tone(vary(494), 0.6, 0.07, 'sine'); tone(vary(587), 0.8, 0.07, 'sine'); tone(vary(784), 1.0, 0.06, 'sine'); break;
      default: break;
    }
  }

  function toggleMute() {
    muted = !muted;
    try { localStorage.setItem('emberhold.muted', muted ? '1' : '0'); } catch { /* ok */ }
    if (master) master.gain.value = muted ? 0 : 0.9;
    return muted;
  }

  function resume() {
    if (!ensure()) return false;
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }

  return { resume, setMood, stinger, toggleMute, get muted() { return muted; } };
}
